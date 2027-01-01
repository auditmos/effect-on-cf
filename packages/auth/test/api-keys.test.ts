import { afterAll, beforeAll, expect, it } from "bun:test";
import { Database } from "@repo/db/database";
import { AccessGroupQueries, AccountQueries, ApiKeyQueries } from "@repo/db/queries";
import { MAX_ACTIVE_API_KEYS } from "@repo/domain";
import { Effect, Option, Redacted } from "effect";
import { startTestPostgres } from "../../db/test/support/postgres";
import {
	inviteUser,
	issueApiKey,
	renewPasswordLink,
	setAccessGroup,
	setBlocked,
	setRole,
} from "../src";
import { findApiKeyUser } from "../src/api-keys";
import { type Db, signedUpAdmin } from "./support/admin";

let postgres: Awaited<ReturnType<typeof startTestPostgres>>;
beforeAll(async () => {
	postgres = await startTestPostgres();
}, 120_000);
afterAll(async () => {
	await postgres?.stop();
});

/** An account in a group that reads projects. */
const member = async (db: Db, email = "member@example.com") => {
	await db.run(
		Effect.ignore(
			AccessGroupQueries.createGroup({ name: "Readers", permissions: ["projects:read"] }),
		),
	);
	await db.run(inviteUser({ email, role: "user", accessGroupId: 1 }));
	return Option.getOrThrow(await db.run(AccountQueries.findAccountByEmail(email))).id;
};

const tag = <A, E extends { readonly _tag: string }, R>(program: Effect.Effect<A, E, R>) =>
	Effect.match(program, { onFailure: (error) => error._tag, onSuccess: () => "Success" });

it("acts as its account, whose role, group and block hold from the next request", () =>
	postgres.withDatabase(async (db) => {
		const userId = await member(db);
		const admin = await signedUpAdmin(db);
		const key = await db.run(issueApiKey({ userId, name: "Reports" }));
		const user = () => db.run(findApiKeyUser(key));
		const account = { id: userId, email: "member@example.com" };
		expect(await user()).toEqual(
			Option.some({ ...account, role: "user", permissions: ["projects:read"] }),
		);

		await db.run(setAccessGroup(userId, null));
		expect(await user()).toEqual(Option.some({ ...account, role: "user", permissions: [] }));
		await db.run(setRole(admin, userId, "admin"));
		expect(await user()).toMatchObject(Option.some({ role: "admin" }));

		await db.run(setBlocked(admin, userId, true));
		expect(await user()).toEqual(Option.none());
		await db.run(setBlocked(admin, userId, false));
		await db.run(renewPasswordLink(admin, userId));
		expect(Option.isSome(await user())).toBe(true);
	}));

it("stores the key only as a hash, and keeps it out of logs", () =>
	postgres.withDatabase(async (db) => {
		const userId = await member(db);
		const key = await db.run(issueApiKey({ userId, name: "Reports" }));
		const text = Redacted.value(key);
		expect(text).toMatch(/^key_[\w-]{43}$/);
		expect(`${key} ${JSON.stringify(key)}`).not.toContain(text);
		const stored = await db.run(Effect.flatMap(Database, (sql) => sql`SELECT * FROM api_keys`));
		expect(JSON.stringify(stored)).not.toContain(text.slice(4));
		expect(await db.run(ApiKeyQueries.listKeys(userId))).toMatchObject([
			{ name: "Reports", last4: text.slice(-4), lastUsedAt: null, revokedAt: null },
		]);
	}));

it("refuses a revoked, unknown or altered key, and no other", () =>
	postgres.withDatabase(async (db) => {
		const userId = await member(db);
		const first = await db.run(issueApiKey({ userId, name: "First" }));
		const second = await db.run(issueApiKey({ userId, name: "Second" }));
		const id = (await db.run(ApiKeyQueries.listKeys(userId))).find(
			({ name }) => name === "First",
		)?.id;
		await db.run(ApiKeyQueries.revokeKey(id ?? ""));
		const known = async (key: Redacted.Redacted) =>
			Option.isSome(await db.run(findApiKeyUser(key)));
		expect(await known(first)).toBe(false);
		expect(await known(second)).toBe(true);
		for (const text of ["", "key_", "admin", `${Redacted.value(second)}x`]) {
			expect(await known(Redacted.make(text))).toBe(false);
		}
		expect(await db.run(tag(ApiKeyQueries.revokeKey("none")))).toBe("ApiKeyNotFoundError");
	}));

it("holds an account to its limit, also when keys are made at once, and counts only working ones", () =>
	postgres.withDatabase(async (db) => {
		const userId = await member(db);
		const other = await member(db, "other@example.com");
		const create = (owner: string) => db.run(tag(issueApiKey({ userId: owner, name: "Key" })));
		const made = await Promise.all(
			Array.from({ length: MAX_ACTIVE_API_KEYS + 2 }, () => create(userId)),
		);
		expect(made.filter((result) => result === "Success")).toHaveLength(MAX_ACTIVE_API_KEYS);
		expect(made.filter((result) => result === "ApiKeyLimitError")).toHaveLength(2);
		expect(await create(other)).toBe("Success");

		const [key] = await db.run(ApiKeyQueries.listKeys(userId));
		await db.run(ApiKeyQueries.revokeKey(key?.id ?? ""));
		const count = async () =>
			(await db.run(AccountQueries.listAccounts)).find(({ id }) => id === userId)?.apiKeys;
		expect(await count()).toBe(MAX_ACTIVE_API_KEYS - 1);
		expect(await create(userId)).toBe("Success");
		expect(await create("nobody")).toBe("AccountNotFoundError");
	}));

it("notes a key's use, at most every few minutes", () =>
	postgres.withDatabase(async (db) => {
		const userId = await member(db);
		const key = await db.run(issueApiKey({ userId, name: "Reports" }));
		const lastUsed = async () => (await db.run(ApiKeyQueries.listKeys(userId)))[0]?.lastUsedAt;
		const setLastUsed = (ago: string) =>
			db.run(
				Effect.flatMap(
					Database,
					(sql) => sql`UPDATE api_keys SET last_used_at = now() - ${ago}::interval`,
				),
			);
		await db.run(findApiKeyUser(key));
		expect(await lastUsed()).toBeInstanceOf(Date);

		await setLastUsed("1 minute");
		const recent = await lastUsed();
		await db.run(findApiKeyUser(key));
		expect(await lastUsed()).toEqual(recent ?? null);

		await setLastUsed("6 minutes");
		const stale = await lastUsed();
		await db.run(findApiKeyUser(key));
		expect((await lastUsed())?.getTime()).toBeGreaterThan(stale?.getTime() ?? 0);
	}));
