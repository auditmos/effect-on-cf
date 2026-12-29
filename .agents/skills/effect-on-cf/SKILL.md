---
name: effect-on-cf
description: Rules for building projects from the effect-on-cf template. Use before every new feature, app, RPC procedure, endpoint, screen, login, migration or test in this repo, and before you ask a person an architecture question.
---

# Rules for agents working with the effect-on-cf template

An agent that builds a project from the `effect-on-cf` template applies these rules without asking. A question to a person is justified only in the cases listed in section 1.

The `users` example is the model for every new feature. The template has no login, roles, panel layout or seed. Build them according to section 7 and the ready-made code in [references/panel-skeleton.md](references/panel-skeleton.md).

## 1. Before you ask

1. **Z1. Look for the answer in this order:** this file, the existing `users` example in the repo, the source and examples in `node_modules/effect` (`src`, `ai-docs`), the Cloudflare documentation. The first answer wins.
2. **Z2. Ask a person only about:** business meaning, the list of roles and their permissions, personal data, costs, deleting data, the public API contract and the domain name.
3. **Z3. A missing domain, visual design or email provider does not block work.** Take the value from configuration, write down the assumption and carry on.
4. **Z4. The choice between RPC and API is reversible.** The logic lives in packages, so moving it means a new handler. Choose according to section 4 and do not escalate.

## 2. What goes where

| What you create | Place | Rule |
| --- | --- | --- |
| Types, validation, domain errors | `packages/domain` | One definition for all apps |
| Tables, migrations, queries | `packages/db` | SQL only here, never in a handler |
| Shape of input, output and errors | `packages/contracts/src/{api,rpc}` | No implementation |
| AI operations | `packages/ai/src/operations` | The entry point supplies the model |
| Controls and tokens | `packages/ui` | Page layout belongs to the app |
| Screens and atoms | `apps/react-app/src` | RPC client only, no database |
| Panel procedures | `apps/react-app/worker` | Thin handlers |
| Public API, MCP, CLI | `apps/{api,mcp,cli}` | MCP and CLI call the API, not the database |

1. **M1. Dependencies go one way:** `domain`, then `db` and `contracts`, then `apps`. A contract never imports `db`.
2. **M2. A handler contains no SQL and no business rules.** It calls a query or a service from a package and returns the shape from the contract.
3. **M3. Only the entry point** (`index.ts`) **decides where the database, model and session come from.** Everything else asks for a service.

## 3. Order of work on a feature

The order is fixed. Do not start with the screen.

1. Schema and errors in `domain`, table and migration in `db`.
2. Query in `db/src/queries` and a test against real Postgres.
3. Contract: input, output, errors, allowed roles.
4. Handler, and the group wired up in `runtime.ts`.
5. Atom and screen, or a command, or an MCP tool.
6. Test at the Worker boundary, then `build`, `types`, `test`.

## 4. Which interface to choose

| Who calls | Use | Why |
| --- | --- | --- |
| Our own screen | RPC in the panel's Worker | Both sides are ours, so the shape can change |
| Someone outside the repo, CLI, mobile app | HttpApi | It is an agreement that must not be broken |
| The user's AI assistant | MCP | The standard for remote agents |
| An agent in a terminal | CLI with `--json` | The agent already works in the terminal |
| Work longer than a request, or on a schedule | A separate Worker with Durable Objects | RPC starts it, the screen polls for progress |
| Video, images, heavy computation | A container called from that Worker | The Worker only supervises |

1. **I1. The panel does not call the public API for data.** It has its own RPC under `/rpc` on the same host, without CORS.
2. **I2. Do not add apps in advance.** The full architecture is sometimes too much. Start with the panel and the database, and add another Worker when the table above requires it.
3. **I3. Version the public API from the first external client.** The template has just `/api`; the target is `/api/v1`.

## 5. Contracts and errors

1. **K1. Input, output and every expected error have a schema.** The handler does not validate again.
2. **K2. An expected error is a type in the contract; an unexpected one ends in `Effect.orDie`.**
3. **K3. Every API endpoint has an `OpenApi.Summary` annotation.** The documentation at `/api/docs` is generated from it. The `users` example does not have it yet; add it to new endpoints.
4. **K4. An RPC contract decodes data before the session is checked.** A signed-out caller therefore gets the validation message. Put nothing confidential in those messages.

