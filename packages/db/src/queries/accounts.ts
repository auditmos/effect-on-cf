import {
	AccessGroupNotFoundError,
	AccountExistsError,
	AccountInUseError,
	AccountNotFoundError,
	type PasswordLinkKind,
	PasswordStateSchema,
	PermissionSchema,
	type Role,
	RoleSchema,
} from "@repo/domain";
import { Effect, Option, Schema } from "effect";
import type { SqlClient, SqlError } from "effect/sql";
import { Database } from "../database.js";

const accountRow = Schema.Struct({
	id: Schema.String,
	email: Schema.String,
	role: RoleSchema,
	blocked: Schema.Boolean,
	accessGroupId: Schema.NullOr(Schema.Int),
	password: PasswordStateSchema,
	apiKeys: Schema.Int,
	createdAt: Schema.Date,
});
export type Account = typeof accountRow.Type;

const accessRow = Schema.Struct({
	id: Schema.String,
	email: Schema.String,
	role: RoleSchema,
	permissions: Schema.Array(Schema.String),
});
const linkOwnerRow = Schema.Struct({
	email: Schema.String,
	kind: Schema.Literals(["invite", "reset"]),
});

const decodeAccounts = Schema.decodeUnknownEffect(Schema.Array(accountRow));
const decodeAccess = Schema.decodeUnknownEffect(accessRow);
const decodeLinkOwner = Schema.decodeUnknownEffect(linkOwnerRow);
const isPermission = Schema.is(PermissionSchema);

// Anything but `admin` is a user, so an odd value opens nothing.
const role = (sql: SqlClient.SqlClient) =>
	sql`CASE WHEN u.role = 'admin' THEN 'admin' ELSE 'user' END AS role`;
const credential = (sql: SqlClient.SqlClient) =>
	sql`LEFT JOIN accounts c ON c.user_id = u.id AND c.provider_id = 'credential'`;
const selectAccounts = (sql: SqlClient.SqlClient) => sql`
  SELECT u.id, u.email, ${role(sql)}, u.blocked, u.access_group_id AS "accessGroupId",
    CASE WHEN c.id IS NULL THEN 'invited' WHEN c.password IS NULL THEN 'reset' ELSE 'set' END AS password,
    (SELECT COUNT(*)::int FROM api_keys k WHERE k.user_id = u.id AND k.revoked_at IS NULL) AS "apiKeys",
    u.created_at AS "createdAt"
  FROM users u ${credential(sql)}
`;

/** Every account, oldest first. */
export const listAccounts = Effect.gen(function* () {
	const sql = yield* Database;
	return yield* decodeAccounts(yield* sql`${selectAccounts(sql)} ORDER BY u.created_at, u.id`);
}).pipe(Effect.orDie);

const findAccount = (column: "id" | "email", value: string) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		// Locked, so two changes of one account in overlapping transactions take turns.
		const rows = yield* decodeAccounts(
			yield* sql`${selectAccounts(sql)} WHERE u.${sql(column)} = ${value} FOR UPDATE OF u`,
		);
		return Option.fromUndefinedOr(rows[0]);
	}).pipe(Effect.orDie);

export const findAccountByEmail = (email: string) => findAccount("email", email);

export const getAccount = (id: string) =>
	Effect.flatMap(
		findAccount("id", id),
		Option.match({
			onNone: () => Effect.fail(new AccountNotFoundError({ account: id })),
			onSome: Effect.succeed,
		}),
	);

/** Holds the accounts until the transaction ends, in one order, so two callers never deadlock. */
export const lockAccounts = (ids: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		yield* sql`SELECT id FROM users WHERE ${sql.in("id", ids)} ORDER BY id FOR UPDATE`;
	}).pipe(Effect.orDie);

/** The users table has one foreign key: a broken constraint is a group that does not exist. */
const unknownGroup =
	(groupId: number | null) =>
	<A, R>(effect: Effect.Effect<A, SqlError.SqlError, R>) =>
		Effect.catch(effect, (error) =>
			error.reason._tag === "ConstraintError" && groupId !== null
				? Effect.fail(new AccessGroupNotFoundError({ id: groupId }))
				: Effect.die(error),
		);

