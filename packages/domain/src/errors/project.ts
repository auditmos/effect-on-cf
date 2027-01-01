/**
 * Project Errors
 *
 * Error types for project-related operations with automatic status code mapping.
 *
 * @module
 */
import { Schema as S } from "effect";

/**
 * Error returned when a project with this name already exists.
 *
 * HTTP Status: 400 Bad Request
 */
export class ProjectCreationError extends S.TaggedError<ProjectCreationError>()(
	"ProjectCreationError",
	{
		name: S.String,
	},
	{ httpApiStatus: 400 },
) {}

/**
 * Error returned when a project is not found.
 *
 * HTTP Status: 404 Not Found
 */
export class ProjectNotFoundError extends S.TaggedError<ProjectNotFoundError>()(
	"ProjectNotFoundError",
	{
		id: S.Number,
		message: S.String,
	},
	{ httpApiStatus: 404 },
) {}