## 6. Database and connections

1. **B1. The router and handlers are created once per isolate, the database connection in every request.** A connection from one request must not be used in another.
2. **B2. In the template every call in an RPC batch opens its own connection.** Do not move it into a module variable.
3. **B3. The panel uses a Hyperdrive configuration with caching turned off.** By default `SELECT` results are cached for up to 60 s and a write does not invalidate them, so a list may come back stale after a record is added, and a revoked session may keep working. You cannot see this locally. Cloudflare recommends an uncached connection for login, permissions and reads right after a write. ([documentation](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/))
4. **B4. Time columns are `timestamp with time zone`.** Do not copy the `timestamp` without a zone from the `users` table: on a database in a zone other than UTC the value comes back shifted.
5. **B5. A schema change is always a generated migration:** `db:generate`, review the SQL, `db:check`, commit. `db:push` is not for shared databases.

## 7. Panel skeleton

It is built before the first feature with a screen, as separate infrastructure work, in this order: gateway and session, middleware with roles, `/login`, layout with navigation, seed, browser test. Login belongs to the web app, for MCP and the CLI too.

### Session

1. **P1. The browser knows one address: the panel.** The SPA, `/rpc` and `/api/auth/*` are on the same host.
2. **P2. New project: the panel's Worker handles `/api/auth/*`.** If login already lives in `apps/api`, the panel forwards `/api/*` through a service binding, `bindings.worker({ worker: ... })`, that names the api Worker of the same environment. For the browser the result is the same.
3. **P3. The session cookie is for the panel's host only:** `__Host-`, `Secure`, `HttpOnly`, `SameSite=Lax`, without `Domain`. A cookie for the parent domain reaches every subdomain and requires an earlier decision about the domain. Do not use it.
4. **P4. The domain does not block the skeleton.** The code uses relative paths, and the address is only a configuration value.
5. **P5. Every new Worker path goes into `runWorkerFirst`.** Without the `/api/*` entry, a GET request returns the SPA page with status 200, and a POST returns 405.
6. **P6. The Worker rejects `/rpc` with a foreign or empty `Origin` header.** The RPC server does not check the content type. Without this check a `text/plain` request from another site reaches the database.

### A role on every procedure

7. **P7. One RPC middleware checks the session and role, not the handler.** It provides `CurrentUser` or returns `Unauthorized` or `Forbidden` before the handler's database connection opens.
8. **P8. The allowed roles are an annotation on the procedure in the contract.** No annotation means no access for anyone.

```ts
export const createUser = Rpc.make("createUser", { payload, success, error })
	.annotate(AllowedRoles, ["admin"]);

export const UsersRpc = RpcGroup.make(getUser, listUsers, createUser)
	.middleware(SessionMiddleware); // always last
```

9. **P9. `.middleware(...)` stands at the end of the group.** A procedure added after it is unprotected, and the compiler says nothing. That is why the test walks `UsersRpc.requests` and requires the middleware and at least one role.
10. **P10. Read identity only from the session cookie.** A client can add any header in the body of an RPC call, so `x-user-id` proves nothing.
11. **P11. The role answers "is it allowed", the query answers "whose data".** The filter by owner or organisation is a condition in SQL and comes from `CurrentUser`, never from the input.

### Login screen and layout

12. **P12. The skeleton contains what every feature needs to reach its own screen:** `/login`, sign-out, a parent route with navigation, and the loading, error and no-permission states.
13. **P13. An acceptance criterion belongs to a feature; the code may come earlier.** The skeleton delivers a working happy path for login. The "login" feature signs off the criteria and adds the rest, such as an expired code or an attempt limit.
14. **P14. Hiding a button or a route is convenience, not protection.** The server always decides.

### Data for browser tests

15. **P15. The `db:seed` script clears and fills the database the same way every time:** fixed identifiers, dates and one user per role. It runs only on `localhost`.
16. **P16. The data is invented, in the `example.com` domain.** The seed uses the same functions as the query tests.
17. **P17. The browser test signs in through the real path.** A test layer for sending email captures the one-time code. No back door in production code.

## 8. React and atoms

