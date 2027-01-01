/**
 * Roles and permissions
 *
 * The file a new project edits: add a permission here, annotate the procedures
 * it opens, and an admin can tick it for an access group. No migration is needed.
 *
 * @module
 */
import { Schema as S } from "effect";

/** An admin reaches everything; a user what their access group opens. */
export const RoleSchema = S.Literals(["admin", "user"]);
export type Role = typeof RoleSchema.Type;

/** `resource:action`. The value is stored in `access_groups.permissions`, so it never changes. */
export const PermissionSchema = S.Literals(["projects:read", "projects:write"]);
export type Permission = typeof PermissionSchema.Type;
export const PERMISSIONS = PermissionSchema.literals;

const GroupNameSchema = S.Trim.pipe(
	S.check(
		S.isMinLength(1, { message: "Name is required" }),
		S.isMaxLength(100, { message: "Name is too long" }),
	),
);

export const AccessGroupInputSchema = S.Struct({
	name: GroupNameSchema,
	permissions: S.Array(PermissionSchema),
});
export type AccessGroupInput = typeof AccessGroupInputSchema.Type;
