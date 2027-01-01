/**
 * Health Endpoint Definition
 *
 * Simple health check endpoint for monitoring.
 *
 * @module
 */

import { Schema as S } from "effect";
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";

/**
 * Health check response schema.
 */
export const HealthResponseSchema = S.Struct({
	status: S.Literal("ok"),
	timestamp: S.DateTimeUtc,
});
export type HealthResponse = typeof HealthResponseSchema.Type;

/**
 * Health endpoint group definition.
 */
export const HealthGroup = HttpApiGroup.make("health")
	.add(
		HttpApiEndpoint.get("check", "/", { success: HealthResponseSchema }).annotate(
			OpenApi.Summary,
			"Check that the API is up",
		),
	)
	.prefix("/health");
