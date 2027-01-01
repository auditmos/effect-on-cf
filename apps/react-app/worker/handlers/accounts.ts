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

/**
 * Logs who changed whose access, once the change holds. Ids only: the log is
 * kept elsewhere than the accounts, so no address belongs in it.
 */
const logChange = (action: string, details: Record<string, unknown>) =>
	Effect.flatMap(CurrentUser, ({ id }) =>
		Effect.logInfo("Access changed").pipe(Effect.annotateLogs({ action, actorId: id, ...details })),
	);

export const makeAccountsHandlers = (database: Layer.Layer<Database, DatabaseConnectionError>) => {
	const withDatabase = Effect.provide(database, { local: true });
	/** Runs a change for whoever the session belongs to, never for an id from the input. */
	const asActor = <A, E, R>(change: (actorId: string) => Effect.Effect<A, E, R>) =>
		Effect.flatMap(CurrentUser, ({ id }) => change(id)).pipe(withDatabase);

	return AccountsRpc.toLayer({
		me: () => CurrentUser,
		listAccounts: () => AccountQueries.listAccounts.pipe(withDatabase),
		inviteUser: ({ email, role, accessGroupId }) =>
			Accounts.inviteUser({ email, role, accessGroupId }).pipe(
				withDatabase,
				Effect.tap(({ userId }) => logChange("inviteUser", { userId, role, accessGroupId })),
			),
		deleteInvitation: ({ userId }) =>
			asActor((actorId) => Accounts.deleteInvitation(actorId, userId)).pipe(
				Effect.tap(() => logChange("deleteInvitation", { userId })),
			),
		renewPasswordLink: ({ userId }) =>
			asActor((actorId) => Accounts.renewPasswordLink(actorId, userId)).pipe(
				Effect.tap(({ kind }) => logChange("renewPasswordLink", { userId, kind })),
			),
		setRole: ({ userId, role }) =>
			asActor((actorId) => Accounts.setRole(actorId, userId, role)).pipe(
				Effect.tap(() => logChange("setRole", { userId, role })),
			),
		setBlocked: ({ userId, blocked }) =>
			asActor((actorId) => Accounts.setBlocked(actorId, userId, blocked)).pipe(
				Effect.tap(() => logChange("setBlocked", { userId, blocked })),
			),
		setAccessGroup: ({ userId, accessGroupId }) =>
			Accounts.setAccessGroup(userId, accessGroupId).pipe(
				withDatabase,
				Effect.tap(() => logChange("setAccessGroup", { userId, accessGroupId })),
			),
		listAccessGroups: () => AccessGroupQueries.listGroups.pipe(withDatabase),
		createAccessGroup: (input) =>
			AccessGroupQueries.createGroup(input).pipe(
				withDatabase,
				Effect.tap(() => logChange("createAccessGroup", { ...input })),
			),
		updateAccessGroup: ({ id, ...input }) =>
			AccessGroupQueries.updateGroup(id, input).pipe(
				withDatabase,
				Effect.tap(() => logChange("updateAccessGroup", { accessGroupId: id, ...input })),
			),
		deleteAccessGroup: ({ id }) =>
			AccessGroupQueries.deleteGroup(id).pipe(
				withDatabase,
				Effect.tap(() => logChange("deleteAccessGroup", { accessGroupId: id })),
			),
		listApiKeys: ({ userId }) => ApiKeyQueries.listKeys(userId).pipe(withDatabase),
		createApiKey: ({ userId, name }) =>
			Accounts.issueApiKey({ userId, name }).pipe(
				withDatabase,
				Effect.tap(() => logChange("createApiKey", { userId, name })),
			),
		revokeApiKey: ({ id }) =>
			ApiKeyQueries.revokeKey(id).pipe(
				withDatabase,
				Effect.tap(() => logChange("revokeApiKey", { apiKeyId: id })),
			),
	});
};
