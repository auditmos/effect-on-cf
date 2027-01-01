import { MIN_PASSWORD_LENGTH } from "@repo/domain";
import { createAuthClient } from "better-auth/client";

/** Signing in and out, and passwords: Better Auth's own endpoints on this origin. */
export const authClient = createAuthClient();

/** What to show for a failed call, or nothing if it succeeded. */
export function authErrorMessage(
	error: { readonly status: number; readonly code?: string | undefined } | null,
	fallback: string,
): string | undefined {
	if (!error) return undefined;
	if (error.status === 429) return "Too many attempts. Wait a minute and try again.";
	switch (error.code) {
		// The server does not say which of the two was wrong, and neither does the panel.
		case "INVALID_EMAIL_OR_PASSWORD":
			return "Wrong email or password.";
		case "INVALID_PASSWORD":
			return "The current password is wrong.";
		case "PASSWORD_TOO_SHORT":
			return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
		case "ACCOUNT_BLOCKED":
			return "This account is blocked. Ask an administrator.";
		default:
			return fallback;
	}
}
