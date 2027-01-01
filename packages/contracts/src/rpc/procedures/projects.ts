import {
	CreateProjectSchema,
	DatabaseConnectionError,
	ProjectCreationError,
	ProjectNotFoundError,
} from "@repo/domain";
import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";
import { RequiredAccess } from "../../access";
import { SessionMiddleware } from "../middleware";

/** `createdAt` is a Date in the application and an ISO string on the wire. */
const ProjectRpcSchema = Schema.Struct({
	id: Schema.Number,
	name: Schema.String,
	description: Schema.String,
	createdBy: Schema.NullOr(Schema.String),
	createdAt: Schema.DateFromString,
});

const ProjectsListRpcSchema = Schema.Struct({
	projects: Schema.Array(ProjectRpcSchema),
	total: Schema.Number,
});

const getProject = Rpc.make("getProject", {
	payload: Schema.Struct({ id: Schema.Number }),
	success: ProjectRpcSchema,
	error: Schema.Union([ProjectNotFoundError, DatabaseConnectionError]),
}).annotate(RequiredAccess, "projects:read");

const listProjects = Rpc.make("listProjects", {
	success: ProjectsListRpcSchema,
	error: DatabaseConnectionError,
}).annotate(RequiredAccess, "projects:read");

const createProject = Rpc.make("createProject", {
	payload: CreateProjectSchema,
	success: ProjectRpcSchema,
	error: Schema.Union([ProjectCreationError, DatabaseConnectionError]),
}).annotate(RequiredAccess, "projects:write");

export const ProjectsRpc = RpcGroup.make(getProject, listProjects, createProject)
	// Covers only the procedures already in the group. Keep it last.
	.middleware(SessionMiddleware);
