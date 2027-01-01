import { Worker } from "@repo/cloudflare";
import { WorkerApi } from "@repo/contracts/api";
import type { Database } from "@repo/db/database";
import type { DatabaseConnectionError } from "@repo/domain";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder, HttpApiMiddleware, HttpApiScalar } from "effect/http-api";
import { HealthGroupLive } from "@/handlers/health";
import { makeProjectsGroup } from "@/handlers/projects";
import { ApiKeyMiddlewareLive, type ApiKeys } from "@/services/api-keys";

/** Initialize the router and its groups once. Project handlers build the database layer per request. */
export const makeWorker = (
	database: Layer.Layer<Database, DatabaseConnectionError>,
	apiKeys: Layer.Layer<ApiKeys>,
) =>
	Worker.make(
		HttpRouter.toHttpEffect(
			HttpApiBuilder.layer(WorkerApi, { openapiPath: "/api/openapi.json" }).pipe(
				Layer.provide([HealthGroupLive, makeProjectsGroup(database)]),
				Layer.provide(ApiKeyMiddlewareLive),
				Layer.provide(HttpApiMiddleware.layerProblemDetails()),
				Layer.merge(HttpApiScalar.layer(WorkerApi, { path: "/api/docs" })),
				Layer.provide([apiKeys, HttpServer.layerServices]),
			),
		).pipe(Effect.map((fetch) => ({ fetch }))),
	);
