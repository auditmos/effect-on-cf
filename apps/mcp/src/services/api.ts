import { ApiKeyMiddleware, ApiKeyMissing, WorkerApi } from "@repo/contracts/api";
import { Context, Effect, Layer, Option, Schema } from "effect";
import {
	FetchHttpClient,
	type HttpClient,
	HttpClientRequest,
	HttpServerRequest,
} from "effect/http";
import { HttpApiClient, HttpApiMiddleware } from "effect/http-api";

export const ApiClient = Context.Service<HttpApiClient.ForApi<typeof WorkerApi>>("mcp/ApiClient");

/**
 * Passes on the API key of whoever called the tool. This Worker has no key of
 * its own, so a tool can do what its caller may and nothing more.
 */
const CallerKey = HttpApiMiddleware.layerClient(
	ApiKeyMiddleware,
	Effect.fn(function* ({ next, request }) {
		const caller = yield* Effect.serviceOption(HttpServerRequest.HttpServerRequest);
		const authorization = Option.getOrUndefined(caller)?.headers.authorization;
		if (authorization === undefined) return yield* new ApiKeyMissing();
		return yield* next(HttpClientRequest.setHeader(request, "authorization", authorization));
	}),
);

export const makeApiClient = (baseUrl: URL, http: Layer.Layer<HttpClient.HttpClient>) =>
	Layer.effect(ApiClient, HttpApiClient.make(WorkerApi, { baseUrl })).pipe(
		Layer.provide(CallerKey),
		Layer.provide(http),
		Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { redirect: "manual" })),
	);

export class ApiUnavailable extends Schema.TaggedError<ApiUnavailable>()("ApiUnavailable", {
	message: Schema.Literal("The API is unavailable."),
}) {}

/** The caller's key does not open this. The message tells an assistant what its user has to fix. */
export class ApiRefused extends Schema.TaggedError<ApiRefused>()("ApiRefused", {
	message: Schema.String,
}) {}

export const apiUnavailable = () => new ApiUnavailable({ message: "The API is unavailable." });

/** What a tool behind an API key answers for a failure it does not name itself. */
export const apiFailure = (error: { readonly _tag: string }) => {
	switch (error._tag) {
		case "ApiKeyMissing":
		case "Unauthorized":
			return new ApiRefused({
				message:
					"The API key is missing or does not work. Send one in the header Authorization: Bearer.",
			});
		case "Forbidden":
			return new ApiRefused({ message: "The account of this API key may not do that." });
		default:
			return apiUnavailable();
	}
};

export const withApiDeadline = Effect.timeout("10 seconds");
