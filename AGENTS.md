# Repository instructions

Guidance for coding agents working in this repository.

## This repository is a template

auditmos/effect-on-cf is a GitHub template that new projects start from. It is not an application. While `origin` points to it:

- **Never deploy it, and never recommend, offer or plan a deployment**, to staging or production, not even as a next step or as an untested item. The deploy scripts and environments are for the projects made from it.
- Keep the placeholder names, domains and resource IDs. Never ask for real ones, or for secrets.
- Never run `init-project` in this checkout, because it renames the template. Test it in a temporary copy.
- Judge a change by what every new project will inherit, and verify it with the local checks and CI.

In a project made from the template, `origin` is another repository: ignore this section, or delete it.

## Start here

Read the [project rules](.agents/skills/effect-on-cf/SKILL.md) before you add a
feature, app, RPC procedure, endpoint, screen, login, migration or test, and before
you ask a person an architecture question. They say where code goes, which interface
to use, how to build login and roles, and what to test.

## Effect v4

`pnpm-workspace.yaml` pins Effect 4.1.5 in its catalog. pnpm is the package
manager. Bun 1.5.0, a dev dependency, runs the tests and the CLI. The Cloudflare
CLI (`cf`) and everything else use the Node.js version in `.node-version`.
Check the installed declarations and source in `node_modules/effect` for the
exact version in use.

## Commands

```bash
# From the root
pnpm run init-project     # Name a new project and bind its domain
DATABASE_URL=postgres://... pnpm run admin:create --email ada@example.com   # First admin
pnpm install              # Install dependencies and git hooks
pnpm run dev              # api and react-app; also dev:api, dev:react-app, dev:mcp
pnpm run build            # Build packages and apps in dependency order
pnpm run types            # Type check every package and scripts/ (after a build)
pnpm run lint             # Biome; lint:fix also formats
pnpm run knip             # Unused files, exports and dependencies
pnpm test                 # All tests, with Docker running
pnpm run test:db          # The PostgreSQL tests alone
pnpm exec bun test apps/api   # One folder's tests

pnpm run deploy:staging:api   # Also deploy:production:*, and :react-app, :mcp

pnpm run db:generate --name=describe_the_change   # Generate a migration
pnpm run db:check                                 # Check migration history
DATABASE_URL=postgres://... pnpm run db:migrate   # Apply migrations

# From an app's folder, after a change to its bindings
pnpm run cf-typegen
```

## Before you say it is done

Run `lint`, `build`, `types`, `db:check`, `test` and `knip`. CI runs the same list in
the job `Checks`, and most of it on a project made with `init-project` in the job
`New project`. Test files run in parallel, so a test may not rely on another file, a
fixed port or a fixed wait.

## Commits and releases

Commits follow Conventional Commits. A push to `main` runs
`.github/workflows/release.yml`: the CI checks, then semantic-release, which cuts a
release for `feat:`, `fix:`, `perf:`, `revert:` and `refactor:` and none for other
types. Its job `Plan` runs `scripts/tested-tree.ts`, which skips the checks when the CI
of the pull request just merged passed on the same Git tree. Any doubt means they run.
`.github/workflows/ci.yml` never skips a check by event: it names the tree it tested in
its step `Tested tree <sha>`. The script, its test and `release.yml` are the same in all
five templates (here the test imports `bun:test`): change one, change the others.
The hooks run `lint:ci` before a commit, and `types` and `knip` before a push.

## Documentation

Agents read these files as instructions, so every path they name has to exist:
`scripts/doc-truth.test.ts` checks it. Each app and package has its own `AGENTS.md`.
Never add a `CLAUDE.md`: Claude Code then reads that instead. Document what is built,
not what is planned.

## Architecture

This is a Cloudflare Workers monorepo using Effect-TS. Apps import the shared packages by name (`@repo/*`).

### Package Dependency Flow

```
@repo/domain     (types, schemas, errors)
@repo/db         (Drizzle schema, query programs, Database tag)   ── depends on domain
@repo/cloudflare (Effect Worker adapter and typed bindings)      ── standalone
@repo/contracts  (HTTP/RPC API definitions)                       ── depends on domain
@repo/auth       (Better Auth, accounts, password links, API keys) ── depends on domain, db
apps/            (composition roots, handlers and live layers)   ── depend on the above
```

### Key Patterns

