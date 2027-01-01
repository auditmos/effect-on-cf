import { Database } from "@repo/db/database";
import { Effect } from "effect";

/** Every step of a change to an account holds, or none does. */
export const transaction = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
	Effect.flatMap(Database, (sql) => sql.withTransaction(effect)).pipe(
		Effect.catchTag("SqlError", Effect.die),
	);
