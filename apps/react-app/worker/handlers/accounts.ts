import * as Accounts from "@repo/auth";
import { CurrentUser } from "@repo/contracts/access";
import { AccountsRpc, PublicRpc } from "@repo/contracts/rpc";
import type { Database } from "@repo/db/database";
import { AccessGroupQueries, AccountQueries, ApiKeyQueries } from "@repo/db/queries";
import type { DatabaseConnectionError } from "@repo/domain";
import { Effect, type Layer } from "effect";

export const makePublicHandlers = (database: Layer.Layer<Database, DatabaseConnectionError>) =>
	PublicRpc.toLayer({
		passwordLinkOwner: ({ token }) =>
			Accounts.passwordLinkOwner(token).pipe(Effect.provide(database, { local: true })),
	});

export const makeAccountsHandlers = (database: Layer.Layer<Database, DatabaseConnectionError>) => {
	const withDatabase = Effect.provide(database, { local: true });
	/** Who is acting, from the session, never from the input. */
	const actorId = Effect.map(CurrentUser, ({ id }) => id);

	return AccountsRpc.toLayer({
		me: () => CurrentUser,
		listAccounts: () => AccountQueries.listAccounts.pipe(withDatabase),
		inviteUser: (input) => Accounts.inviteUser(input).pipe(withDatabase),
		renewPasswordLink: ({ userId }) =>
			Effect.flatMap(actorId, (actor) => Accounts.renewPasswordLink(actor, userId)).pipe(
				withDatabase,
			),
		setRole: ({ userId, role }) =>
			Effect.flatMap(actorId, (actor) => Accounts.setRole(actor, userId, role)).pipe(withDatabase),
		setBlocked: ({ userId, blocked }) =>
			Effect.flatMap(actorId, (actor) => Accounts.setBlocked(actor, userId, blocked)).pipe(
				withDatabase,
			),
		setAccessGroup: ({ userId, accessGroupId }) =>
			Accounts.setAccessGroup(userId, accessGroupId).pipe(withDatabase),
		listAccessGroups: () => AccessGroupQueries.listGroups.pipe(withDatabase),
		createAccessGroup: (input) => AccessGroupQueries.createGroup(input).pipe(withDatabase),
		updateAccessGroup: ({ id, ...input }) =>
			AccessGroupQueries.updateGroup(id, input).pipe(withDatabase),
		deleteAccessGroup: ({ id }) => AccessGroupQueries.deleteGroup(id).pipe(withDatabase),
		listApiKeys: ({ userId }) => ApiKeyQueries.listKeys(userId).pipe(withDatabase),
		createApiKey: (input) => Accounts.issueApiKey(input).pipe(withDatabase),
		revokeApiKey: ({ id }) => ApiKeyQueries.revokeKey(id).pipe(withDatabase),
	});
};
