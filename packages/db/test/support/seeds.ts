import { PgTypes } from "@effect/sql-pg";
import { Effect } from "effect";
import { Database } from "../../src/database.js";
import type { NewProject } from "../../src/schema/index.js";

export const seedProjects = (...projects: Array<Omit<NewProject, "id">>) =>
	Effect.gen(function* () {
		const sql = yield* Database;
		yield* sql.withTransaction(
			Effect.forEach(
				projects,
				({ name, description, createdBy = null, createdAt }) => sql`
      INSERT INTO projects (name, description, created_by, created_at)
      VALUES (${name}, ${description}, ${createdBy}, ${createdAt ? PgTypes.timestamptz(createdAt) : sql.literal("DEFAULT")})
    `,
				{ discard: true },
			),
		);
	});
