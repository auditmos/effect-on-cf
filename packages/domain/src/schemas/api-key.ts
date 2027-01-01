/**
 * API Key Schemas
 *
 * @module
 */
import { Schema as S } from "effect";

/** How every key starts, so a leaked one is recognised for what it is. */
export const API_KEY_PREFIX = "key_";

/** Room for a new key, the tool switched over to it, and the old one revoked. */
export const MAX_ACTIVE_API_KEYS = 5;

/** What the key is for, such as the tool that holds it. */
export const ApiKeyNameSchema = S.Trim.pipe(
	S.check(
		S.isMinLength(1, { message: "Name is required" }),
		S.isMaxLength(80, { message: "Name is too long" }),
	),
);
