import { afterAll, beforeAll, expect, it } from "bun:test";
import { fileURLToPath } from "node:url";
import { Database } from "@repo/db/database";
import { AccountQueries, ApiKeyQueries } from "@repo/db/queries";
import { Effect, Option } from "effect";
import { startTestPostgres } from "../../db/test/support/postgres";
import {
	createAdmin,
	deleteInvitation,
	findSession,
	handleAuthRequest,
	inviteUser,
	issueApiKey,
	passwordLinkOwner,
	renewPasswordLink,
	setBlocked,
	setRole,
} from "../src";
import { type Db, origin, PASSWORD, secret, signedUpAdmin } from "./support/admin";

let postgres: Awaited<ReturnType<typeof startTestPostgres>>;
beforeAll(async () => {
	postgres = await startTestPostgres();
}, 120_000);
afterAll(async () => {
	await postgres?.stop();
});

const ADMIN = "admin@example.com";
const MEMBER = "member@example.com";

let client = 0;

const clientOf = (db: Db) => {
	// A client address of its own, so one test does not use up another's rate limit.
	const ip = `203.0.113.${++client}`;
	const post = (path: string, body: unknown, at = origin) =>
		db.run(
			handleAuthRequest(
				secret,
				new Request(`${at}/api/auth${path}`, {
					method: "POST",
					headers: { "content-type": "application/json", origin: at, "cf-connecting-ip": ip },
					body: JSON.stringify(body),
				}),
			),
		);
	const signIn = async (email: string, password = PASSWORD) => {
		const response = await post("/sign-in/email", { email, password });
		const cookie = response.headers
			.getSetCookie()
			.map((value) => value.split(";")[0])
			.join("; ");
		return { response, cookie };
	};
	return {
		post,
		signIn,
		setPassword: (token: string, newPassword = PASSWORD) =>
			post("/reset-password", { token, newPassword }),
		session: (cookie: string) => db.run(findSession({ secret, origin, cookie })),
		tag: <A, Err extends { readonly _tag: string }>(program: Effect.Effect<A, Err, Database>) =>
			db.run(
				Effect.match(program, { onFailure: (error) => error._tag, onSuccess: () => "Success" }),
			),
	};
};

const idOf = async (db: Db, email: string) =>
	Option.getOrThrow(await db.run(AccountQueries.findAccountByEmail(email))).id;

const invite = (email: string) => inviteUser({ email, role: "user", accessGroupId: null });

it("takes the first admin from the link to a signed-in session", () =>
	postgres.withDatabase(async (db) => {
		const { setPassword, signIn, session, tag } = clientOf(db);
		const link = await db.run(createAdmin({ email: ADMIN, reset: false }));
		expect(await db.run(passwordLinkOwner(link.token))).toEqual({ email: ADMIN, kind: "invite" });
		expect((await signIn(ADMIN)).response.status).toBe(401);

		expect((await setPassword(link.token)).status).toBe(200);
		const { response, cookie } = await signIn(ADMIN);
		expect(response.status).toBe(200);
		const setCookie = response.headers.getSetCookie().join();
		expect(setCookie).toStartWith("__Host-app.session_token=");
		for (const attribute of ["Secure", "HttpOnly", "SameSite=Lax", "Path=/"]) {
			expect(setCookie).toContain(attribute);
		}
		expect(setCookie).not.toContain("Domain");
		expect(await session(cookie)).toMatchObject(
			Option.some({ email: ADMIN, role: "admin", permissions: [] }),
		);
		expect(await session(cookie.replace("session_token=", "session_token=x"))).toEqual(
			Option.none(),
		);

		// Once: neither the page nor Better Auth takes the link again.
		expect(await tag(passwordLinkOwner(link.token))).toBe("PasswordLinkExpiredError");
		expect((await setPassword(link.token, "another password")).status).toBe(400);
	}));

it("uses a plain cookie over local HTTP", () =>
	postgres.withDatabase(async (db) => {
		const { post, setPassword } = clientOf(db);
		await setPassword((await db.run(invite(MEMBER))).token);
		const local = "http://localhost:3001";
		const response = await post("/sign-in/email", { email: MEMBER, password: PASSWORD }, local);
		const setCookie = response.headers.getSetCookie().join();
		expect(setCookie).toStartWith("app.session_token=");
		expect(setCookie).not.toContain("Secure");
	}));

it("stores no readable token, and refuses a replaced, expired or short-password link", () =>
	postgres.withDatabase(async (db) => {
		const { setPassword, tag } = clientOf(db);
		const first = await db.run(invite(MEMBER));
		const id = await idOf(db, MEMBER);
		const second = await db.run(renewPasswordLink(await signedUpAdmin(db), id));
		expect(second.kind).toBe("invite");
		expect(await tag(passwordLinkOwner(first.token))).toBe("PasswordLinkExpiredError");
		expect((await setPassword(first.token)).status).toBe(400);
		expect((await setPassword(second.token, "short")).status).toBe(400);

		await db.run(
			Effect.gen(function* () {
				const sql = yield* Database;
				const stored = JSON.stringify(yield* sql`SELECT * FROM verifications`);
				expect(stored).not.toContain(second.token);
				yield* sql`UPDATE verifications SET expires_at = now() - interval '1 second'`;
			}),
		);
		expect(await tag(passwordLinkOwner(second.token))).toBe("PasswordLinkExpiredError");
		expect((await setPassword(second.token)).status).toBe(400);
	}));

