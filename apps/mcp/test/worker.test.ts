import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { HealthResponseSchema, ProjectSchema } from "@repo/contracts/api";
import { DateTime, Effect, Schema } from "effect";
import { McpClient, McpProtocol } from "effect/ai";
import { FetchHttpClient } from "effect/http";

const app = fileURLToPath(new URL("..", import.meta.url));

const waitForEndpoint = async (stdout: ReadableStream<Uint8Array>) => {
	const reader = stdout.getReader();
	const decoder = new TextDecoder();
	let log = "";
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) throw new Error(`cf dev exited before startup\n${log}`);
			log += decoder.decode(value, { stream: true });
			const url = /Ready on (http:\/\/127\.0\.0\.1:\d+)/.exec(log)?.[1];
			if (url) return new URL("/mcp", url);
		}
	} finally {
		reader.releaseLock();
	}
};

test("serves tool discovery and concurrent calls through cf dev", async () => {
	const createdAt = "2026-01-02T03:04:05.000Z";
	const project = {
		id: 42,
		name: "Apollo",
		description: "To the Moon",
		createdBy: "me",
		createdAt,
	};
	const authorization = "Bearer key_caller";
	const paths: string[] = [];
	const api = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch(request) {
			const pathname = new URL(request.url).pathname.replace(/\/$/, "");
			paths.push(pathname);
			if (pathname === "/api/health") return Response.json({ status: "ok", timestamp: createdAt });
			if (
				pathname === "/api/projects/42" &&
				request.headers.get("authorization") === authorization
			) {
				return Response.json(project);
			}
			return new Response(null, { status: 404 });
		},
	});

	try {
		const worker = Bun.spawn(
			[
				// cf dev forwards these flags to the Wrangler dev server it delegates to.
				"node",
				"node_modules/cf/bin/cf",
				"dev",
				"--mode",
				"dev",
				"--ip",
				"127.0.0.1",
				"--port",
				"0",
				"--inspector-port",
				"0",
				"--var",
				`API_URL:${api.url.origin}`,
			],
			{
				cwd: app,
				env: { ...process.env, CF_SEND_TELEMETRY: "false", WRANGLER_SEND_METRICS: "false" },
				stdout: "pipe",
				stderr: "inherit",
				timeout: 15_000,
			},
		);

		try {
			const url = await waitForEndpoint(worker.stdout);
			const [status, first, second] = await Effect.runPromise(
				Effect.gen(function* () {
					const client = yield* McpClient.McpClient;
					const tools = yield* client.listTools();
					const health = tools.find(({ name }) => name === "health");
					const getProject = tools.find(({ name }) => name === "get_project");
					if (!health || !getProject)
						return yield* Effect.die("Expected health and get_project in tool discovery");
					const callProject = () =>
						client.callTool({ tool: getProject, arguments: { id: 42 }, schema: ProjectSchema });
					return yield* Effect.all(
						[
							client.callTool({ tool: health, schema: Schema.toCodecJson(HealthResponseSchema) }),
							callProject(),
							callProject(),
						],
						{ concurrency: 3 },
					);
				}).pipe(
					Effect.provide(
						McpClient.layerHttp({
							url,
							name: "mcp-test",
							version: "0.1.0",
							protocol: McpProtocol.v2026_07_28,
							headers: { authorization },
						}),
					),
					Effect.provide(FetchHttpClient.layer),
					Effect.provideService(FetchHttpClient.Fetch, globalThis.fetch),
					Effect.timeout("5 seconds"),
				),
			);
			expect(status.status).toBe("ok");
			expect(DateTime.formatIso(status.timestamp)).toBe(createdAt);
			expect([first, second]).toEqual([
				{ ...project, createdAt: new Date(createdAt) },
				{ ...project, createdAt: new Date(createdAt) },
			]);
			expect(paths.sort()).toEqual(["/api/health", "/api/projects/42", "/api/projects/42"]);
		} finally {
			worker.kill();
			await worker.exited;
		}
	} finally {
		await api.stop(true);
	}
}, 20_000);
