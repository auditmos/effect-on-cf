import { DatabaseConnectionError, Forbidden, Unauthorized } from "@repo/domain";
import { Data } from "effect";
import { HttpApiMiddleware, HttpApiSecurity } from "effect/http-api";
import type { CurrentUser } from "../../access";

/** The client has no key to send, so it makes no request. */
export class ApiKeyMissing extends Data.TaggedError("ApiKeyMissing") {}

/**
 * Checks the key in `Authorization: Bearer` and the endpoint's `RequiredAccess`.
 * A generated client does not compile until it says where its key comes from.
 */
export class ApiKeyMiddleware extends HttpApiMiddleware.Service<
	ApiKeyMiddleware,
	{ provides: CurrentUser; clientError: ApiKeyMissing }
>()("@repo/contracts/ApiKeyMiddleware", {
	requiredForClient: true,
	security: { bearer: HttpApiSecurity.bearer },
	error: [Unauthorized, Forbidden, DatabaseConnectionError],
}) {}
