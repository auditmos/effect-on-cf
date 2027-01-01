import { randomUUID } from "node:crypto";
import { AccountQueries } from "@repo/db/queries";
import { Forbidden, OwnAccountError, type Role } from "@repo/domain";
import { Data, Effect, Option } from "effect";
import { issueLink } from "./password-links";
import { transaction } from "./transaction";

/**
 * The account an admin acts on. Never their own, and only while they can still
 * sign in themselves, so such an admin always remains. Both accounts stay
 * locked: of two admins who act on each other at once, the second is refused.
 */
const actOn = (actorId: string, userId: string) =>
	Effect.gen(function* () {
		if (actorId === userId) return yield* new OwnAccountError();
		yield* AccountQueries.lockAccounts([actorId, userId]);
		const actor = yield* AccountQueries.getAccount(actorId).pipe(
			Effect.catchTag("AccountNotFoundError", () => new Forbidden()),
		);
		if (actor.role !== "admin" || actor.blocked || actor.password !== "set") {
			return yield* new Forbidden();
		}
		return yield* AccountQueries.getAccount(userId);
	});

/** Adds an account with no password, and the link its owner sets one with. */
export const inviteUser = (input: {
	readonly email: string;
	readonly role: Role;
	readonly accessGroupId: number | null;
}) =>
	Effect.gen(function* () {
		const id = randomUUID();
		yield* AccountQueries.insertAccount({ id, ...input });
		return yield* issueLink(id, "invite");
	}).pipe(transaction);

/** Takes back an invitation. An account anyone has used is blocked instead. */
export const deleteInvitation = (actorId: string, userId: string) =>
	Effect.gen(function* () {
		yield* actOn(actorId, userId);
		yield* AccountQueries.deleteUnusedAccount(userId);
	}).pipe(transaction);

/**
 * A new link for an account. An invited one gets its invitation again. One with
 * a password loses it and its sessions at once: whoever holds them is out.
 */
const renewLink = ({ id, password }: AccountQueries.Account) =>
	Effect.gen(function* () {
		if (password === "invited") return yield* issueLink(id, "invite");
		yield* AccountQueries.endPassword(id);
		yield* AccountQueries.endSessions(id);
		return yield* issueLink(id, "reset");
	});

export const renewPasswordLink = (actorId: string, userId: string) =>
	actOn(actorId, userId).pipe(Effect.flatMap(renewLink), transaction);

/** Holds from the account's next request, as its sessions end and no longer count. */
export const setBlocked = (actorId: string, userId: string, blocked: boolean) =>
	Effect.gen(function* () {
		yield* actOn(actorId, userId);
		yield* AccountQueries.setBlocked(userId, blocked);
		if (blocked) yield* AccountQueries.endSessions(userId);
	}).pipe(transaction);

export const setRole = (actorId: string, userId: string, role: Role) =>
	Effect.gen(function* () {
		yield* actOn(actorId, userId);
		yield* AccountQueries.setRole(userId, role);
	}).pipe(transaction);

export const setAccessGroup = (userId: string, groupId: number | null) =>
	Effect.gen(function* () {
		yield* AccountQueries.getAccount(userId);
		yield* AccountQueries.setAccessGroup(userId, groupId);
	}).pipe(transaction);

/** The account has a password, and a new link would end it: ask for that by name. */
class PasswordSetError extends Data.TaggedError("PasswordSetError")<{
	readonly email: string;
}> {}

/**
 * The first admin, and the way back when none can sign in: makes the account
 * an unblocked admin, adding it if there is none, and issues its link.
 */
export const createAdmin = ({
	email,
	reset,
}: {
	readonly email: string;
	readonly reset: boolean;
}) =>
	Effect.gen(function* () {
		const found = yield* AccountQueries.findAccountByEmail(email);
		if (Option.isNone(found)) {
			return yield* inviteUser({ email, role: "admin", accessGroupId: null });
		}
		const account = found.value;
		if (account.password === "set" && !reset) return yield* new PasswordSetError({ email });
		yield* AccountQueries.setRole(account.id, "admin");
		yield* AccountQueries.setBlocked(account.id, false);
		return yield* renewLink(account);
	}).pipe(transaction);
