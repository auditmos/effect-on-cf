import { CurrentUser } from "@repo/contracts/access";
import { ProjectsRpc } from "@repo/contracts/rpc";
import type { Database } from "@repo/db/database";
import { ProjectQueries } from "@repo/db/queries";
import type { DatabaseConnectionError } from "@repo/domain";
import { Effect, type Layer } from "effect";

export const makeProjectsHandlers = (database: Layer.Layer<Database, DatabaseConnectionError>) => {
	// Each decoded call owns its connection, including calls in the same batch.
	const withDatabase = Effect.provide(database, { local: true });

	return ProjectsRpc.toLayer({
		listProjects: () =>
			ProjectQueries.findAllProjects.pipe(
				Effect.map((projects) => ({ projects, total: projects.length })),
				withDatabase,
			),
		getProject: ({ id }) => ProjectQueries.findProjectById(id).pipe(withDatabase),
		createProject: (payload) =>
			Effect.flatMap(CurrentUser, ({ id }) =>
				ProjectQueries.createProject({ ...payload, createdBy: id }),
			).pipe(withDatabase),
	});
};