it("ends the password and the sessions at once when an admin issues a new link", () =>
	postgres.withDatabase(async (db) => {
		const { setPassword, signIn, session } = clientOf(db);
		await setPassword((await db.run(invite(MEMBER))).token);
		const { cookie } = await signIn(MEMBER);
		const id = await idOf(db, MEMBER);

		const link = await db.run(renewPasswordLink(await signedUpAdmin(db), id));
		expect(link.kind).toBe("reset");
		expect(await session(cookie)).toEqual(Option.none());
		expect((await signIn(MEMBER)).response.status).toBe(401);
		expect(await db.run(AccountQueries.getAccount(id))).toMatchObject({ password: "reset" });

		expect((await setPassword(link.token, "battery staple")).status).toBe(200);
		expect((await signIn(MEMBER, "battery staple")).response.status).toBe(200);
	}));

it("keeps a blocked account out, its old sessions included", () =>
	postgres.withDatabase(async (db) => {
		const { setPassword, signIn, session } = clientOf(db);
		await setPassword((await db.run(invite(MEMBER))).token);
		const { cookie } = await signIn(MEMBER);
		const id = await idOf(db, MEMBER);

		// The flag alone, as if a session had outlived the block.
		await db.run(AccountQueries.setBlocked(id, true));
		expect(await session(cookie)).toEqual(Option.none());
		const refused = await signIn(MEMBER);
		expect(refused.response.status).toBe(403);
		expect(await refused.response.json()).toMatchObject({ code: "ACCOUNT_BLOCKED" });
		expect(refused.cookie).not.toContain("session_token");

		const actor = await signedUpAdmin(db);
		await db.run(setBlocked(actor, id, false));
		expect((await signIn(MEMBER)).response.status).toBe(200);
		await db.run(setBlocked(actor, id, true));
		await db.run(setBlocked(actor, id, false));
		expect(await session(cookie)).toEqual(Option.none());
	}));

it("refuses to block, demote or reset the account one acts as, and a taken address", () =>
	postgres.withDatabase(async (db) => {
		const { tag } = clientOf(db);
		const id = await signedUpAdmin(db);
		expect(await tag(setBlocked(id, id, true))).toBe("OwnAccountError");
		expect(await tag(setRole(id, id, "user"))).toBe("OwnAccountError");
		expect(await tag(renewPasswordLink(id, id))).toBe("OwnAccountError");
		expect(await tag(invite(ADMIN))).toBe("AccountExistsError");
		expect(await tag(setRole(id, "nobody", "admin"))).toBe("AccountNotFoundError");
	}));

it("refuses to run on a missing or short secret", () =>
	postgres.withDatabase(async (db) => {
		const request = new Request(`${origin}/api/auth/get-session`);
		for (const weak of [undefined, "", "short"]) {
			await expect(db.run(handleAuthRequest(weak, request))).rejects.toThrow("BETTER_AUTH_SECRET");
			await expect(db.run(findSession({ secret: weak, origin, cookie: "a=b" }))).rejects.toThrow();
		}
	}));

it("leaves no way to register or ask for a link over HTTP", () =>
	postgres.withDatabase(async (db) => {
		const { post } = clientOf(db);
		const account = { email: "new@example.com", password: PASSWORD, name: "New" };
		expect((await post("/sign-up/email", account)).status).toBe(404);
		expect((await post("/request-password-reset", { email: ADMIN })).status).toBe(404);
		expect(await db.run(AccountQueries.listAccounts)).toEqual([]);
	}));

it("limits password guesses from one address", () =>
	postgres.withDatabase(async (db) => {
		const { signIn } = clientOf(db);
		const statuses: number[] = [];
		for (let attempt = 0; attempt < 4; attempt++) {
			statuses.push((await signIn("nobody@example.com")).response.status);
		}
		expect(statuses).toEqual([401, 401, 401, 429]);
	}));