1. **R1. Effect Atom by default, not TanStack Query.** A promise loses the error type; an atom keeps it all the way to the screen.
2. **R2. One RPC client per group, at module level.**
3. **R3. A write and a read of the same list share `reactivityKeys`.** The list then refreshes by itself.
4. **R4. A screen handles three states:** loading, success, and an error recognised by `_tag`. The previous data stays during a refresh.
5. **R5. `Unauthorized` leads to `/login` in one place,** not in every component.

## 9. Public API, CLI and MCP

1. **H1. API authentication is middleware in the contract,** with an `x-api-key` key and a CLI token, both providing the same `CurrentUser`.
2. **H2. The HTTP client is created from the contract** (`HttpApiClient.make(WorkerApi)`). Do not write `fetch` by hand.
3. **H3. CLI: a schema on every flag, `--json`, fixed exit codes, a 10 s limit, retries for reads only.**
4. **H4. An MCP tool has a description of when to use it, and a schema for input, output and error.**
5. **H5. A remote MCP without login exposes only `health`.** User data comes only after OAuth.

## 10. AI operations

1. **O1. Input and output have a schema, and the operation does not know the model's name.** The model is a layer at the entry point.
2. **O2. Every call has a time limit and retries only transient errors.**
3. **O3. A change of prompt or model requires a comparison on a set of cases.**

## 11. Tests

| Layer | What to check | Model in the repo |
| --- | --- | --- |
| Queries | Result, missing record, duplicate, field too long | `packages/db/test/integration` |
| Worker | A bad shape does not open the database, the connection closes | `apps/react-app/test/worker.test.ts` |
| Access | No session, wrong role, right role, whole batch, every procedure has a role | `references/panel-skeleton.md` |
| Atoms | A successful write refreshes the list, a failed one keeps the data | `apps/react-app/test/users-atoms.test.ts` |
| Browser | Login and one path per feature | None, add it with the skeleton |

1. **T1. Query tests run against real Postgres, each on its own database.** Do not replace it with a fake.
2. **T2. A feature is done when these pass in order:** `pnpm run lint`, `pnpm run build`, `pnpm run types`, `pnpm run db:check`, `pnpm test`, `pnpm run knip`. In a fresh clone `types` before `build` reports an error, because the route tree has not been generated yet.

## 12. Cloudflare and the local environment

1. **C1. Use `cf` and `cloudflare.config.ts`,** not `wrangler.jsonc`. After a change to the bindings run `cf-typegen`.
2. **C2. A panel with a binding to `api` needs two servers and a shared registry.** If `api` registers in a different directory from the one the panel reads, the binding returns 503 "Worker not found". Set the same `CLOUDFLARE_DEV_REGISTRY_PATH` variable for both.
3. **C3. Secrets go neither into `cloudflare.config.ts` nor into the repo.**

## 13. What to trust when sources disagree

1. **S1. The code in `apps` and `packages` and the source installed in `node_modules/effect` win.**
2. **S2. Queries are Effect's SQL template.** Drizzle is only for tables and migrations, so do not write `db.select()`.
3. **S3. Remembered knowledge about Effect may be out of date.** The modules are `effect/http`, `effect/http-api`, `effect/rpc`, `effect/sql`, `effect/reactivity`, `effect/ai` and `effect/cli`, without an `unstable` segment.

## 14. Common questions with ready answers

| Question | Answer | Rules |
| --- | --- | --- |
| How does the panel check a session created by `apps/api`? | One host, `/api/*` through a service binding, the session checked in RPC middleware on the same database | P1, P2, P7 |
| Should I wait for a decision about the domain? | No, the domain is a configuration value | P3, P4 |
| How do I enforce a role on every procedure? | An annotation in the contract, no access by default, a test of the whole group | P7, P8, P9 |
| Login screen in the skeleton or in a separate feature? | The code in the skeleton, the feature signs off the criteria | P12, P13 |
| Where does data for browser tests come from? | `db:seed` and signing in through the real path | P15, P16, P17 |
| RPC or API? | Our own screen: RPC. Anyone outside the repo: API | section 4 |
| Where do I put a long task? | A separate Worker with Durable Objects, the screen polls for progress | section 4 |
| Should I add a new library? | First check Effect's modules and `packages`. Add one when neither covers the need | Z1 |
