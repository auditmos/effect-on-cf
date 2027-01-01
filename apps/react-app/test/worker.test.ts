import { expect, it, spyOn } from "bun:test";
import { Database } from "@repo/db/database";
import { DatabaseConnectionError } from "@repo/domain";
import { Deferred, Effect, Layer, Stream } from "effect";
import { Reactivity } from "effect/reactivity";
import { SqlClient, type SqlConnection, Statement } from "effect/sql";
import { makeWorker } from "../worker/runtime";
import { fakeAuth } from "./support/auth";

const ctx = {
	waitUntil: (_promise: Promise<unknown>) => undefined,
	passThroughOnException: () => undefined,
};

const rpc = (id: string, tag: string, payload: unknown) => ({
	_tag: "Request",
	id,
	tag,
	payload,
	headers: [],
});

const request = (
	path: string,
	calls: ReadonlyArray<ReturnType<typeof rpc>>,
	signal?: AbortSignal,
) =>
	new Request(new URL(path, "https://rpc.test"), {
		method: "POST",
		headers: {
			"content-type": "application/json",
			origin: "https://rpc.test",
			cookie: "admin",
		},
		body: JSON.stringify(calls),
		signal,
	});

const clientWithQuery = (
	query: Effect.Effect<ReadonlyArray<object>>,
	onQuery: (params: ReadonlyArray<unknown>) => void = () => undefined,
) => {
	const unexpected = () => Effect.die(new Error("Expected a row query"));
	const connection: SqlConnection.Connection = {
		execute: (_sql, params) => {
			onQuery(params);
			return query;
		},
		executeRaw: unexpected,
		executeStream: () => Stream.die(new Error("Expected a row query")),
		executeUnprepared: unexpected,
		executeValues: unexpected,
		executeValuesUnprepared: unexpected,
	};

	return SqlClient.make({
		acquirer: Effect.succeed(connection),
		compiler: Statement.makeCompilerSqlite(),
		driver: "test",
		spanAttributes: [],
	}).pipe(Effect.provide(Reactivity.layer));
};

it("routes RPC POSTs and rejects invalid payloads before opening Postgres", async () => {
	let opened = 0;
	const database = Layer.effect(
		Database,
		Effect.sync(() => {
			opened++;
			throw new Error("Unexpected database acquisition");
		}),
	);
	const worker = makeWorker(database, fakeAuth().layer);

	const wrongMethod = await worker.fetch(
		new Request("https://rpc.test/rpc", { headers: { origin: "https://rpc.test" } }),
		{},
		ctx,
	);
	const wrongPath = await worker.fetch(
		request("/other", [rpc("1", "listProjects", null)]),
		{},
		ctx,
	);
	expect(wrongMethod.status).toBe(404);
	expect(wrongPath.status).toBe(404);

	const invalid = await worker.fetch(
		request("/rpc", [
			rpc("2", "createProject", { name: "Apollo" }),
			rpc("3", "createProject", { name: "", description: "To the Moon" }),
			rpc("4", "getProject", { id: "1" }),
			rpc("5", "unknown", null),
		]),
		{},
		ctx,
	);

	expect(invalid.status).toBe(200);
	expect(await invalid.json()).toEqual(
		["2", "3", "4", "5"].map((requestId) =>
			expect.objectContaining({
				_tag: "Exit",
				requestId,
				exit: { _tag: "Failure", cause: [{ _tag: "Die", defect: expect.any(String) }] },
			}),
		),
	);
	expect(opened).toBe(0);
});

it("opens and releases a distinct connection for each overlapping call and batched call", async () => {
	const allOpened = Deferred.makeUnsafe<void>();
	const finish = Deferred.makeUnsafe<void>();
	const closed: number[] = [];
	let opened = 0;
	const project = {
		id: 1,
		name: "Apollo",
		description: "To the Moon",
		createdBy: null,
		createdAt: new Date(0),
	};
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
			if (id === 3) yield* Deferred.succeed(allOpened, undefined);
			yield* Deferred.await(finish);
			return yield* clientWithQuery(Effect.succeed([project]));
		}),
	);
	const worker = makeWorker(database, fakeAuth().layer);
	expect(opened).toBe(0);

	const batch = worker.fetch(
		request("/rpc", [rpc("1", "listProjects", null), rpc("2", "listProjects", null)]),
		{},
		ctx,
	);
	const single = worker.fetch(request("/rpc/", [rpc("3", "getProject", { id: 1 })]), {}, ctx);
	await Effect.runPromise(Deferred.await(allOpened));
	expect(closed).toEqual([]);

	await Effect.runPromise(Deferred.succeed(finish, undefined));
	const [batchResponse, singleResponse] = await Promise.all([batch, single]);
	const wireProject = { ...project, createdAt: project.createdAt.toISOString() };
	const listResult = { _tag: "Success", value: { projects: [wireProject], total: 1 } };
	expect(batchResponse.status).toBe(200);
	expect(await batchResponse.json()).toEqual(
		expect.arrayContaining([
			{ _tag: "Exit", requestId: "1", exit: listResult },
			{ _tag: "Exit", requestId: "2", exit: listResult },
		]),
	);
	expect(singleResponse.status).toBe(200);
	expect(await singleResponse.json()).toEqual([
		{ _tag: "Exit", requestId: "3", exit: { _tag: "Success", value: wireProject } },
	]);
	expect(opened).toBe(3);
	expect(closed.sort()).toEqual([1, 2, 3]);
});

