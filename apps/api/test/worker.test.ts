import { expect, it, mock } from "bun:test";
import { RequiredAccess } from "@repo/contracts/access";
import { ApiKeyMiddleware, WorkerApi } from "@repo/contracts/api";
import { Database } from "@repo/db";
import { DatabaseConnectionError } from "@repo/domain";
import { Context, Deferred, Effect, Layer } from "effect";
import { makeWorker } from "../src/runtime";
import { makeApiKeysLayer } from "../src/services/api-keys";
import { fakeApiKeys } from "./support/api-keys";
import { env } from "./support/cloudflare-workers";

mock.module("cloudflare:workers", () => ({ env }));
const { default: worker } = await import("../src");

const ctx = {
	waitUntil: (_promise: Promise<unknown>) => undefined,
	passThroughOnException: () => undefined,
};

const request = (path: string, init?: RequestInit) =>
	new Request(new URL(path, "https://api.test"), init);

it("serves liveness, OpenAPI, Scalar docs, and router errors without reading Hyperdrive", async () => {
	const get = (path: string) => worker.fetch(request(path), {}, ctx);
	const health = await get("/api/health");
	expect(health.status).toBe(200);
	expect(await health.json()).toMatchObject({ status: "ok", timestamp: expect.any(String) });

	const spec = await get("/api/openapi.json");
	expect(spec.status).toBe(200);
	const { paths } = (await spec.json()) as {
		paths: Record<string, Record<string, { summary?: string }>>;
	};
	expect(paths["/api/projects"]?.get).toMatchObject({ responses: { "503": expect.anything() } });
	const operations = Object.values(paths).flatMap((path) => Object.values(path));
	expect(operations).toHaveLength(4);
	for (const { summary } of operations) expect(summary).toBeString();

	const docs = await get("/api/docs");
	expect(docs.status).toBe(200);
	expect(docs.headers.get("content-type")).toContain("text/html");
	const html = await docs.text();
	expect(html.includes("window.Scalar.createApiReference(")).toBe(true);
	expect(html.includes('"/api/projects"')).toBe(true);

	expect((await get("/api/missing")).status).toBe(404);
});

it("acquires and releases a separate database layer for each validated project request", async () => {
	const bothOpened = Deferred.makeUnsafe<void>();
	const finish = Deferred.makeUnsafe<void>();
	const closed: number[] = [];
	let opened = 0;
	const database = Layer.effect(
		Database,
		Effect.gen(function* () {
			const id = yield* Effect.acquireRelease(
				Effect.sync(() => ++opened),
				(id) =>
					Effect.sync(() => {
						closed.push(id);
					}),
			);
			if (id === 2) yield* Deferred.succeed(bothOpened, undefined);
			yield* Deferred.await(finish);
			return yield* new DatabaseConnectionError({ message: "Database connection failed" });
		}),
	);
	const worker = makeWorker(database, fakeApiKeys);

	expect(opened).toBe(0);
	expect((await worker.fetch(request("/api/health"), {}, ctx)).status).toBe(200);
	expect(opened).toBe(0);

	const headers = { authorization: "Bearer admin" };
	const list = worker.fetch(request("/api/projects", { headers }), {}, ctx);
	const find = worker.fetch(request("/api/projects/1", { headers }), {}, ctx);
	await Effect.runPromise(Deferred.await(bothOpened));
	expect(closed).toEqual([]);

	await Effect.runPromise(Deferred.succeed(finish, undefined));
	const responses = await Promise.all([list, find]);
	for (const response of responses) {
		expect(response.status).toBe(503);
		expect(await response.json()).toEqual({
			_tag: "DatabaseConnectionError",
			message: "Database connection failed",
		});
	}
	expect(opened).toBe(2);
	expect(closed.sort()).toEqual([1, 2]);
});

const setup = () => {
	let opened = 0;
	const database = Layer.effect(
		Database,
		Effect.suspend(() => {
			opened++;
			return new DatabaseConnectionError({ message: "reached" });
		}),
	);
	const worker = makeWorker(database, fakeApiKeys);
	/** The status of reading and of creating a project. One let through fails on the database: 503. */
	const statuses = async (headers: Record<string, string>) => {
		const body = JSON.stringify({ name: "Apollo", description: "" });
		const responses = await Promise.all([
			worker.fetch(request("/api/projects", { headers }), {}, ctx),
			worker.fetch(
				request("/api/projects", {
					method: "POST",
					headers: { ...headers, "content-type": "application/json" },
					body,
				}),
				{},
				ctx,
			),
		]);
		return responses.map(({ status }) => status);
	};
	return { worker, statuses, opened: () => opened };
};

it("refuses a request without a working key before it is decoded or reaches the database", async () => {
	const { worker, statuses, opened } = setup();
	expect(await statuses({})).toEqual([401, 401]);
	expect(await statuses({ authorization: "Bearer revoked" })).toEqual([401, 401]);
	expect(await statuses({ authorization: "Basic admin" })).toEqual([401, 401]);
	expect(await statuses({ cookie: "admin", "x-api-key": "admin" })).toEqual([401, 401]);

	const invalid = (headers: Record<string, string>) =>
		worker.fetch(request("/api/projects/not-a-number", { headers }), {}, ctx);
	const refused = await invalid({});
	expect(refused.status).toBe(401);
	expect(await refused.json()).toEqual({ _tag: "Unauthorized" });
	expect((await invalid({ authorization: "Bearer admin" })).status).toBe(400);
	expect(opened()).toBe(0);
});

it("lets a key do what its user may and nothing else", async () => {
	const { statuses, opened } = setup();
	expect(await statuses({ authorization: "Bearer user:" })).toEqual([403, 403]);
	expect(opened()).toBe(0);
	expect(await statuses({ authorization: "Bearer user:projects:read" })).toEqual([503, 403]);
	expect(await statuses({ authorization: "Bearer user:projects:write" })).toEqual([403, 503]);
	expect(await statuses({ authorization: "Bearer admin" })).toEqual([503, 503]);
	expect(opened()).toBe(4);
});

it("gives every endpoint the key check and an access rule, except health", () => {
	const open: string[] = [];
	for (const group of Object.values(WorkerApi.groups)) {
		for (const endpoint of Object.values(group.endpoints)) {
			const guarded = endpoint.middlewares.has(ApiKeyMiddleware as never);
			const access = Context.get(endpoint.annotations as Context.Context<never>, RequiredAccess);
			if (!guarded || access === "nobody") open.push(`${group.identifier}.${endpoint.identifier}`);
		}
	}
	expect(open).toEqual(["health.check"]);
});

it("answers 503 when the database is unreachable while a key is checked", async () => {
	const database = Layer.effect(
		Database,
		Effect.fail(new DatabaseConnectionError({ message: "Database connection failed" })),
	);
	const worker = makeWorker(database, makeApiKeysLayer(database));
	const headers = { authorization: "Bearer key_something" };
	expect((await worker.fetch(request("/api/projects", { headers }), {}, ctx)).status).toBe(503);
});
