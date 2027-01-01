import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Effect, Option } from "effect";
import { Database } from "../../src/database.js";
import { AccessGroupQueries, AccountQueries, ProjectQueries } from "../../src/queries/index.js";
import { migrate, startTestPostgres } from "../support/postgres.js";
import { seedProjects } from "../support/seeds.js";

let postgres: Awaited<ReturnType<typeof startTestPostgres>>;
beforeAll(async () => {
	postgres = await startTestPostgres();
}, 120_000);
afterAll(async () => {
	await postgres?.stop();
});

const apollo = { name: "Apollo", description: "To the Moon", createdBy: null };
const gemini = { name: "Gemini", description: "", createdBy: null };
const owner = {
	id: "owner",
	email: "owner@example.com",
	role: "user",
	accessGroupId: null,
} as const;
const addOwner = AccountQueries.insertAccount(owner);
const createdAt = new Date("2026-01-02T03:04:05.678Z");

describe("project queries", () => {
	it("lists projects in ID order and decodes timestamps as Dates", () =>
		postgres.withDatabase(async (db) => {
			await db.run(seedProjects({ ...apollo, createdAt }, { ...gemini, createdAt }));
			expect(await db.run(ProjectQueries.findAllProjects)).toEqual([
				{ ...apollo, id: 1, createdAt },
				{ ...gemini, id: 2, createdAt },
			]);
		}));

	it("starts each test with an empty projects table", () =>
		postgres.withDatabase(async (db) => {
			expect(await db.run(ProjectQueries.findAllProjects)).toEqual([]);
		}));

	it("looks up the requested ID and reports missing or out-of-range IDs", () =>
		postgres.withDatabase(async (db) => {
			await db.run(seedProjects({ ...apollo, createdAt }, { ...gemini, createdAt }));
			expect(await db.run(ProjectQueries.findProjectById(2))).toEqual({
				...gemini,
				id: 2,
				createdAt,
			});

			for (const id of [3, 1.5, 2147483648]) {
				const result = await db.run(Effect.result(ProjectQueries.findProjectById(id)));
				expect(result).toMatchObject({
					_tag: "Failure",
					failure: { _tag: "ProjectNotFoundError", id },
				});
			}
		}));

	it("creates a project with database defaults and parameterizes values", () =>
		postgres.withDatabase(async (db) => {
			await db.run(addOwner);
			const input = {
				name: "Mercury'); DROP TABLE projects; --",
				description: "First",
				createdBy: owner.id,
			};
			const project = await db.run(ProjectQueries.createProject(input));
			expect(project).toEqual({ ...input, id: 1, createdAt: expect.any(Date) });
			expect(await db.run(ProjectQueries.findProjectById(project.id))).toEqual(project);
		}));

	it("reports a duplicate name, and no other failure, as one the caller can fix", () =>
		postgres.withDatabase(async (db) => {
			await db.run(addOwner);
			await db.run(seedProjects({ ...apollo, createdAt }));
			const create = (input: { name?: string; createdBy?: string }) =>
				db.run(
					Effect.result(ProjectQueries.createProject({ ...apollo, createdBy: owner.id, ...input })),
				);
			expect(await create({})).toMatchObject({
				_tag: "Failure",
				failure: { _tag: "ProjectCreationError", name: "Apollo" },
			});
			for (const unexpected of [{ name: "a".repeat(256) }, { name: "New", createdBy: "nobody" }]) {
				await expect(create(unexpected)).rejects.toMatchObject({ _tag: "SqlError" });
			}
			expect(await db.run(ProjectQueries.findAllProjects)).toEqual([
				{ ...apollo, id: 1, createdAt },
			]);
		}));

	it("does not report a failed read as an empty result", () =>
		postgres.withDatabase(async (db) => {
			await db.run(
				Effect.gen(function* () {
					const sql = yield* Database;
					yield* sql`DROP TABLE projects`;
				}),
			);
			await expect(db.run(ProjectQueries.findAllProjects)).rejects.toMatchObject({
				_tag: "SqlError",
			});
			await expect(db.run(ProjectQueries.findProjectById(1))).rejects.toMatchObject({
				_tag: "SqlError",
			});
		}));

	it("isolates concurrent fixtures", async () => {
		const create = (db: Parameters<Parameters<typeof postgres.withDatabase>[0]>[0]) =>
			db.run(
				Effect.andThen(addOwner, ProjectQueries.createProject({ ...apollo, createdBy: owner.id })),
			);
		const [first, second] = await Promise.all([
			postgres.withDatabase(create),
			postgres.withDatabase(create),
		]);
		expect(first.id).toBe(1);
		expect(second.id).toBe(1);
	});
});

