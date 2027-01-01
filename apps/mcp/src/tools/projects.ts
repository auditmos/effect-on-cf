import { ProjectSchema } from "@repo/contracts/api";
import { ProjectIdSchema, ProjectNotFoundError } from "@repo/domain";
import { Effect, Layer, Schema } from "effect";
import { McpServer, Tool, Toolkit } from "effect/ai";
import {
	ApiClient,
	ApiRefused,
	ApiUnavailable,
	apiFailure,
	withApiDeadline,
} from "../services/api";

const Projects = Toolkit.make(
	Tool.make("get_project", {
		description: "Look up a project by its numeric ID.",
		parameters: Schema.Struct({ id: ProjectIdSchema }),
		success: ProjectSchema,
		failure: Schema.Union([ProjectNotFoundError, ApiRefused, ApiUnavailable]),
	})
		.annotate(Tool.Readonly, true)
		.annotate(Tool.Strict, true),
);

const handlers = Projects.toLayer(
	Effect.gen(function* () {
		const api = yield* ApiClient;
		return Projects.of({
			get_project: ({ id }) =>
				api.projects.get({ params: { id } }).pipe(
					withApiDeadline,
					Effect.mapError((error) =>
						error instanceof ProjectNotFoundError
							? new ProjectNotFoundError({ id, message: `Project not found: ${id}` })
							: apiFailure(error),
					),
				),
		});
	}),
);

export const ProjectTools = McpServer.toolkit(Projects).pipe(Layer.provide(handlers));
