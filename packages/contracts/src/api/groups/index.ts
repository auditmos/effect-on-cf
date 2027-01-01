/**
 * HTTP API Groups
 *
 * Endpoint group definitions for the HTTP API.
 *
 * @module
 */
export { HealthGroup, type HealthResponse, HealthResponseSchema } from "./health";
export {
	type Project,
	ProjectSchema,
	ProjectsGroup,
	type ProjectsList,
	ProjectsListSchema,
} from "./projects";
