import { randomUUID } from "node:crypto";
import { AccountQueries } from "@repo/db/queries";
import { OwnAccountError, type Role } from "@repo/domain";
import { Data, Effect, Option } from "effect";
import { issueLink } from "./password-links";
import { transaction } from "./transaction";

/** Nobody does this to the account they act as, so an admin always remains. */
const notOwn = (actorId: string, userId: string) =>
	actorId === userId ? Effect.fail(new OwnAccountError()) : Effect.void;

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
	Effect.gen(function* () {
		yield* notOwn(actorId, userId);
		return yield* renewLink(yield* AccountQueries.getAccount(userId));
	}).pipe(transaction);

/** Holds from the account's next request, as its sessions end and no longer count. */
export const setBlocked = (actorId: string, userId: string, blocked: boolean) =>
	Effect.gen(function* () {
		yield* notOwn(actorId, userId);
		yield* AccountQueries.getAccount(userId);
		yield* AccountQueries.setBlocked(userId, blocked);
		if (blocked) yield* AccountQueries.endSessions(userId);
	}).pipe(transaction);

export const setRole = (actorId: string, userId: string, role: Role) =>
	Effect.gen(function* () {
		yield* notOwn(actorId, userId);
		yield* AccountQueries.getAccount(userId);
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
