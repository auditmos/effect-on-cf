/**
 * Account Schemas
 *
 * @module
 */
import { Schema as S, SchemaTransformation } from "effect";

/** Better Auth's default minimum, which the server enforces whoever sets the password. */
export const MIN_PASSWORD_LENGTH = 8;

/** An address as accounts are stored and found by: trimmed and in lower case. */
export const EmailSchema = S.String.pipe(
	S.decode(SchemaTransformation.trim()),
	S.decode(SchemaTransformation.toLowerCase()),
	S.check(
		S.isPattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, { message: "Invalid email format" }),
		S.isMaxLength(254, { message: "Email is too long" }),
	),
);

/** Set, never set since the invitation, or ended by an admin who issued a new link. */
export const PasswordStateSchema = S.Literals(["set", "invited", "reset"]);
export type PasswordState = typeof PasswordStateSchema.Type;

/** What a link is for: a new account's first password, or a new one an admin asked for. */
export const PasswordLinkKindSchema = S.Literals(["invite", "reset"]);
export type PasswordLinkKind = typeof PasswordLinkKindSchema.Type;

/** The page that sets a password. A browser never sends what follows `#`, so no request log holds the token. */
export const PASSWORD_LINK_PAGE = "/set-password";
export const passwordLinkUrl = (origin: string, token: string) =>
	`${new URL(PASSWORD_LINK_PAGE, origin)}#${new URLSearchParams({ token })}`;
