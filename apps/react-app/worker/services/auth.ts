import { findSession, handleAuthRequest } from "@repo/auth";
import type { CurrentUser } from "@repo/contracts/access";
import type { Database } from "@repo/db/database";
import type { DatabaseConnectionError } from "@repo/domain";
import { Context, Effect, Layer, type Option } from "effect";

/** Signing in and out, and the account behind a session cookie. */
export class Auth extends Context.Service<
	Auth,
	{
		/** Answers `/api/auth/*`. */
		readonly handle: (request: Request) => Effect.Effect<Response, DatabaseConnectionError>;
		readonly find: (session: {
			readonly cookie: string;
			readonly origin: string;
		}) => Effect.Effect<Option.Option<CurrentUser["Service"]>, DatabaseConnectionError>;
	}
>()("@repo/react-app/Auth") {}

/** Each call opens its own connection and closes it, as a handler does. */
export const makeAuthLayer = (
	database: Layer.Layer<Database, DatabaseConnectionError>,
	secret: Effect.Effect<string | undefined>,
) => {
	const withDatabase = Effect.provide(database, { local: true });
	return Layer.succeed(Auth, {
		handle: (request) =>
			Effect.flatMap(secret, (secret) => handleAuthRequest(secret, request)).pipe(withDatabase),
		find: (session) =>
			Effect.flatMap(secret, (secret) => findSession({ ...session, secret })).pipe(withDatabase),
	});
};
