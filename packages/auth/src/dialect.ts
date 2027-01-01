import { Database } from "@repo/db/database";
import { type Context, Effect } from "effect";
import {
	type CompiledQuery,
	type DatabaseConnection,
	type Dialect,
	PostgresAdapter,
	PostgresIntrospector,
	PostgresQueryCompiler,
	type QueryResult,
} from "kysely";

/** What `@effect/sql-pg` returns for a raw statement. */
interface RawResult<R> {
	readonly rows: R[];
	readonly rowCount: number;
}

const unsupported = () =>
	Effect.runPromise(Effect.die("Better Auth runs without transactions or streams here"));

/**
 * Runs Better Auth's queries on the request's own `Database` client, so a
 * request opens one connection and needs no second PostgreSQL driver.
 */
export const makeDialect = (context: Context.Context<Database>): Dialect => {
	const run = Effect.runPromiseWith(context);
	const connection: DatabaseConnection = {
		executeQuery: async <R>({ sql: statement, parameters }: CompiledQuery) => {
			const result = (await run(
				Effect.flatMap(Database, (sql) => sql.unsafe(statement, parameters).raw),
			)) as RawResult<R>;
			return {
				rows: result.rows,
				numAffectedRows: BigInt(result.rowCount),
			} satisfies QueryResult<R>;
		},
		// biome-ignore lint/correctness/useYield: Kysely's interface asks for a generator
		async *streamQuery() {
			await unsupported();
		},
	};

	return {
		createAdapter: () => new PostgresAdapter(),
		createQueryCompiler: () => new PostgresQueryCompiler(),
		createIntrospector: (db) => new PostgresIntrospector(db),
		createDriver: () => ({
			init: async () => undefined,
			acquireConnection: async () => connection,
			releaseConnection: async () => undefined,
			destroy: async () => undefined,
			beginTransaction: unsupported,
			commitTransaction: unsupported,
			rollbackTransaction: unsupported,
		}),
	};
};
