import {
	AccessGroupExistsError,
	type AccessGroupInput,
	AccessGroupInUseError,
	AccessGroupNotFoundError,
	PermissionSchema,
} from "@repo/domain";
import { Effect, Schema } from "effect";
import type { SqlClient, SqlError } from "effect/sql";
import { Database } from "../database.js";

const groupRow = Schema.Struct({
	id: Schema.Int,
	name: Schema.String,
	permissions: Schema.Array(Schema.String),
	accounts: Schema.Int,
});

const decodeGroups = Schema.decodeUnknownEffect(Schema.Array(groupRow));
const isPermission = Schema.is(PermissionSchema);

/** Every group with how many accounts it has, by name. */
export const listGroups = Effect.gen(function* () {
	const sql = yield* Database;
	const groups = yield* decodeGroups(
		yield* sql`
      SELECT g.id, g.name, g.permissions, COUNT(u.id)::int AS accounts
      FROM access_groups g LEFT JOIN users u ON u.access_group_id = g.id
      GROUP BY g.id ORDER BY g.name
    `,
	);
	// A permission the code no longer has is not shown, and goes at the next save.
	return groups.map((group) => ({ ...group, permissions: group.permissions.filter(isPermission) }));
}).pipe(Effect.orDie);

const nameTaken =
	(name: string) =>
	<A, R>(effect: Effect.Effect<A, SqlError.SqlError, R>) =>
		Effect.catch(effect, (error) =>
			error.reason._tag === "UniqueViolation"
				? Effect.fail(new AccessGroupExistsError({ name }))
				: Effect.die(error),
		);

const write = (
	statement: (sql: SqlClient.SqlClient) => Effect.Effect<ReadonlyArray<object>, SqlError.SqlError>,
) => Effect.flatMap(Database, statement);

export const createGroup = ({ name, permissions }: AccessGroupInput) =>
	write(
		(sql) => sql`
      INSERT INTO access_groups (name, permissions) VALUES (${name}, ${permissions}::text[])
    `,
	).pipe(nameTaken(name), Effect.asVoid);

export const updateGroup = (id: number, { name, permissions }: AccessGroupInput) =>
	write(
		(sql) => sql`
      UPDATE access_groups SET name = ${name}, permissions = ${permissions}::text[]
      WHERE id = ${id} RETURNING id
    `,
	).pipe(
		nameTaken(name),
		Effect.flatMap((rows) =>
			rows.length === 0 ? Effect.fail(new AccessGroupNotFoundError({ id })) : Effect.void,
		),
	);

export const deleteGroup = (id: number) =>
	write((sql) => sql`DELETE FROM access_groups WHERE id = ${id} RETURNING id`).pipe(
		Effect.catchTag("SqlError", (error) =>
			error.reason._tag === "ConstraintError"
				? Effect.fail(new AccessGroupInUseError({ id }))
				: Effect.die(error),
		),
		Effect.flatMap((rows) =>
			rows.length === 0 ? Effect.fail(new AccessGroupNotFoundError({ id })) : Effect.void,
		),
	);
