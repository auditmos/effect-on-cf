# Effect on Cloudflare

*AI agent index: [llms.txt](./llms.txt)*

A full-stack TypeScript monorepo built on [Effect](https://effect.website) v4 and
Cloudflare Workers. One set of schemas and contracts powers a REST API, a React
app with login, users and access groups talking to its Worker over RPC, a CLI, an MCP server, and schema-validated AI
operations. It's meant as a reference setup for new Effect projects, for people
and coding agents alike.

## What's inside

| Effect module | Where | Used for |
| --- | --- | --- |
| `Schema` | `packages/domain` | Branded types, typed errors, and validation shared by every app |
| `HttpApi` (`effect/http-api`) | `packages/contracts/src/api`, `apps/api` | The REST contract, its handlers, the OpenAPI document, and typed clients |
| `Rpc` (`effect/rpc`) | `packages/contracts/src/rpc`, `apps/react-app/worker` | Typed procedures between the React app and its Worker |
| `Atom` (`effect/reactivity`, `@effect/atom-react`) | `apps/react-app/src/atoms` | React queries and mutations with cache invalidation |
| `Command` (`effect/cli`) | `apps/cli` | A CLI that calls the API through the HTTP contract |
| `McpServer` (`effect/ai`) | `apps/mcp` | MCP tools that call the API through the HTTP contract |
| `LanguageModel` (`effect/ai`) | `packages/ai` | Schema-validated AI operations with prompt evals |
| `SqlClient` (`effect/sql`, `@effect/sql-pg`) | `packages/db` | Query programs over PostgreSQL |

## Using this template

1. Click **Use this template** on GitHub (or `gh repo create --template`).
2. `pnpm install`
3. `pnpm run init-project` names the project and its Workers and, if you give it a
   domain, sets the custom domains. You can run it again.
4. Start the database, create the first admin and start the apps: see
   [Local development](#local-development).
5. Say what users can be given access to: see [Login and access](#login-and-access).
6. Before a deploy, set the Hyperdrive IDs and the secret: see [Deployment](#deployment).

## Quick start

Use pnpm 12, pinned in `package.json`, and the Node.js version in
[.node-version](.node-version). `pnpm install` also installs Bun 1.5.0, which
runs the tests and the CLI.
The tests need Docker.

```bash
pnpm install      # Install dependencies
pnpm run build    # Build packages and apps
pnpm run types    # Type check
pnpm test         # Run all tests (Docker running)
```

Then start the app you're working on (see [Local development](#local-development)):

```bash
pnpm run dev:api         # REST API on http://127.0.0.1:8787
pnpm run dev:react-app   # React app + RPC Worker on http://localhost:3001
pnpm run dev:mcp         # MCP Worker on http://127.0.0.1:8788/mcp
pnpm exec bun apps/cli/src/index.ts --help # CLI
```

## Architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│                             Applications                             │
│  ┌────────────┐  ┌──────────────────┐  ┌────────────┐  ┌──────────┐  │
│  │    api     │  │    react-app     │  │    mcp     │  │   cli    │  │
│  │  REST API  │  │ SPA + RPC Worker │  │ MCP Worker │  │ Bun CLI  │  │
│  └────────────┘  └──────────────────┘  └────────────┘  └──────────┘  │
├──────────────────────────────────────────────────────────────────────┤
│                           Shared packages                            │
│ ┌────────┐┌───────────┐┌──────┐┌──────┐┌────────────┐┌──────┐┌──────┐│
│ │ domain ││ contracts ││  db  ││ auth ││ cloudflare ││  ai  ││  ui  ││
│ └────────┘└───────────┘└──────┘└──────┘└────────────┘└──────┘└──────┘│
└──────────────────────────────────────────────────────────────────────┘
```

The api and react-app Workers own the database connections. The mcp Worker
and the CLI never touch the database: they call the REST API through clients
generated from the same `WorkerApi` contract the API implements.

```
@repo/domain      schemas and errors                       (no internal deps)
@repo/contracts   HTTP and RPC definitions                 → domain
@repo/db          Drizzle schema, Database tag, queries    → domain
@repo/auth        Better Auth, accounts, links, API keys   → domain, db
@repo/cloudflare  Effect Worker adapter, typed bindings    (standalone)
@repo/ai          AI operations                            (standalone)
@repo/ui          React controls and design tokens         (standalone)
apps/*            entry points, handlers, live layers      → the above
```

## Applications

### `api`

REST API built with `effect/http-api` and served by `@repo/cloudflare`.

- `GET /api/health`: health check
- `GET /api/projects`: list projects
- `GET /api/projects/:id`: get a project by ID
- `POST /api/projects`: create a project
- `GET /api/openapi.json`: OpenAPI document
- `GET /api/docs`: interactive Scalar API reference

The projects endpoints need an [API key](#login-and-access) in the header
`Authorization: Bearer <key>`. Health and the documentation are public.

`src/index.ts` is the whole entry point: it picks the live database layer and
hands it to `makeWorker` in `src/runtime.ts`.

### `react-app`

A React SPA (Vite, TanStack Router, Tailwind) and an Effect RPC Worker on one
origin. The Worker serves the shared `PanelRpc` group at `/rpc` and sign-in at
`/api/auth/*`. Every other path is a static asset with SPA fallback. React calls the procedures through
the typed client and atoms in `src/atoms/`.

Reusable controls and design tokens come from `@repo/ui`, such as
`@repo/ui/button`. The app loads the UI SDK stylesheet and the shared theme
in `src/styles.css`.

### `mcp`

A standalone MCP Worker (Streamable HTTP at `/mcp`) with schema-validated tools
that call the API: `health`, and `get_project` with the caller's API key. See the
[MCP guide](apps/mcp/README.md) for setup, deployment, and tests.

### `cli`

A Bun CLI for API health and projects. Arguments are validated with the
domain schemas, and requests go through the shared HTTP contract.

```bash
export API_URL=http://localhost:8787
export API_KEY=key_...   # an admin creates it in the panel, on Users
pnpm exec bun apps/cli/src/index.ts projects list --json
pnpm exec bun apps/cli/src/index.ts projects create --name Apollo --description "To the Moon"
```

See the [CLI guide](apps/cli/README.md) for commands, exit codes, and tests.

## Packages

All packages use the `@repo/*` namespace.

### `@repo/domain`

Core schemas and errors (Effect Schema). Errors carry their HTTP status, so the
API maps them automatically:

```typescript
export class ProjectNotFoundError extends S.TaggedError<ProjectNotFoundError>()(
  "ProjectNotFoundError",
  { id: S.Number, message: S.String },
  { httpApiStatus: 404 }
) {}
```

### `@repo/contracts`

The contract between clients and servers.

- `@repo/contracts/access`: `CurrentUser`, and the rule of who may do what, for both
- `@repo/contracts/api`: `WorkerApi` with `HealthGroup` and `ProjectsGroup` (served under `/api`), the API key middleware, and `ApiOriginSchema` for client configuration
- `@repo/contracts/rpc`: `PanelRpc`, made of `ProjectsRpc`, `AccountsRpc` and `PublicRpc`, and the session middleware

### `@repo/db`

Drizzle tables and migrations, the `Database` service, the scoped `connect`
factory, and reusable query programs written with the Effect SQL template tag
and decoded with Effect Schema.

```typescript
import { ProjectQueries } from "@repo/db/queries"

// The caller provides the Database service.
const project = yield* ProjectQueries.findProjectById(id)
```

See the [DB package guide](packages/db/README.md) for adding queries, changing
the schema, and testing against Postgres.

### `@repo/auth`

Sign-in with [Better Auth](https://better-auth.com) on the request's own database
connection, the account operations an admin uses, API keys, and the `admin:create`
command.

### `@repo/cloudflare`

The Effect Worker adapter and typed binding wrappers. `Worker.make` owns the
isolate and request scopes. `makeCloudflare` gives cast-free accessors over the
`Env` that `cf workers types` generates from each app's `cloudflare.config.ts`:

```typescript
const { hyperdrive, r2, kv, queue } = makeCloudflare<Env>(() => env)

// In a handler:
const { connectionString } = yield* hyperdrive((e) => e.HYPERDRIVE)
```

### `@repo/ai`

Schema-validated AI operations built on `LanguageModel.generateObject`, with
versioned prompt layers and a prompt eval runner. The example drafts an email
and runs without credentials. See the [AI package guide](packages/ai/README.md).

### `@repo/ui`

React controls, component CSS, and design tokens built on UI SDK.

## Login and access

Every project starts with a login. There is no public sign-up and no email: an
admin adds each user and passes on a link that sets the password.

1. `pnpm run admin:create --email you@example.com` creates the first admin and
   prints a link. `DATABASE_URL` says in which database, and `--url` where the
   panel is; a local database needs no `--url`. Open the link to set the password.
2. On **Access groups** the admin makes a group and ticks what its users may do.
3. On **Users** the admin adds a person by email, gives them a group and copies
   their link. The link works once, for 72 hours.

The admin can later change a role or group, block a user, delete an invitation nobody has
used, or create a link for a new password. Each change is logged with who made it. A user without a group can open nothing. If no admin can sign in, run
`admin:create` with `--reset`.

For a program, the admin opens **API keys** beside a user and creates a key. It is
shown once. The program can do what that user can, and a change to the user's role or
group, or a block, applies to their keys at once. The REST API, the CLI and MCP all
take the same key.

To put your own resource under this, add its permissions in
`packages/domain/src/schemas/access.ts` and annotate its procedures and endpoints. The
[project rules](.agents/skills/effect-on-cf/SKILL.md) have the steps.

## Worker lifecycle

Every Worker is built with `Worker.make`. The router, handler layers, and RPC
server or MCP registrations are built once per isolate and reused across
requests. Each request gets a fresh scope and the Cloudflare execution context.

Database connections are per request. The entry point passes a database layer
to the handlers. After a request is decoded, the handler provides that layer:
it reads the Hyperdrive binding, opens a connection, and releases it when the
request's scope closes. Each call in an RPC batch owns its connection. Health
and OpenAPI never connect.

Because queries only ask for the `Database` service, the same contracts,
handlers, and queries can run anywhere. Only the entry point decides how the
services are provided.

## Local development

Start Postgres and apply the migrations:

```bash
cd packages/db
docker compose up -d --wait
DATABASE_URL=postgres://postgres:postgres@localhost:5432/effect_worker pnpm run db:migrate
```

Set the local cookie secret, create an admin and start the apps, from the root:

```bash
cp apps/react-app/.dev.vars.example apps/react-app/.dev.vars
DATABASE_URL=postgres://postgres:postgres@localhost:5432/effect_worker pnpm run admin:create --email ada@example.com
pnpm run dev   # then open the link the command printed
```

`cf dev` connects the api and react-app Hyperdrive bindings to this database
through `dev.connectionString` in their `cloudflare.config.ts`. To use another
database, export an override whose suffix matches the binding name:

```bash
export CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE="postgres://user:pass@host:5432/db"
```

## Deployment

Each Worker has three environments: `dev`, `staging` and `production`. Before the
first deploy of one:

1. Set its Hyperdrive ID in `cloudflare.config.ts` of api and react-app, and bind a
   domain with `pnpm run init-project`. The mcp Worker calls the API at that domain.
   Turn caching off in both Hyperdrive configurations, or a revoked session or API key
   can keep working for up to a minute.
2. Sign in with `pnpm run --filter api exec cf auth login`, or set
   `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
3. Apply the migrations with that database's `DATABASE_URL`: `pnpm run db:migrate`.
4. Write `BETTER_AUTH_SECRET=` and the output of `openssl rand -base64 32` to
   `.dev.vars.staging` in `apps/react-app`, which Git ignores, and add
   `--secrets-file .dev.vars.staging` to the first react-app deploy. Each environment
   has its own secret.
5. Create its first admin: `pnpm run admin:create` with that `DATABASE_URL` and `--url`.

```bash
pnpm run deploy:staging:api
pnpm run deploy:staging:react-app
pnpm run deploy:staging:mcp       # production: deploy:production:*
```

The template does not deploy from CI.

## Releases and maintenance

Commits follow [Conventional Commits](https://www.conventionalcommits.org/). A push
to `main` runs every check, then semantic-release tags a version and updates the
changelog when a commit calls for one.

Merging a pull request does not repeat its checks. A CI run names the Git tree it tested
in its step `Tested tree <sha>`. For a pull request that is the merge of its branch with
`main`. On a push to `main`, the `Plan` job in `release.yml` runs
`scripts/tested-tree.ts`, and the checks are skipped only when all of this holds:

- The pushed commit is the merge of one pull request from this repository.
- A green CI run of that pull request tested exactly the tree that is now on `main`.
- No CI run on its last commit failed, was cancelled or is still going.
- Those runs can be no other pull request's: its base never changed, and no other pull
  request from its branch has the same commit or changed after this one opened.

Otherwise, and when GitHub's API does not answer, every check runs. A branch behind
`main` is fine, as long as `main` did not move after the pull request's last CI run. If
it did, update the branch before you merge, or the release runs every check again.

A direct push runs every check, and waits about 10 seconds for `Plan` first. Every pull
request runs every check too. The script and `release.yml` are the same in all five
Auditmos templates: change one, change the others.

| Workflow | When | Does |
| --- | --- | --- |
| `deps-update.yml` | Mondays | Opens a pull request with minor and patch updates |
| `compat-date.yml` | Tuesdays | Opens a pull request when `compatibilityDate` is stale |
| `deps-report.yml` | Monthly | Lists the major upgrades available in one issue |

Exact pins, such as Effect and Biome, move by hand.

## Cloudflare CLI

Each Worker app (api, react-app, mcp) declares its name, compatibility
settings, bindings, and assets in a typed `cloudflare.config.ts`, with one complete
configuration per environment. `--mode` chooses it:

```typescript
export default defineConfig(({ mode }) => {
  switch (mode) {
    case "staging":
      return {
        worker: {
          ...shared,
          name: `${projectName}-api-staging`,
          env: { HYPERDRIVE: bindings.hyperdrive({ id: "xxx" }) },
        },
      };
    // dev and production
  }
});
```

The app scripts call `cf`, which each Worker app pins from the root catalog:

| Script | Runs | Does |
| --- | --- | --- |
| `dev` | `cf dev` | Local dev server |
| `build` | `cf build` | Writes Build Output to `.cloudflare/output/v1/` |
| `deploy:staging`, `deploy:production` | `cf deploy --mode <environment>` | Builds, uploads, and deploys |
| `cf-typegen` | `cf workers types` | Writes `Env` and runtime types to `.cloudflare/types/` |

- api and mcp build with Wrangler's bundler, which `cf` runs from the app's own
  `node_modules`. react-app builds with Vite and the Cloudflare Vite plugin 2.
- `.cloudflare/` is generated and ignored by Git. Each app's `types` script
  regenerates the types before running `tsc`.
- `cf` does not run on Bun. The scripts start it with Node.js, so never call it
  through `bun --bun`.
- `cf` keeps its own login and does not reuse Wrangler's. For command
  equivalents, see [cf for Wrangler users](https://developers.cloudflare.com/cf/wrangler/).

## Project structure

```
effect-on-cf/
├── apps/
│   ├── api/                  # REST API Worker
│   │   ├── cloudflare.config.ts  # Worker config and bindings (cf)
│   │   └── src/
│   │       ├── index.ts      # Entry point: selects the live layers
│   │       ├── runtime.ts    # Router and API groups
│   │       ├── handlers/     # Handler implementations
│   │       └── services/     # Request-time service layers
│   ├── react-app/
│   │   ├── src/              # SPA: login, screens, and atoms calling /rpc
│   │   └── worker/           # Effect RPC server at /rpc, sign-in at /api/auth
│   ├── mcp/                  # MCP Worker: tools and generated API client
│   └── cli/                  # Bun CLI: commands and generated API client
├── packages/
│   ├── domain/               # Schemas and errors
│   ├── contracts/            # api/ (HttpApi) and rpc/ (RpcGroup)
│   ├── db/                   # Drizzle schema, migrations, connect, queries
│   ├── auth/                 # Sign-in, accounts, links, API keys, admin:create
│   ├── cloudflare/           # Worker adapter and binding wrappers
│   ├── ai/                   # AI operations, examples, and evals
│   └── ui/                   # React controls and design tokens
├── scripts/                  # init-project, maintenance jobs, repository tests
├── .agents/skills/           # Agent skills: effect-on-cf, effect-atom, ui-sdk
└── .claude/                  # Agent rules, hooks and the effect-v4 skill
```

## Scripts

| Command | Description |
| --- | --- |
| `pnpm run init-project` | Name a new project and bind its domain |
| `pnpm run admin:create` | Create the first admin and print their password link |
| `pnpm run dev` | Start api and react-app |
| `pnpm run build` | Build packages and apps |
| `pnpm run lint` | Lint and check formatting (`lint:fix` to fix) |
| `pnpm run knip` | Find unused files, exports and dependencies |
| `pnpm run types` | Type check every package and app |
| `pnpm test` | Run all tests (Docker running) |
| `pnpm run test:db` | Run the PostgreSQL suite |
| `pnpm run test:coverage` | Generate a coverage report |
| `pnpm run clean` | Remove package `dist` folders |

GitHub Actions runs lint, build, types, the migration check, tests and knip on every
pull request, and before a release unless the merged pull request passed them on the
same files. `pnpm test` runs the test files in parallel, one worker per CPU core, each
file in its own global scope.

## Working with agents

[AGENTS.md](AGENTS.md) covers the commands, the package layout, where new
code goes, and which skill to follow for Effect Atom and UI SDK work. Effect
v4's web docs lag behind the code, so the effect-v4 skill points agents at
real source: the installed `node_modules/effect` is the exact version in use.

## Tech stack

| Category | Technology |
| --- | --- |
| Runtime | Cloudflare Workers (Bun for the CLI) |
| Framework | Effect v4 (`effect@4.1.5`) |
| HTTP | `effect/http`, `effect/http-api` |
| RPC | `effect/rpc` |
| CLI | `effect/cli`, `@effect/platform-bun` |
| MCP and AI | `effect/ai`, `@effect/ai-openai` (evals) |
| UI | React 19, Vite, TanStack Router, Tailwind, UI SDK, `@effect/atom-react` |
| Login | Better Auth |
| Database | PostgreSQL via `@effect/sql-pg` and Hyperdrive; Drizzle ORM `0.45.4` schema, Drizzle Kit `0.31.11` migrations |
| Build and test | pnpm workspaces, TypeScript, Bun test |
| Deployment | Cloudflare CLI (`cf`) |

## License

See [LICENSE](./LICENSE) for details.
