import { expect, it } from "bun:test";
import { RequiredAccess } from "@repo/contracts/access";
import { PanelRpc, PublicRpc, SessionMiddleware } from "@repo/contracts/rpc";
import { Database } from "@repo/db/database";
import { DatabaseConnectionError } from "@repo/domain";
import { Context, Effect, Layer } from "effect";
import { makeWorker } from "../worker/runtime";
import { makeAuthLayer } from "../worker/services/auth";
import { fakeAuth } from "./support/auth";

const origin = "https://panel.test";
const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined };

interface Exit {
	readonly requestId: string;
	readonly exit: {
		readonly _tag: string;
		readonly cause?: ReadonlyArray<{ readonly error?: { readonly _tag: string } }>;
	};
}

const setup = () => {
	let opened = 0;
	const database = Layer.effect(
		Database,
		Effect.suspend(() => {
			opened++;
			return new DatabaseConnectionError({ message: "reached" });
		}),
	);
	const auth = fakeAuth();
	const worker = makeWorker(database, auth.layer);
	const post = (path: string, body: unknown, headers: Record<string, string>) =>
		worker.fetch(
			new Request(`${origin}${path}`, { method: "POST", headers, body: JSON.stringify(body) }),
			{},
			ctx,
		);
	/** The tag each call fails with; a call let through fails on the database. */
	const call = async (calls: ReadonlyArray<readonly [string, unknown]>, cookie?: string) => {
		const response = await post(
			"/rpc",
			calls.map(([tag, payload], id) => ({
				_tag: "Request",
				id: `${id + 1}`,
				tag,
				payload,
				headers: [],
			})),
			{ origin, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
		);
		const exits = (await response.json()) as Exit[];
		return exits
			.sort((a, b) => a.requestId.localeCompare(b.requestId))
			.map(({ exit }) => exit.cause?.[0]?.error?._tag ?? exit._tag);
	};
	return { call, post, lookups: auth.lookups, opened: () => opened };
};

const list = ["listProjects", null] as const;
const create = ["createProject", { name: "Apollo", description: "" }] as const;
const accounts = ["listAccounts", null] as const;

it("refuses a call without a session before the handler opens the database", async () => {
	const { call, opened } = setup();
	expect(await call([list, create, accounts, ["me", null]])).toEqual(
		Array.from({ length: 4 }, () => "Unauthorized"),
	);
	expect(await call([list], "expired")).toEqual(["Unauthorized"]);
	expect(opened()).toBe(0);
});

it("opens what the access group holds and nothing else", async () => {
	const { call, opened } = setup();
	expect(await call([list, create, accounts], "user:")).toEqual([
		"Forbidden",
		"Forbidden",
		"Forbidden",
	]);
	expect(opened()).toBe(0);
	expect(await call([list, create, accounts], "user:projects:read")).toEqual([
		"DatabaseConnectionError",
		"Forbidden",
		"Forbidden",
	]);
	expect(opened()).toBe(1);
	expect(await call([list, create, accounts], "admin")).toEqual(
		Array.from({ length: 3 }, () => "DatabaseConnectionError"),
	);
	expect(await call([["me", null]], "user:")).toEqual(["Success"]);
});

it("checks every call in a batch", async () => {
	const { call, lookups } = setup();
	await call([list, list, create], "user:projects:read");
	expect(lookups).toHaveLength(3);
});

it("gives every procedure the session check and an access rule, except the public ones", () => {
	const open: string[] = [];
	for (const [tag, procedure] of PanelRpc.requests) {
		const guarded = procedure.middlewares.has(SessionMiddleware as never);
		const access = Context.get(procedure.annotations as Context.Context<never>, RequiredAccess);
		if (!guarded || access === "nobody") open.push(tag);
	}
	expect(open).toEqual(["passwordLinkOwner"]);
	expect([...PublicRpc.requests.keys()]).toEqual(open);
});

it("refuses RPC from another origin, and leaves sign-in requests to Better Auth", async () => {
	const { post, lookups, opened } = setup();
	const body = [{ _tag: "Request", id: "1", tag: "listProjects", payload: null, headers: [] }];
	const send = (headers: Record<string, string>) =>
		post("/rpc", body, { cookie: "admin", "content-type": "text/plain", ...headers });
	expect((await send({ origin: "https://evil.test" })).status).toBe(403);
	expect((await send({})).status).toBe(403);
	expect(lookups).toEqual([]);
	expect(opened()).toBe(0);
	expect((await send({ origin })).status).toBe(200);

	const signIn = await post("/api/auth/sign-in/email", {}, { origin });
	expect(await signIn.text()).toBe("auth /api/auth/sign-in/email");
	expect((await post("/api/other", {}, { origin })).status).toBe(404);
});

it("answers 503 to a sign-in when the database is unreachable", async () => {
	const database = Layer.effect(
		Database,
		Effect.fail(new DatabaseConnectionError({ message: "Database connection failed" })),
	);
	const worker = makeWorker(database, makeAuthLayer(database, Effect.succeed("x".repeat(32))));
	const response = await worker.fetch(
		new Request(`${origin}/api/auth/get-session`, { headers: { origin } }),
		{},
		ctx,
	);
	expect(response.status).toBe(503);
});
