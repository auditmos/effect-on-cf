/**
 * Who is calling, and what a call requires
 *
 * Shared by the panel's RPC and the REST API: a session and an API key give the
 * same `CurrentUser`, and one rule decides what it may do.
 *
 * @module
 */
import type { Permission, Role } from "@repo/domain";
import { Context } from "effect";

/** The account behind a call and what it may do now. Only a middleware provides it. */
export class CurrentUser extends Context.Service<
	CurrentUser,
	{
		readonly id: string;
		readonly email: string;
		readonly role: Role;
		readonly permissions: ReadonlyArray<Permission>;
	}
>()("@repo/contracts/CurrentUser") {}

/** Who may make a call: any account, an admin, or a permission's holder. */
export type Access = "signed-in" | "admin" | Permission | "nobody";

/** Annotate every procedure and endpoint. One without the annotation is closed to everybody. */
export const RequiredAccess = Context.Reference<Access>("@repo/contracts/RequiredAccess", {
	defaultValue: () => "nobody",
});

/** The one rule of access, for the servers to enforce and the panel's menu to follow. */
export const allows = (
	access: Access,
	user: Pick<CurrentUser["Service"], "role" | "permissions">,
) => {
	if (access === "nobody") return false;
	if (access === "signed-in" || user.role === "admin") return true;
	return access !== "admin" && user.permissions.includes(access);
};