**Effectful bindings** (`@repo/cloudflare`): `makeCloudflare<Env>(() => env)` exposes `CloudflareEnv` (a `Context.Reference` defaulting to the `cloudflare:workers` `env`) plus cast-free selector accessors. Bindings become yieldable and error-typed:

```typescript
const bucket = yield* r2((e) => e.BUCKET)        // effectful R2 client
const { connectionString } = yield* hyperdrive((e) => e.HYPERDRIVE)
```

**Worker composition**: `apps/api/src/index.ts` and `apps/react-app/worker/index.ts`
select the live layers. `Worker.make` builds the router and handler layers
once per isolate and supplies a fresh request scope. REST handlers and RPC
procedures acquire their own database connection after decoding the input.
Each call in an RPC batch owns its connection.

**Query Programs**: Put parameterized Effect SQL in `packages/db/src/queries/`. Handlers import the programs from `@repo/db/queries` and supply the request's `Database` service. The [DB package guide](packages/db/README.md) covers schema updates and test fixtures.

### Import Conventions

- All shared packages use the `@repo/*` namespace (e.g., `@repo/domain`, `@repo/db`)
- Apps use `@/*` for internal imports (e.g., `@/services`, `@/handlers`)
- Packages use relative imports (`./`, `../`)
- Cross-package imports use `@repo/*`
- Never re-export from `@repo/*` in app barrel files; import directly where needed

### Cloudflare CLI

The Workers use the [Cloudflare CLI](https://developers.cloudflare.com/cf/)
(`cf`), not Wrangler. Each Worker app pins `cf` from the root catalog.

- Worker settings, bindings, vars and assets live in each app's
  `cloudflare.config.ts` (`import { bindings, defineConfig } from "cf/config"`).
  There is no `wrangler.jsonc`, and Wrangler commands do not read
  `cloudflare.config.ts`.
- `cf workers types` writes the global `Env` and runtime types to
  `.cloudflare/types/index.d.ts`. `cf dev`, `cf build` and each app's `types`
  script regenerate it. `.cloudflare/` is ignored by Git.
- `api` and `mcp` build with Wrangler's bundler, which `cf` runs from the app's
  own `node_modules`. `react-app` builds with `@cloudflare/vite-plugin` 2.
- `cf` does not run on Bun. Call it through package scripts or
  `node_modules/.bin/cf`, never with `bun --bun`.
- Use `cf` for account and resource tasks too. Find a command with
  `cf cli search "<task>"`. Resource commands take IDs, not names, and act on
  remote resources unless you pass `--local`.

### Local Development

`cf dev` points Hyperdrive at the `packages/db` docker-compose database through
`dev.connectionString` in `cloudflare.config.ts`. To use another database, set
the override in your shell:
```
CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE="postgres://postgres:postgres@localhost:5432/effect_worker"
```

### Where Code Goes

| Type | Location |
|------|----------|
| Domain types, branded schemas | `@repo/domain/src/schemas/` |
| Domain errors | `@repo/domain/src/errors/` |
| Worker config and bindings | `apps/*/cloudflare.config.ts` |
| Database tables (Drizzle) | `packages/db/src/schema/` |
| Database migrations | `packages/db/migrations/` |
| PostgreSQL integration tests and fixtures | `packages/db/test/` |
| Reusable queries | `@repo/db/src/queries/` |
| Roles and permissions | `packages/domain/src/schemas/access.ts` |
| Account operations, sign-in, API keys | `packages/auth/src/` |
| HTTP endpoint definitions | `@repo/contracts/src/api/groups/` |
| RPC procedure definitions, each with its required access | `@repo/contracts/src/rpc/procedures/` |
| REST handlers and services | `apps/api/src/{handlers,services}/` |
| RPC handlers and services | `apps/react-app/worker/{handlers,services}/` |

## Effect Atom

Follow the [Effect Atom skill](.agents/skills/effect-atom/SKILL.md) when working
on React state, RPC queries or mutations, or cache invalidation in `apps/react-app`.

## UI SDK

Before working with UI SDK, follow the `ui-sdk` skill if it is installed and read
`node_modules/@ui-sdk/react/docs/llms.txt` from `packages/ui`. Then read the
component pages for the parts you need.

When building a new primitive, search `node_modules/@ui-sdk/react/docs/core.md`
by heading and read `rendering.md` in the same directory.

Keep reusable React controls, component CSS, and design tokens in `packages/ui`.
Import controls from the explicit `@repo/ui` entry points. The React app owns
page layouts and imports the SDK stylesheet once in `apps/react-app/src/styles.css`.
