import { ApiKeyLimitError, ApiKeyNotFoundError, MAX_ACTIVE_API_KEYS } from "@repo/domain";
import { Effect, Option, Schema } from "effect";
import { Database } from "../database.js";

const apiKeyRow = Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	last4: Schema.String,
	createdAt: Schema.Date,
	lastUsedAt: Schema.NullOr(Schema.Date),
	revokedAt: Schema.NullOr(Schema.Date),
});
const workingKeyRow = Schema.Struct({
	id: Schema.String,
	userId: Schema.String,
	stale: Schema.Boolean,
});

const decodeKeys = Schema.decodeUnknownEffect(Schema.Array(apiKeyRow));
const decodeWorkingKey = Schema.decodeUnknownEffect(workingKeyRow);

/** An account's keys, newest first, revoked ones too. Never the key itself: only its hash is stored. */
export const listKeys = (userId: string) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		return yield* decodeKeys(
			yield* sql`
        SELECT id, name, last4, created_at AS "createdAt", last_used_at AS "lastUsedAt",
          revoked_at AS "revokedAt"
        FROM api_keys WHERE user_id = ${userId} ORDER BY created_at DESC, id
      `,
		);
	}).pipe(Effect.orDie);

/** Adds a key unless the account has its limit. Lock the account first, or two at once can pass it. */
export const insertKey = (key: {
	readonly id: string;
	readonly userId: string;
	readonly name: string;
	readonly hash: string;
	readonly last4: string;
}) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		const rows = yield* sql`
      INSERT INTO api_keys (id, user_id, name, hash, last4)
      SELECT ${key.id}, ${key.userId}, ${key.name}, ${key.hash}, ${key.last4}
      WHERE (
        SELECT COUNT(*) FROM api_keys WHERE user_id = ${key.userId} AND revoked_at IS NULL
      ) < ${MAX_ACTIVE_API_KEYS}
      RETURNING id
    `.pipe(Effect.orDie);
		if (rows.length === 0) return yield* new ApiKeyLimitError({ limit: MAX_ACTIVE_API_KEYS });
	});

/** Holds from the key's next request. Revoking again keeps the first time. */
export const revokeKey = (id: string) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		const rows = yield* sql`
      UPDATE api_keys SET revoked_at = COALESCE(revoked_at, now()) WHERE id = ${id} RETURNING id
    `.pipe(Effect.orDie);
		if (rows.length === 0) return yield* new ApiKeyNotFoundError({ id });
	});

/** The key with this hash, unless it is revoked. It is `stale` when its last use needs noting. */
export const findWorkingKey = (hash: string) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		const [row] = yield* sql`
      SELECT id, user_id AS "userId",
        (last_used_at IS NULL OR last_used_at < now() - interval '5 minutes') AS stale
      FROM api_keys WHERE hash = ${hash} AND revoked_at IS NULL
    `;
		return row === undefined ? Option.none() : Option.some(yield* decodeWorkingKey(row));
	}).pipe(Effect.orDie);

export const noteUse = (id: string) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		yield* sql`UPDATE api_keys SET last_used_at = now() WHERE id = ${id}`;
	}).pipe(Effect.orDie);
