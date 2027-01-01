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
	createdAt: Schema.Date,
}) satisfies Schema.Schema<Project>;

const decodeProjects = Schema.decodeUnknownEffect(Schema.Array(projectRow));
const decodeProject = Schema.decodeUnknownEffect(projectRow);
const isProjectId = Schema.is(ProjectIdSchema);
const columns = (sql: SqlClient.SqlClient) => sql`id, name, description, created_at AS "createdAt"`;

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

export const createProject = (data: CreateProject) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		const [row] = yield* sql`
      INSERT INTO projects (name, description) VALUES (${data.name}, ${data.description})
      RETURNING ${columns(sql)}
    `.pipe(Effect.mapError(() => new ProjectCreationError({ name: data.name })));
		if (row === undefined) return yield* new ProjectCreationError({ name: data.name });
		return yield* decodeProject(row).pipe(Effect.orDie);
	});
