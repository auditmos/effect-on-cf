import { Effect } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { Auth } from "./services/auth";

/** Better Auth's own endpoints: signing in and out, and setting a password. */
export const AuthRoutes = HttpRouter.use((router) =>
	Effect.gen(function* () {
		const auth = yield* Auth;
		yield* router.add("*", "/api/auth/*", (request) =>
			HttpServerRequest.toWeb(request).pipe(
				Effect.flatMap(auth.handle),
				Effect.map(HttpServerResponse.fromWeb),
				Effect.catchTag("DatabaseConnectionError", ({ message }) =>
					Effect.succeed(HttpServerResponse.jsonUnsafe({ message }, { status: 503 })),
				),
			),
		);
	}),
);

/**
 * Refuses a request to `/rpc` from another site. Browsers send `Origin` on every
 * POST. The RPC server does not check the content type, so without this a form
 * elsewhere could call a procedure with the person's cookie.
 */
export const sameOrigin = <E, R>(app: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>) =>
	Effect.gen(function* () {
		const request = yield* HttpServerRequest.HttpServerRequest;
		const { origin, pathname } = new URL(request.originalUrl);
		// Better Auth checks the origin of its own requests.
		if (!pathname.startsWith("/api/auth/") && request.headers.origin !== origin) {
			return HttpServerResponse.empty({ status: 403 });
		}
		return yield* app;
	});