it(
	"creates an admin from the command line, and asks before it ends a password",
	() =>
		postgres.withDatabase(async (db) => {
			const { setPassword, signIn } = clientOf(db);
			const script = fileURLToPath(new URL("../scripts/create-admin.ts", import.meta.url));
			const run = async (...args: string[]) => {
				const child = Bun.spawn([process.execPath, script, ...args], {
					env: { ...process.env, DATABASE_URL: db.connectionString },
					stdout: "pipe",
					stderr: "pipe",
					timeout: 15_000,
				});
				const [stdout, stderr, code] = await Promise.all([
					new Response(child.stdout).text(),
					new Response(child.stderr).text(),
					child.exited,
				]);
				return { stdout, stderr, code };
			};

			const created = await run("--email", " Admin@Example.com ", "--url", origin, "--json");
			expect(created).toMatchObject({ code: 0, stderr: "" });
			const result = JSON.parse(created.stdout) as { email: string; kind: string; url: string };
			expect(result).toMatchObject({ email: ADMIN, kind: "invite" });
			expect(result.url).toStartWith(`${origin}/set-password#token=`);
			const token = new URLSearchParams(new URL(result.url).hash.slice(1)).get("token") ?? "";
			expect((await setPassword(token)).status).toBe(200);

			const refused = await run("--email", ADMIN);
			expect(refused).toMatchObject({ code: 2, stdout: "" });
			expect(refused.stderr).toContain("--reset");
			expect((await signIn(ADMIN)).response.status).toBe(200);

			const reset = await run("--email", ADMIN, "--reset");
			expect(reset.code).toBe(0);
			expect(reset.stdout).toContain("http://localhost:3001/set-password#token=");
			expect((await signIn(ADMIN)).response.status).toBe(401);

			expect((await run("--email", "not-an-address")).code).not.toBe(0);
		}),
	30_000,
);

/** Ends once another connection waits for a lock that this transaction holds. */
const untilItBlocks = Effect.gen(function* () {
	const sql = yield* Database;
	for (let poll = 0; poll < 100; poll++) {
		const waiting =
			yield* sql`SELECT pid FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`;
		if (waiting.length > 0) return;
		yield* Effect.sleep("20 millis");
	}
	return yield* Effect.die("No other change waited for this one");
});

it("keeps an admin who can sign in when two act on each other at once", () =>
	postgres.withDatabase(async (db) => {
		const first = await signedUpAdmin(db, "first@example.com");
		const second = await signedUpAdmin(db, "second@example.com");
		const { tag } = clientOf(db);
		const changes = [
			(actor: string, other: string) => setRole(actor, other, "user"),
			(actor: string, other: string) => setBlocked(actor, other, true),
			renewPasswordLink,
		];
		for (const change of changes) {
			const changed = Promise.withResolvers<void>();
			// The first change stays uncommitted until the second one waits for it.
			const slow = db.run(
				Effect.gen(function* () {
					const sql = yield* Database;
					return yield* sql.withTransaction(
						Effect.gen(function* () {
							yield* change(first, second);
							changed.resolve();
							yield* untilItBlocks;
						}),
					);
				}),
			);
			await changed.promise;
			expect(await tag(change(second, first))).toBe("Forbidden");
			await slow;
			expect(
				Option.getOrThrow(await db.run(AccountQueries.findAccountByEmail("first@example.com"))),
			).toMatchObject({
				role: "admin",
				blocked: false,
				password: "set",
			});
			// Back to two working admins for the next change.
			await signedUpAdmin(db, "second@example.com");
		}
	}));

it("lets only a working admin act on another account", () =>
	postgres.withDatabase(async (db) => {
		const { tag } = clientOf(db);
		await db.run(invite(MEMBER));
		const member = await idOf(db, MEMBER);
		await db.run(inviteUser({ email: "new@example.com", role: "admin", accessGroupId: null }));
		const invited = await idOf(db, "new@example.com");
		for (const actor of [member, invited, "nobody"]) {
			const target = actor === member ? invited : member;
			expect(await tag(setRole(actor, target, "user"))).toBe("Forbidden");
			expect(await tag(deleteInvitation(actor, target))).toBe("Forbidden");
		}
	}));

it("deletes an invitation with its link, and no account that has been used", () =>
	postgres.withDatabase(async (db) => {
		const { setPassword, tag } = clientOf(db);
		const actor = await signedUpAdmin(db);
		const link = await db.run(invite("mistyped@example.com"));
		expect(await tag(deleteInvitation(actor, link.userId))).toBe("Success");
		expect(await tag(passwordLinkOwner(link.token))).toBe("PasswordLinkExpiredError");
		expect((await setPassword(link.token)).status).toBe(400);
		expect(await tag(deleteInvitation(actor, link.userId))).toBe("AccountNotFoundError");

		// A program's account never gets a password: its key, even revoked, is its history.
		const program = await db.run(invite("program@example.com"));
		await db.run(issueApiKey({ userId: program.userId, name: "Reports" }));
		const [key] = await db.run(ApiKeyQueries.listKeys(program.userId));
		await db.run(ApiKeyQueries.revokeKey(key?.id ?? ""));
		expect(await tag(deleteInvitation(actor, program.userId))).toBe("AccountInUseError");

		const member = await db.run(invite(MEMBER));
		await setPassword(member.token);
		expect(await tag(deleteInvitation(actor, member.userId))).toBe("AccountInUseError");
		await db.run(renewPasswordLink(actor, member.userId));
		expect(await tag(deleteInvitation(actor, member.userId))).toBe("AccountInUseError");
		expect(await tag(deleteInvitation(actor, actor))).toBe("OwnAccountError");
		expect(await db.run(AccountQueries.listAccounts)).toHaveLength(3);
	}));
