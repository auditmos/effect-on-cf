/**
 * Worker API Definition
 *
 * Main HttpApi class that defines the complete API structure.
 *
 * @module
 */
import { HttpApi, HttpApiMiddleware } from "effect/http-api";
import { HealthGroup, ProjectsGroup } from "./groups";

/** All REST endpoints are served under `/api`. */
export class WorkerApi extends HttpApi.make("WorkerApi")
	.add(HealthGroup)
	.add(ProjectsGroup)
	.middleware(HttpApiMiddleware.ProblemDetails)
	.prefix("/api") {}
