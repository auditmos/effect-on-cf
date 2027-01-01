import { Worker } from "@repo/cloudflare";
import { PanelRpc } from "@repo/contracts/rpc";
import type { Database } from "@repo/db/database";
import type { DatabaseConnectionError } from "@repo/domain";
import { Effect, Layer, Logger } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { RpcSerialization, RpcServer } from "effect/rpc";
import { AuthRoutes, sameOrigin } from "./gateway";
import { makeAccountsHandlers, makePublicHandlers } from "./handlers/accounts";
import { makeProjectsHandlers } from "./handlers/projects";
import type { Auth } from "./services/auth";
import { SessionMiddlewareLive } from "./services/session";

/** Initialize the router and RPC server once per isolate. */
export const makeWorker = (
	database: Layer.Layer<Database, DatabaseConnectionError>,
	auth: Layer.Layer<Auth>,
) =>
	Worker.make(
		HttpRouter.toHttpEffect(
			Layer.mergeAll(
				AuthRoutes,
				RpcServer.layerHttp({ group: PanelRpc, path: "/rpc", protocol: "http" }),
			).pipe(
				Layer.provide([
					makePublicHandlers(database),
					makeAccountsHandlers(database),
					makeProjectsHandlers(database),
					SessionMiddlewareLive,
					RpcSerialization.layerJson,
					HttpServer.layerServices,
				]),
				Layer.provide(auth),
				// One JSON object a line, whose fields Workers Logs can search.
				Layer.provide(Logger.layer([Logger.consoleJson])),
			),
		).pipe(Effect.map((fetch) => ({ fetch: sameOrigin(fetch) }))),
	);
