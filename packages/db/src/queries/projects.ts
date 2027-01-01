import {
	type CreateProject,
	ProjectCreationError,
	ProjectIdSchema,
	ProjectNotFoundError,
} from "@repo/domain";
import { Effect, Schema } from "effect";
import type { SqlClient } from "effect/sql";
import { Database } from "../database.js";
import type { Project } from "../schema/projects.js";

const projectRow = Schema.Struct({
	id: Schema.Int,
	name: Schema.String,
	description: Schema.String,
	createdBy: Schema.NullOr(Schema.String),
	createdAt: Schema.Date,
}) satisfies Schema.Schema<Project>;

const decodeProjects = Schema.decodeUnknownEffect(Schema.Array(projectRow));
const decodeProject = Schema.decodeUnknownEffect(projectRow);
const isProjectId = Schema.is(ProjectIdSchema);
const columns = (sql: SqlClient.SqlClient) =>
	sql`id, name, description, created_by AS "createdBy", created_at AS "createdAt"`;

export const findAllProjects = Effect.gen(function* () {
	const sql = yield* Database;
	const rows = yield* sql`SELECT ${columns(sql)} FROM projects ORDER BY id`;
	return yield* decodeProjects(rows);
}).pipe(Effect.orDie);

export const findProjectById = (id: number) =>
	Effect.gen(function* () {
		if (isProjectId(id)) {
			const sql = yield* Database;
			const rows = yield* sql`SELECT ${columns(sql)} FROM projects WHERE id = ${id}`.pipe(
				Effect.orDie,
			);
			if (rows.length > 0) return yield* decodeProject(rows[0]).pipe(Effect.orDie);
		}

		return yield* new ProjectNotFoundError({ id, message: `Project not found: ${id}` });
	});

/** Adds a project. Its owner comes from the session or the API key, never from the input. */
export const createProject = (data: CreateProject & { readonly createdBy: string }) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		const [row] = yield* sql`
      INSERT INTO projects (name, description, created_by)
      VALUES (${data.name}, ${data.description}, ${data.createdBy})
      RETURNING ${columns(sql)}
    `.pipe(
			// The one failure a caller can do something about. Any other is unexpected.
			Effect.catchTag("SqlError", (error) =>
				error.reason._tag === "UniqueViolation"
					? Effect.fail(new ProjectCreationError({ name: data.name }))
					: Effect.die(error),
			),
		);
		return yield* decodeProject(row).pipe(Effect.orDie);
	});
