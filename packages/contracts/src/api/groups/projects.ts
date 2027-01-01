/**
 * Projects Endpoint Definition
 *
 * Endpoint schemas only — no handler implementation. The success shape mirrors
 * the database row returned by `@repo/db` queries directly (no domain mapping),
 * so handlers can return query results as-is.
 *
 * @module
 */

import {
	CreateProjectSchema,
	DatabaseConnectionError,
	ProjectCreationError,
	ProjectNotFoundError,
} from "@repo/domain";
import { Schema as S } from "effect";
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";
import { RequiredAccess } from "../../access";
import { ApiKeyMiddleware } from "../middleware";

/**
 * Project response schema — matches the `projects` table row from `@repo/db`.
 * `createdAt` is a `Date` on the server and an ISO string on the wire.
 */
export const ProjectSchema = S.Struct({
	id: S.Number,
	name: S.String,
	description: S.String,
	/** The id of the account that made it. */
	createdBy: S.NullOr(S.String),
	createdAt: S.DateFromString,
});
export type Project = typeof ProjectSchema.Type;

/**
 * Projects list response schema.
 */
export const ProjectsListSchema = S.Struct({
	projects: S.Array(ProjectSchema),
	total: S.Number,
});
export type ProjectsList = typeof ProjectsListSchema.Type;

export const ProjectsGroup = HttpApiGroup.make("projects")
	.add(
		HttpApiEndpoint.get("list", "/", {
			success: ProjectsListSchema,
			error: DatabaseConnectionError,
		})
			.annotate(OpenApi.Summary, "List projects")
			.annotate(RequiredAccess, "projects:read"),
	)
	.add(
		HttpApiEndpoint.get("get", "/:id", {
			params: { id: S.FiniteFromString },
			success: ProjectSchema,
			error: [ProjectNotFoundError, DatabaseConnectionError],
		})
			.annotate(OpenApi.Summary, "Get a project by its ID")
			.annotate(RequiredAccess, "projects:read"),
	)
	.add(
		HttpApiEndpoint.post("create", "/", {
			payload: CreateProjectSchema,
			success: ProjectSchema,
			error: [ProjectCreationError, DatabaseConnectionError],
		})
			.annotate(OpenApi.Summary, "Create a project")
			.annotate(RequiredAccess, "projects:write"),
	)
	// Covers only the endpoints already in the group. Keep it last.
	.middleware(ApiKeyMiddleware)
	.prefix("/projects");
