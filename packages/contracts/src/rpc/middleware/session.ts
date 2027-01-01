import { DatabaseConnectionError, Forbidden, Unauthorized } from "@repo/domain";
import { Schema } from "effect";
import { RpcMiddleware } from "effect/rpc";
import type { CurrentUser } from "../../access";

export class SessionMiddleware extends RpcMiddleware.Service<
	SessionMiddleware,
	{ provides: CurrentUser }
>()("@repo/contracts/SessionMiddleware", {
	error: Schema.Union([Unauthorized, Forbidden, DatabaseConnectionError]),
}) {}
