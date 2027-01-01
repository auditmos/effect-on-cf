import { expect, test } from "bun:test";
import { Effect, Layer } from "effect";
import { McpClient, McpProtocol } from "effect/ai";
import { FetchHttpClient } from "effect/http";
import { makeWorker } from "../src/runtime";

const origin = "http://api.test";
const authorization = "Bearer key_caller";
const timestamp = "2026-01-02T03:04:05.000Z";
const project = {
	id: 42,
	name: "Apollo",
	description: "To the Moon",
	createdBy: "me",
	createdAt: timestamp,
};
const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined };

const withPreconnect = (
	fetch: (...args: Parameters<typeof globalThis.fetch>) => Promise<Response>,
) => Object.assign(fetch, { preconnect: globalThis.fetch.preconnect });

/** An MCP client of the real Worker, with the API behind it answered by `respond`. */
const connect = (headers: Record<string, string>, respond: (request: Request) => Response) => {
	const requests: Request[] = [];
	const api = withPreconnect(async (input, init) => {
		const request = new Request(input, init);
		requests.push(request);
		return respond(request);
	});
	const worker = makeWorker({
		apiUrl: origin,
		http: FetchHttpClient.layer.pipe(Layer.provide(Layer.succeed(FetchHttpClient.Fetch, api))),
	});
	const fetch = withPreconnect(async (input, init) =>
		worker.fetch(new Request(input, init), {}, ctx),
	);
	const run = <A, E>(effect: Effect.Effect<A, E, McpClient.McpClient>) =>
		Effect.runPromise(
			effect.pipe(
				Effect.provide(
					McpClient.layerHttp({
						url: "https://mcp.test/mcp",
						name: "mcp-test",
						version: "0.1.0",
						protocol: McpProtocol.v2026_07_28,
						headers,
					}),
				),
				Effect.provide(FetchHttpClient.layer),
				Effect.provideService(FetchHttpClient.Fetch, fetch),
				Effect.timeout("3 seconds"),
			),
		);
	const tools = () => run(McpClient.McpClient.use((client) => client.listTools()));
	return {
		/** What reached the API. */
		requests,
		tools,
		call: async (name: string, args?: Record<string, unknown>) => {
			const tool = (await tools()).find((candidate) => candidate.name === name);
			if (!tool) throw new Error(`No tool ${name}`);
			return run(
				McpClient.McpClient.use((client) =>
					client.callTool({ tool, ...(args ? { arguments: args } : {}) }),
				),
			);
		},
	};
};

const healthy = () => Response.json({ status: "ok", timestamp });
const paths = (requests: readonly Request[]) =>
	requests.map(({ url }) => new URL(url).pathname.replace(/\/$/, ""));

test("advertises read-only tools to anyone, without reaching the API", async () => {
	const { tools, requests } = connect({}, healthy);
	const listed = await tools();
	expect(listed.map(({ name }) => name).sort()).toEqual(["get_project", "health"]);
	for (const tool of listed) {
		expect(tool.annotations?.readOnlyHint).toBe(true);
		expect(tool.inputSchema.type).toBe("object");
		expect(tool.outputSchema?.type).toBe("object");
	}
	expect(requests).toEqual([]);
});

test("encodes results, and passes the caller's own key on only where one is needed", async () => {
	const { call, requests } = connect({ authorization }, (request) =>
		request.url.includes("/health") ? healthy() : Response.json(project),
	);
	expect((await call("health")).structuredContent).toEqual({ status: "ok", timestamp });
	expect((await call("get_project", { id: 42 })).structuredContent).toEqual(project);
	expect(paths(requests)).toEqual(["/api/health", "/api/projects/42"]);
	expect(requests.map(({ headers }) => headers.get("authorization"))).toEqual([
		null,
		authorization,
	]);
	for (const { method, redirect } of requests) {
		expect({ method, redirect }).toEqual({ method: "GET", redirect: "manual" });
	}
});

test("rejects invalid or unknown arguments before reaching the API", async () => {
	const { call, requests } = connect({ authorization }, () => Response.json(project));
	for (const args of [{ id: "42" }, { id: 2147483648 }, { id: 42, unexpected: true }]) {
		expect((await call("get_project", args)).isError).toBe(true);
	}
	expect(requests).toEqual([]);
});

test("returns useful tool errors without including upstream error messages", async () => {
	const { call } = connect({ authorization }, (request) =>
		new URL(request.url).pathname === "/api/projects/43"
			? Response.json(
					{ _tag: "ProjectNotFoundError", id: 43, message: "internal details" },
					{ status: 404 },
				)
			: new Response("internal details", { status: 503 }),
	);
	expect(await call("get_project", { id: 43 })).toMatchObject({
		isError: true,
		content: [{ type: "text", text: "Project not found: 43" }],
	});
	for (const result of [await call("health"), await call("get_project", { id: 42 })]) {
		expect(result).toMatchObject({
			isError: true,
			content: [{ type: "text", text: "The API is unavailable." }],
		});
	}
});

test("asks a caller without a key for one, before reaching the API", async () => {
	const { call, requests } = connect({}, healthy);
	const result = await call("get_project", { id: 42 });
	expect(result.isError).toBe(true);
	expect(JSON.stringify(result.content)).toContain("API key is missing");
	expect(requests).toEqual([]);
	expect((await call("health")).isError).toBe(false);
});

test("tells a caller why their key was refused", async () => {
	for (const [tag, status, message] of [
		["Unauthorized", 401, "does not work"],
		["Forbidden", 403, "may not do that"],
	] as const) {
		const { call } = connect({ authorization }, () => Response.json({ _tag: tag }, { status }));
		const result = await call("get_project", { id: 42 });
		expect(result.isError).toBe(true);
		expect(JSON.stringify(result.content)).toContain(message);
	}
});
