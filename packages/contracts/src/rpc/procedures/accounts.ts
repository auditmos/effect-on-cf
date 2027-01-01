import {
	AccessGroupExistsError,
	AccessGroupInputSchema,
	AccessGroupInUseError,
	AccessGroupNotFoundError,
	AccountExistsError,
	AccountInUseError,
	AccountNotFoundError,
	ApiKeyLimitError,
	ApiKeyNameSchema,
	ApiKeyNotFoundError,
	DatabaseConnectionError,
	EmailSchema,
	Forbidden,
	OwnAccountError,
	PasswordLinkExpiredError,
	PasswordLinkKindSchema,
	PasswordStateSchema,
	PermissionSchema,
	RoleSchema,
} from "@repo/domain";
import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";
import { RequiredAccess } from "../../access";
import { SessionMiddleware } from "../middleware";

const MeSchema = Schema.Struct({
	id: Schema.String,
	email: Schema.String,
	role: RoleSchema,
	permissions: Schema.Array(PermissionSchema),
});
export type Me = typeof MeSchema.Type;

const AccountSchema = Schema.Struct({
	id: Schema.String,
	email: Schema.String,
	role: RoleSchema,
	blocked: Schema.Boolean,
	accessGroupId: Schema.NullOr(Schema.Number),
	password: PasswordStateSchema,
	/** How many of its API keys work. */
	apiKeys: Schema.Number,
	createdAt: Schema.DateFromString,
});
export type Account = typeof AccountSchema.Type;

/** The one answer that carries a link's token: the database keeps only its hash. */
const IssuedLinkSchema = Schema.Struct({
	kind: PasswordLinkKindSchema,
	token: Schema.String,
	expiresAt: Schema.DateFromString,
});
export type IssuedLink = typeof IssuedLinkSchema.Type;

const AccessGroupSchema = Schema.Struct({
	id: Schema.Number,
	name: Schema.String,
	permissions: Schema.Array(PermissionSchema),
	accounts: Schema.Number,
});
export type AccessGroup = typeof AccessGroupSchema.Type;

const ApiKeySchema = Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	last4: Schema.String,
	createdAt: Schema.DateFromString,
	lastUsedAt: Schema.NullOr(Schema.DateFromString),
	revokedAt: Schema.NullOr(Schema.DateFromString),
});
export type ApiKey = typeof ApiKeySchema.Type;

const userId = Schema.String;
const accessGroupId = Schema.NullOr(Schema.Int);

const me = Rpc.make("me", { success: MeSchema, error: DatabaseConnectionError }).annotate(
	RequiredAccess,
	"signed-in",
);

const listAccounts = Rpc.make("listAccounts", {
	success: Schema.Array(AccountSchema),
	error: DatabaseConnectionError,
}).annotate(RequiredAccess, "admin");

const inviteUser = Rpc.make("inviteUser", {
	payload: Schema.Struct({ email: EmailSchema, role: RoleSchema, accessGroupId }),
	success: IssuedLinkSchema,
	error: Schema.Union([AccountExistsError, AccessGroupNotFoundError, DatabaseConnectionError]),
}).annotate(RequiredAccess, "admin");

/** `Forbidden` once more: another admin may have ended the caller's own access meanwhile. */
const actOnError = Schema.Union([
	Forbidden,
	OwnAccountError,
	AccountNotFoundError,
	DatabaseConnectionError,
]);

/** Deletes an account that never had a password or an API key, such as one with a mistyped address. */
const deleteInvitation = Rpc.make("deleteInvitation", {
	payload: Schema.Struct({ userId }),
	error: Schema.Union([AccountInUseError, actOnError]),
}).annotate(RequiredAccess, "admin");

/** Ends the account's password and sessions, if it has them, and its earlier links. */
const renewPasswordLink = Rpc.make("renewPasswordLink", {
	payload: Schema.Struct({ userId }),
	success: IssuedLinkSchema,
	error: actOnError,
}).annotate(RequiredAccess, "admin");

const setRole = Rpc.make("setRole", {
	payload: Schema.Struct({ userId, role: RoleSchema }),
	error: actOnError,
}).annotate(RequiredAccess, "admin");

const setBlocked = Rpc.make("setBlocked", {
	payload: Schema.Struct({ userId, blocked: Schema.Boolean }),
	error: actOnError,
}).annotate(RequiredAccess, "admin");

const setAccessGroup = Rpc.make("setAccessGroup", {
	payload: Schema.Struct({ userId, accessGroupId }),
	error: Schema.Union([AccountNotFoundError, AccessGroupNotFoundError, DatabaseConnectionError]),
}).annotate(RequiredAccess, "admin");

const listAccessGroups = Rpc.make("listAccessGroups", {
	success: Schema.Array(AccessGroupSchema),
	error: DatabaseConnectionError,
}).annotate(RequiredAccess, "admin");

const createAccessGroup = Rpc.make("createAccessGroup", {
	payload: AccessGroupInputSchema,
	error: Schema.Union([AccessGroupExistsError, DatabaseConnectionError]),
}).annotate(RequiredAccess, "admin");

const updateAccessGroup = Rpc.make("updateAccessGroup", {
	payload: Schema.Struct({ id: Schema.Int, ...AccessGroupInputSchema.fields }),
	error: Schema.Union([AccessGroupExistsError, AccessGroupNotFoundError, DatabaseConnectionError]),
}).annotate(RequiredAccess, "admin");

const deleteAccessGroup = Rpc.make("deleteAccessGroup", {
	payload: Schema.Struct({ id: Schema.Int }),
	error: Schema.Union([AccessGroupInUseError, AccessGroupNotFoundError, DatabaseConnectionError]),
}).annotate(RequiredAccess, "admin");

const listApiKeys = Rpc.make("listApiKeys", {
	payload: Schema.Struct({ userId }),
	success: Schema.Array(ApiKeySchema),
	error: DatabaseConnectionError,
}).annotate(RequiredAccess, "admin");

/** The one answer that carries a key: the database keeps only its hash. */
const createApiKey = Rpc.make("createApiKey", {
	payload: Schema.Struct({ userId, name: ApiKeyNameSchema }),
	success: Schema.RedactedFromValue(Schema.String),
	error: Schema.Union([AccountNotFoundError, ApiKeyLimitError, DatabaseConnectionError]),
}).annotate(RequiredAccess, "admin");

const revokeApiKey = Rpc.make("revokeApiKey", {
	payload: Schema.Struct({ id: Schema.String }),
	error: Schema.Union([ApiKeyNotFoundError, DatabaseConnectionError]),
}).annotate(RequiredAccess, "admin");

export const AccountsRpc = RpcGroup.make(
	me,
	listAccounts,
	inviteUser,
	deleteInvitation,
	renewPasswordLink,
	setRole,
	setBlocked,
	setAccessGroup,
	listAccessGroups,
	createAccessGroup,
	updateAccessGroup,
	deleteAccessGroup,
	listApiKeys,
	createApiKey,
	revokeApiKey,
)
	// Covers only the procedures already in the group. Keep it last.
	.middleware(SessionMiddleware);

/** Whose a password link is, asked signed out: the link is the credential. */
const passwordLinkOwner = Rpc.make("passwordLinkOwner", {
	payload: Schema.Struct({ token: Schema.String }),
	success: Schema.Struct({ email: Schema.String, kind: PasswordLinkKindSchema }),
	error: Schema.Union([PasswordLinkExpiredError, DatabaseConnectionError]),
});

/** The procedures that need no session. Everything else belongs in a guarded group. */
export const PublicRpc = RpcGroup.make(passwordLinkOwner);