describe("access groups", () => {
	const readers = { name: "Readers", permissions: ["projects:read"] as const };
	const member = { id: "u1", email: "member@example.com", role: "user" as const };
	const tagOf = <E extends { readonly _tag: string }, R>(program: Effect.Effect<unknown, E, R>) =>
		Effect.match(program, { onFailure: (error) => error._tag, onSuccess: () => "Success" });

	it("gives an account what its group opens, and nothing without a group", () =>
		postgres.withDatabase(async (db) => {
			await db.run(AccessGroupQueries.createGroup(readers));
			const [group] = await db.run(AccessGroupQueries.listGroups);
			expect(group).toMatchObject({ ...readers, accounts: 0 });
			const id = group?.id ?? 0;

			await db.run(AccountQueries.insertAccount({ ...member, accessGroupId: null }));
			const permissions = () =>
				db.run(
					Effect.map(AccountQueries.findAccess("u1"), (access) =>
						Option.getOrThrow(access).permissions.join(),
					),
				);
			expect(await permissions()).toBe("");
			await db.run(AccountQueries.setAccessGroup("u1", id));
			expect(await permissions()).toBe("projects:read");

			await db.run(AccessGroupQueries.updateGroup(id, { name: "Writers", permissions: [] }));
			expect(await permissions()).toBe("");
		}));

	it("grants nothing for a stored permission or role the code does not know", () =>
		postgres.withDatabase(async (db) => {
			await db.run(AccessGroupQueries.createGroup(readers));
			await db.run(AccountQueries.insertAccount({ ...member, accessGroupId: 1 }));
			await db.run(
				Effect.gen(function* () {
					const sql = yield* Database;
					yield* sql`UPDATE access_groups SET permissions = '{projects:read,gone:write}'`;
					yield* sql`UPDATE users SET role = 'owner'`;
				}),
			);
			expect(Option.getOrThrow(await db.run(AccountQueries.findAccess("u1")))).toMatchObject({
				role: "user",
				permissions: ["projects:read"],
			});
			expect(await db.run(AccessGroupQueries.listGroups)).toMatchObject([
				{ permissions: ["projects:read"], accounts: 1 },
			]);
		}));

	it("reports a taken name, a missing group, a group in use and a taken address", () =>
		postgres.withDatabase(async (db) => {
			await db.run(AccessGroupQueries.createGroup(readers));
			await db.run(AccountQueries.insertAccount({ ...member, accessGroupId: 1 }));
			const tags = await Promise.all(
				[
					AccessGroupQueries.createGroup(readers),
					AccessGroupQueries.updateGroup(9, { name: "Other", permissions: [] }),
					AccessGroupQueries.deleteGroup(9),
					AccessGroupQueries.deleteGroup(1),
					AccountQueries.setAccessGroup("u1", 9),
					AccountQueries.insertAccount({ ...member, id: "u2", accessGroupId: null }),
					AccountQueries.insertAccount({ ...member, id: "u3", email: "x@y.co", accessGroupId: 9 }),
				].map((program) => db.run(tagOf<{ readonly _tag: string }, Database>(program))),
			);
			expect(tags).toEqual([
				"AccessGroupExistsError",
				"AccessGroupNotFoundError",
				"AccessGroupNotFoundError",
				"AccessGroupInUseError",
				"AccessGroupNotFoundError",
				"AccountExistsError",
				"AccessGroupNotFoundError",
			]);
		}));
});

describe("migrations", () => {
	it("can be reapplied without changing existing rows", () =>
		postgres.withDatabase(async (db) => {
			await db.run(seedProjects({ ...apollo, createdAt }));
			await migrate(db.connectionString);
			expect(await db.run(ProjectQueries.findAllProjects)).toEqual([
				{ ...apollo, id: 1, createdAt },
			]);
		}));

	it("recognizes the initial migration in the previous Drizzle journal", () =>
		postgres.withDatabase(
			async (db) => {
				const initial = await Bun.file(
					new URL("../../migrations/0000_reflective_ultron.sql", import.meta.url),
				).text();
				const originalHash = "4aec985c9f98c755ad75aeafe0ebea37540ec6c8de6e52f5666d5f18b23021f8";
				expect(new Bun.CryptoHasher("sha256").update(initial).digest("hex")).toBe(originalHash);
				await db.run(
					Effect.gen(function* () {
						const sql = yield* Database;
						yield* sql.unsafe(initial);
						yield* sql`CREATE SCHEMA drizzle`;
						yield* sql`
          CREATE TABLE drizzle.__drizzle_migrations (
            id serial PRIMARY KEY,
            hash text NOT NULL,
            created_at bigint,
            name text,
            applied_at timestamp with time zone DEFAULT now()
          )
        `;
						yield* sql`
          INSERT INTO drizzle.__drizzle_migrations (hash, created_at, name)
          VALUES (${originalHash}, ${1779816782000}, ${"20260526173302_reflective_ultron"})
        `;
						yield* sql`INSERT INTO users (email, name) VALUES ('ada@example.com', 'Ada')`;
					}),
				);

				await migrate(db.connectionString);
				// The example's users are gone; the table now holds accounts.
				expect(await db.run(AccountQueries.listAccounts)).toEqual([]);
			},
			{ migrated: false },
		));
});