it("encodes acquisition failures on all database-backed procedures and releases resources", async () => {
	const error = new DatabaseConnectionError({ message: "Database connection failed" });
	let closed = 0;
	const database = Layer.effect(
		Database,
		Effect.gen(function* () {
			yield* Effect.acquireRelease(Effect.void, () =>
				Effect.sync(() => {
					closed++;
				}),
			);
			return yield* error;
		}),
	);
	const worker = makeWorker(database, fakeAuth().layer);

	const response = await worker.fetch(
		request("/rpc", [
			rpc("1", "listProjects", null),
			rpc("2", "getProject", { id: 1 }),
			rpc("3", "createProject", { name: "Apollo", description: "To the Moon" }),
		]),
		{},
		ctx,
	);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual(
		expect.arrayContaining(
			["1", "2", "3"].map((requestId) => ({
				_tag: "Exit",
				requestId,
				exit: {
					_tag: "Failure",
					cause: [
						{ _tag: "Fail", error: { _tag: "DatabaseConnectionError", message: error.message } },
					],
				},
			})),
		),
	);
	expect(closed).toBe(3);
});

it("releases the connection when an in-flight RPC request is aborted", async () => {
	const querying = Deferred.makeUnsafe<void>();
	const released = Deferred.makeUnsafe<void>();
	const database = Layer.effect(
		Database,
		Effect.gen(function* () {
			yield* Effect.acquireRelease(Effect.void, () => Deferred.succeed(released, undefined));
			return yield* clientWithQuery(
				Effect.andThen(Deferred.succeed(querying, undefined), Effect.never),
			);
		}),
	);
	const worker = makeWorker(database, fakeAuth().layer);
	const abort = new AbortController();
	const response = worker.fetch(
		request("/rpc", [rpc("1", "listProjects", null)], abort.signal),
		{},
		ctx,
	);

	await Effect.runPromise(Deferred.await(querying));
	expect(await Effect.runPromise(Deferred.isDone(released))).toBe(false);
	abort.abort();

	expect((await response).status).toBe(499);
	await Effect.runPromise(Deferred.await(released));
});

it("gives a new project the account of the session, whatever the input says", async () => {
	const written: unknown[][] = [];
	const row = { id: 1, name: "Apollo", description: "", createdBy: "me", createdAt: new Date(0) };
	const database = Layer.effect(
		Database,
		clientWithQuery(Effect.succeed([row]), (params) => written.push([...params])),
	);
	const worker = makeWorker(database, fakeAuth().layer);
	const payload = { name: "Apollo", description: "", createdBy: "somebody else" };
	const response = await worker.fetch(
		request("/rpc", [rpc("1", "createProject", payload)]),
		{},
		ctx,
	);
	expect(await response.json()).toMatchObject([
		{ exit: { _tag: "Success", value: { createdBy: "me" } } },
	]);
	expect(written).toEqual([["Apollo", "", "me"]]);
});

it("logs who changed access, without addresses, and no read or failed change", async () => {
	const log = spyOn(console, "log").mockImplementation(() => undefined);
	try {
		const run = async (rows: ReadonlyArray<object>, tag: string, payload: unknown) => {
			const database = Layer.effect(Database, clientWithQuery(Effect.succeed(rows)));
			await makeWorker(database, fakeAuth().layer).fetch(
				request("/rpc", [rpc("1", tag, payload)]),
				{},
				ctx,
			);
			return log.mock.calls.splice(0).map(([line]) => JSON.parse(String(line)));
		};
		expect(await run([{ id: "k1" }], "revokeApiKey", { id: "k1" })).toEqual([
			expect.objectContaining({
				level: "INFO",
				message: "Access changed",
				annotations: { action: "revokeApiKey", actorId: "me", apiKeyId: "k1" },
			}),
		]);
		expect(await run([], "revokeApiKey", { id: "k1" })).toEqual([]);
		expect(await run([], "listAccounts", null)).toEqual([]);
	} finally {
		log.mockRestore();
	}
});
