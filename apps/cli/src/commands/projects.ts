import { type Project, ProjectSchema, ProjectsListSchema } from "@repo/contracts/api";
import { CreateProjectSchema, ProjectIdSchema } from "@repo/domain";
import { Effect } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { printResult } from "../output";
import { requestApi } from "../services/api";
import { root } from "./root";

const projectLine = (project: Project) =>
	[
		project.id,
		JSON.stringify(project.name),
		JSON.stringify(project.description),
		project.createdAt.toISOString(),
	].join("\t");

const list = Command.make(
	"list",
	{},
	Effect.fn(function* () {
		const { apiUrl, json } = yield* root;
		const result = yield* requestApi(apiUrl, (api) => api.projects.list());
		yield* printResult(json, ProjectsListSchema, result, ({ projects }) =>
			projects.length === 0
				? "No projects found."
				: ["ID\tNAME\tDESCRIPTION\tCREATED AT", ...projects.map(projectLine)].join("\n"),
		);
	}),
).pipe(Command.withDescription("List projects"));

const get = Command.make(
	"get",
	{
		id: Argument.Int("id").pipe(
			Argument.withDescription("Project ID"),
			Argument.withSchema(ProjectIdSchema),
		),
	},
	Effect.fn(function* ({ id }) {
		const { apiUrl, json } = yield* root;
		const result = yield* requestApi(apiUrl, (api) => api.projects.get({ params: { id } }));
		yield* printResult(json, ProjectSchema, result, projectLine);
	}),
).pipe(Command.withDescription("Look up a project by ID"));

const create = Command.make(
	"create",
	{
		name: Flag.String("name").pipe(
			Flag.withDescription("Project name"),
			Flag.withSchema(CreateProjectSchema.fields.name),
		),
		description: Flag.String("description").pipe(
			Flag.withDescription("What the project is about"),
			Flag.withDefault(""),
		),
	},
	Effect.fn(function* (payload) {
		const { apiUrl, json } = yield* root;
		const result = yield* requestApi(apiUrl, (api) => api.projects.create({ payload }));
		yield* printResult(
			json,
			ProjectSchema,
			result,
			(project) => `Created project ${projectLine(project)}`,
		);
	}),
).pipe(Command.withDescription("Create a project"));

export const projects = Command.make("projects").pipe(
	Command.withDescription("Manage projects"),
	Command.withSubcommands([list, get, create]),
);
