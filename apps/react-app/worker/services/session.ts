import { allows, CurrentUser, RequiredAccess } from "@repo/contracts/access";
import { SessionMiddleware } from "@repo/contracts/rpc";
import { Forbidden, Unauthorized } from "@repo/domain";
import { Context, Effect, Layer, Option } from "effect";
import { Auth } from "./auth";

/**
 * Checks the session and the procedure's required access before the handler
 * opens its connection. Identity comes from the signed cookie alone: a client
 * can put any header in the body of an RPC call.
 */
export const SessionMiddlewareLive = Layer.effect(
	SessionMiddleware,
	Effect.gen(function* () {
		const auth = yield* Auth;
		return SessionMiddleware.of((effect, { headers, rpc }) =>
			Effect.gen(function* () {
				// The gateway has checked `origin` against the request's own address.
				const { cookie, origin } = headers;
				const user =
					cookie === undefined || origin === undefined
						? Option.none()
						: yield* auth.find({ cookie, origin });
				if (Option.isNone(user)) return yield* new Unauthorized();
				if (!allows(Context.get(rpc.annotations, RequiredAccess), user.value)) {
					return yield* new Forbidden();
				}
				return yield* Effect.provideService(effect, CurrentUser, user.value);
			}),
		);
	}),
);
