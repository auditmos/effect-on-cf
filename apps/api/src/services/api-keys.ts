import { findApiKeyUser } from "@repo/auth/api-keys";
import { allows, CurrentUser, RequiredAccess } from "@repo/contracts/access";
import { ApiKeyMiddleware } from "@repo/contracts/api";
import type { Database } from "@repo/db/database";
import { type DatabaseConnectionError, Forbidden, Unauthorized } from "@repo/domain";
import { Context, Effect, Layer, Option, type Redacted } from "effect";

/** The account an API key acts as. */
export class ApiKeys extends Context.Service<
	ApiKeys,
	{
		readonly find: (
			key: Redacted.Redacted,
		) => Effect.Effect<Option.Option<CurrentUser["Service"]>, DatabaseConnectionError>;
	}
>()("@repo/api/ApiKeys") {}

/** Each lookup opens its own connection and closes it, as a handler does. */
export const makeApiKeysLayer = (database: Layer.Layer<Database, DatabaseConnectionError>) =>
	Layer.succeed(ApiKeys, {
		find: (key) => findApiKeyUser(key).pipe(Effect.provide(database, { local: true })),
	});

/** Checks the key and the endpoint's required access before the request is decoded. */
export const ApiKeyMiddlewareLive = Layer.effect(
	ApiKeyMiddleware,
	Effect.gen(function* () {
		const keys = yield* ApiKeys;
		return ApiKeyMiddleware.of({
			bearer: Effect.fn(function* (httpEffect, { credential, endpoint }) {
				const user = yield* keys.find(credential);
				if (Option.isNone(user)) return yield* new Unauthorized();
				if (!allows(Context.get(endpoint.annotations, RequiredAccess), user.value)) {
					return yield* new Forbidden();
				}
				return yield* Effect.provideService(httpEffect, CurrentUser, user.value);
			}),
		});
	}),
);
