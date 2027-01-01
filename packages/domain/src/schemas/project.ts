/**
 * Project Schemas
 *
 * The example resource of the template: replace it with your own.
 *
 * @module
 */
import { Schema as S } from "effect";

// Project IDs are stored as signed 32-bit integers.
export const ProjectIdSchema = S.Int.check(
	S.isBetween({ minimum: -2147483648, maximum: 2147483647 }),
);

/**
 * Create project request payload.
 */
export const CreateProjectSchema = S.Struct({
	name: S.String.pipe(
		S.check(
			S.isMinLength(1, { message: "Name is required" }),
			S.isMaxLength(255, { message: "Name is too long" }),
		),
	),
	description: S.String,
});
export type CreateProject = typeof CreateProjectSchema.Type;