/** Adds an account with no password, which cannot sign in until a link sets one. */
export const insertAccount = (account: {
	readonly id: string;
	readonly email: string;
	readonly role: Role;
	readonly accessGroupId: number | null;
}) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		const rows = yield* sql`
      INSERT INTO users (id, name, email, role, access_group_id)
      VALUES (${account.id}, ${account.email}, ${account.email}, ${account.role}, ${account.accessGroupId})
      ON CONFLICT (email) DO NOTHING
      RETURNING id
    `.pipe(unknownGroup(account.accessGroupId));
		if (rows.length === 0) return yield* new AccountExistsError({ email: account.email });
	});

/**
 * Deletes an account nobody has used, with its link. Lock the account first, or
 * a password or a key it gets meanwhile would go with it.
 */
export const deleteUnusedAccount = (id: string) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		const rows = yield* sql`
      DELETE FROM users u WHERE u.id = ${id}
        AND NOT EXISTS (SELECT 1 FROM accounts c WHERE c.user_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM api_keys k WHERE k.user_id = u.id)
      RETURNING u.id
    `.pipe(Effect.orDie);
		if (rows.length === 0) return yield* new AccountInUseError({ account: id });
		yield* sql`DELETE FROM verifications WHERE value = ${id}`.pipe(Effect.orDie);
	});

export const setRole = (id: string, value: Role) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		yield* sql`UPDATE users SET role = ${value}, updated_at = now() WHERE id = ${id}`;
	}).pipe(Effect.orDie);

export const setBlocked = (id: string, blocked: boolean) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		yield* sql`UPDATE users SET blocked = ${blocked}, updated_at = now() WHERE id = ${id}`;
	}).pipe(Effect.orDie);

export const setAccessGroup = (id: string, groupId: number | null) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		yield* sql`
      UPDATE users SET access_group_id = ${groupId}, updated_at = now() WHERE id = ${id}
    `.pipe(unknownGroup(groupId));
	});

export const endSessions = (id: string) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		yield* sql`DELETE FROM sessions WHERE user_id = ${id}`;
	}).pipe(Effect.orDie);

/** Ends the password; the credential row stays, so the account reads as `reset`, not `invited`. */
export const endPassword = (id: string) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		yield* sql`
      UPDATE accounts SET password = NULL, updated_at = now()
      WHERE user_id = ${id} AND provider_id = 'credential'
    `;
	}).pipe(Effect.orDie);

/**
 * Stores a link's hashed token and ends the account's earlier links. Nothing
 * else this configuration keeps in `verifications` has an account's id as its value.
 */
export const replacePasswordToken = (token: {
	readonly id: string;
	readonly identifier: string;
	readonly userId: string;
	readonly expiresAt: Date;
}) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		yield* sql`DELETE FROM verifications WHERE value = ${token.userId}`;
		yield* sql`
      INSERT INTO verifications (id, identifier, value, expires_at)
      VALUES (${token.id}, ${token.identifier}, ${token.userId}, ${token.expiresAt})
    `;
	}).pipe(Effect.orDie);

/** Whose a link is and what for, while it can still set a password. */
export const findPasswordToken = (identifier: string, now: Date) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		const [row] = yield* sql`
      SELECT u.email, CASE WHEN c.id IS NULL THEN 'invite' ELSE 'reset' END AS kind
      FROM verifications v JOIN users u ON u.id = v.value ${credential(sql)}
      WHERE v.identifier = ${identifier} AND v.expires_at > ${now}
    `;
		return row === undefined
			? Option.none<{ readonly email: string; readonly kind: PasswordLinkKind }>()
			: Option.some(yield* decodeLinkOwner(row));
	}).pipe(Effect.orDie);

/**
 * What an account may do, read on every call so a change holds from the next
 * one. None for a blocked account, whatever sessions or API keys it has left.
 */
export const findAccess = (id: string) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		const [row] = yield* sql`
      SELECT u.id, u.email, ${role(sql)}, COALESCE(g.permissions, '{}') AS permissions
      FROM users u LEFT JOIN access_groups g ON g.id = u.access_group_id
      WHERE u.id = ${id} AND NOT u.blocked
    `;
		if (row === undefined) return Option.none();
		const access = yield* decodeAccess(row);
		return Option.some({ ...access, permissions: access.permissions.filter(isPermission) });
	}).pipe(Effect.orDie);
