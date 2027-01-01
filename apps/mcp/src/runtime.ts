import { Worker } from "@repo/cloudflare";
import { ApiOriginSchema } from "@repo/contracts/api";
import { Cause, Effect, Layer, Schema } from "effect";
import { McpProtocol, McpServer } from "effect/ai";
import { type HttpClient, HttpRouter, HttpServer } from "effect/http";
import { version } from "../package.json";
import { makeApiClient } from "./services/api";
import { HealthTools } from "./tools/health";
import { ProjectTools } from "./tools/projects";

/** Anyone can list the tools. The API checks the caller's key whenever one runs. */
const Registrations = Layer.merge(HealthTools, ProjectTools);

export const makeWorker = (options: {
	readonly apiUrl: string;
	/** Carries the calls to the API. */
	readonly http: Layer.Layer<HttpClient.HttpClient>;
}) =>
	Worker.make(
		Effect.gen(function* () {
			const baseUrl = yield* Schema.decodeUnknownEffect(ApiOriginSchema)(options.apiUrl).pipe(
				Effect.mapError(() => new Cause.IllegalArgumentError("Set API_URL to an HTTP(S) origin.")),
			);
			const registrations = Registrations.pipe(Layer.provide(makeApiClient(baseUrl, options.http)));

			// Build the router and registrations once. Each POST owns its MCP execution scope.
			const fetch = yield* HttpRouter.toHttpEffect(
				McpServer.layerHttpRequestScoped({
					name: "effect-worker",
					version,
					path: "/mcp",
					protocols: [McpProtocol.v2026_07_28],
					registrations,
				}).pipe(Layer.provide(HttpServer.layerServices)),
			);
			return { fetch };
		}),
	);
