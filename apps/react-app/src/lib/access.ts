import type { Access } from "@repo/contracts/access";
import type { Permission } from "@repo/domain";

/** What the access group form calls each permission. A new one does not compile until it is named. */
export const PERMISSION_LABELS: Record<Permission, string> = {
	"projects:read": "View projects",
	"projects:write": "Create projects",
};

/**
 * The panel's screens, in menu order, and who may open each. It decides what the
 * menu shows; the server checks every call whatever the menu says.
 */
export const SCREENS = [
	{ to: "/", label: "Projects", access: "projects:read" },
	{ to: "/users", label: "Users", access: "admin" },
	{ to: "/groups", label: "Access groups", access: "admin" },
	{ to: "/account", label: "My account", access: "signed-in" },
] as const satisfies ReadonlyArray<{ to: string; label: string; access: Access }>;
