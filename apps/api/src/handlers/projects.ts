import { CurrentUser } from "@repo/contracts/access";
import { WorkerApi } from "@repo/contracts/api";
import type { Database } from "@repo/db/database";
import { ProjectQueries } from "@repo/db/queries";
import type { DatabaseConnectionError } from "@repo/domain";
import { Effect, type Layer } from "effect";
import { HttpApiBuilder } from "effect/http-api";

export const makeProjectsGroup = (database: Layer.Layer<Database, DatabaseConnectionError>) => {
	// Each handler gets a fresh layer, even when several requests overlap.
	const withDatabase = Effect.provide(database, { local: true });

	return HttpApiBuilder.group(WorkerApi, "projects", (handlers) =>
		handlers
			.handle("list", () =>
				ProjectQueries.findAllProjects.pipe(
					Effect.map((projects) => ({ projects, total: projects.length })),
					withDatabase,
				),
			)
			.handle("get", ({ params: { id } }) => ProjectQueries.findProjectById(id).pipe(withDatabase))
			.handle("create", ({ payload }) =>
				Effect.flatMap(CurrentUser, ({ id }) =>
					ProjectQueries.createProject({ ...payload, createdBy: id }),
				).pipe(withDatabase),
			),
	);
};
