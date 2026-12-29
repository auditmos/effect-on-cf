# Database

Read the [package guide](README.md) before you change a table or a query.

- A schema change is a generated migration: edit `src/schema/`, run `pnpm run db:generate --name=describe_the_change`, review the SQL, run `pnpm run db:check`, commit both
- Queries live in `src/queries/` as parameterized Effect SQL, decoded with Effect Schema
- Tests in `test/integration/` run against a PostgreSQL container, each on its own database. They need Docker
