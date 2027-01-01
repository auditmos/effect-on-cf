import { createHash, randomBytes, randomUUID } from "node:crypto";
import { AccountQueries } from "@repo/db/queries";
import { PasswordLinkExpiredError, type PasswordLinkKind } from "@repo/domain";
import { Clock, Effect, Option } from "effect";

const HOURS = { invite: 72, reset: 1 } satisfies Record<PasswordLinkKind, number>;

/**
 * The token as Better Auth stores a password reset's with `storeIdentifier:
 * "hashed"`, so its POST /reset-password takes it: once, and with its rules.
 */
const identifierOf = (token: string) =>
	createHash("sha256").update(`reset-password:${token}`).digest("base64url");

/** What an admin passes on. The token is readable only here: the database keeps its hash. */
interface IssuedLink {
	readonly userId: string;
	readonly kind: PasswordLinkKind;
	readonly token: string;
	readonly expiresAt: Date;
}

/** Issues a link that sets the account's password, once, and ends its earlier ones. */
export const issueLink = (userId: string, kind: PasswordLinkKind) =>
	Effect.gen(function* () {
		const token = randomBytes(32).toString("base64url");
		const expiresAt = new Date((yield* Clock.currentTimeMillis) + HOURS[kind] * 3_600_000);
		yield* AccountQueries.replacePasswordToken({
			id: randomUUID(),
			identifier: identifierOf(token),
			userId,
			expiresAt,
		});
		return { userId, kind, token, expiresAt } satisfies IssuedLink;
	});

/** Whose a link is and what for. An expired, used, replaced or unknown one is refused alike. */
export const passwordLinkOwner = (token: string) =>
	Effect.gen(function* () {
		const now = new Date(yield* Clock.currentTimeMillis);
		const owner = yield* AccountQueries.findPasswordToken(identifierOf(token), now);
		return yield* Option.match(owner, {
			onNone: () => Effect.fail(new PasswordLinkExpiredError()),
			onSome: Effect.succeed,
		});
	});
