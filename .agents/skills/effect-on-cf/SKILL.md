---
name: effect-on-cf
description: Rules for building projects from the effect-on-cf template. Use before every new feature, app, RPC procedure, endpoint, screen, login, migration or test in this repo, and before you ask a person an architecture question.
---

# Rules for agents working with the effect-on-cf template

An agent that builds a project from the `effect-on-cf` template applies these rules without asking. A question to a person is justified only in the cases listed in section 1.

The `projects` example is the model for every new feature. Login, an admin, users, access groups and API keys are built; section 7 says how to use and extend them.

## 1. Before you ask

1. **Z1. Look for the answer in this order:** this file, the existing `projects` example in the repo, the source and examples in `node_modules/effect` (`src`, `ai-docs`), the Cloudflare documentation. The first answer wins.
2. **Z2. Ask a person only about:** business meaning, the list of roles and their permissions, personal data, costs, deleting data, the public API contract and the domain name.
3. **Z3. A missing domain, visual design or email provider does not block work.** Take the value from configuration, write down the assumption and carry on.
4. **Z4. The choice between RPC and API is reversible.** The logic lives in packages, so moving it means a new handler. Choose according to section 4 and do not escalate.

## 2. What goes where

| What you create | Place | Rule |
| --- | --- | --- |
| Types, validation, domain errors | `packages/domain` | One definition for all apps |
| Tables, migrations, queries | `packages/db` | SQL only here, never in a handler |
| Shape of input, output and errors | `packages/contracts/src/{api,rpc}` | No implementation |
| Accounts, sign-in, password links, API keys | `packages/auth` | No HTTP routes here; the panel's Worker mounts them |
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
3. Contract: input, output, errors, required access.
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
2. **K2. An expected error is a type in the contract; an unexpected one ends in `Effect.orDie`.** Name only what the caller can fix, such as a taken name, and let a lost connection be a defect: see `createProject` in `packages/db/src/queries/projects.ts`.
3. **K3. Every API endpoint has an `OpenApi.Summary` annotation.** The documentation at `/api/docs` is generated from it. `apps/api/test/worker.test.ts` fails for one without it.
4. **K4. An RPC contract decodes data before the session is checked.** A signed-out caller therefore gets the validation message. Put nothing confidential in those messages.

## 6. Database and connections

1. **B1. The router and handlers are created once per isolate, the database connection in every request.** A connection from one request must not be used in another.
2. **B2. In the template every call in an RPC batch opens its own connection.** Do not move it into a module variable.
3. **B3. The panel and the API use a Hyperdrive configuration with caching turned off.** By default `SELECT` results are cached for up to 60 s and a write does not invalidate them, so a list may come back stale after a record is added, and a revoked session or API key may keep working. You cannot see this locally. Cloudflare recommends an uncached connection for login, permissions and reads right after a write. ([documentation](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/))
4. **B4. Time columns are `timestamp with time zone`.** On a database in a zone other than UTC a `timestamp` without a zone comes back shifted.
5. **B5. A schema change is always a generated migration:** `db:generate`, review the SQL, `db:check`, commit. `db:push` is not for shared databases.

## 7. Login, users and access

All of it is built: an admin created from the command line, one-time password links, users, access groups, API keys, and a check on every procedure and endpoint. Extend it; do not build a second one.

| What | Where |
| --- | --- |
| Roles and permissions | `packages/domain/src/schemas/access.ts` |
| Account operations, Better Auth, password links | `packages/auth/src` |
| First admin | `packages/auth/scripts/create-admin.ts`, run with `pnpm run admin:create` |
| `CurrentUser`, `RequiredAccess`, `allows` | `packages/contracts/src/access.ts` |
| `SessionMiddleware` for RPC, `ApiKeyMiddleware` for REST | `packages/contracts/src/rpc/middleware/`, `packages/contracts/src/api/middleware/` |
| API keys: making one, and finding its account | `packages/auth/src/api-keys.ts` |
| API key check | `apps/api/src/services/api-keys.ts` |
| Session check, `/api/auth/*`, `Origin` check | `apps/react-app/worker/{services,gateway.ts}` |
| Menu, and the names of permissions | `apps/react-app/src/lib/access.ts` |

### How accounts work

- `pnpm run admin:create --email a@b.co --url https://app.example.com` writes to the database in `DATABASE_URL` and prints a link. Without `--url` it works only on a local database. For an account that has a password it needs `--reset`: the way back when no admin can sign in.
- An admin adds a user on `/users` and passes the link on. The template sends no email. The link sets the password, once. An invitation lasts 72 hours, a new password 1 hour, and a new link cancels the earlier one.
- A new link for an account with a password ends that password and its sessions at once. Blocking ends the sessions too. Nobody can block, demote or reset their own account, and only an admin who can still sign in may do it to others, so such an admin always remains, also when two act on each other at once.
- An invitation to a wrong address can be deleted. An account that ever had a password or an API key cannot: block it, and its history stays.
- Every change to access writes one JSON log line, `Access changed`, with the action, `actorId` and the ids it touched. It holds no addresses. There is no history table or screen; a project that needs one adds it.
- A session lasts 7 days from signing in. There is no public sign-up and no "forgot password" form: an admin issues the link.
- Password guesses are limited per address, to 3 in 10 seconds. The count is in the isolate's memory, so it slows an attack down and does not stop one from many places. A project that needs more adds a Cloudflare rate limiting rule on `/api/auth/*`.

### How API keys work

- An admin creates a key for a user on `/users`, under **API keys**. It is shown once: the database keeps its SHA-256 and last four characters. A user has at most 5 working keys.
- A key is a random string with nothing in it. It acts as its user, whose role and group are read on every request. A new group or a block holds for the user's keys from the next request; unblocking brings them back.
- A new password link does not end the keys. To stop a program, revoke its key; to stop everything, block the user.
- A program of its own gets a user of its own: add one, give it a group, create its key, and do not pass on the password link.
- The key travels only in `Authorization: Bearer`. The CLI takes it from `API_KEY`. MCP has no key: it passes on the one its caller sent.

### How access works

An admin may do everything. A user may do what the permissions of their one access group allow; without a group, nothing. Admins make the groups on `/groups`.

To add a resource, for example `invoices`:

1. Add `"invoices:read"` and `"invoices:write"` to `PermissionSchema`. No migration is needed. A stored value never changes its name; one you remove grants nothing.
2. Name both in `PERMISSION_LABELS`. The app does not compile until you do.
3. Annotate every procedure, and put `.middleware(SessionMiddleware)` last on the group:

```ts
export const listInvoices = Rpc.make("listInvoices", { success, error })
	.annotate(RequiredAccess, "invoices:read"); // or "signed-in", or "admin"

export const InvoicesRpc = RpcGroup.make(listInvoices, createInvoice)
	.middleware(SessionMiddleware); // always last
```

4. Merge the group into `PanelRpc`, and its handlers into `apps/react-app/worker/runtime.ts`.
5. Add the screen under `apps/react-app/src/routes/_panel/` and a row in `SCREENS`.
6. If programs need it too, annotate its REST endpoints the same way and put `.middleware(ApiKeyMiddleware)` after the last one, as in `packages/contracts/src/api/groups/projects.ts`.

If a project needs another model, such as a role per organisation, change `allows` in `packages/contracts/src/access.ts` and `findAccess` in `packages/db/src/queries/accounts.ts`. The panel, its menu and the API all follow them.

### Rules

1. **P1. The browser knows one address: the panel.** The SPA, `/rpc` and `/api/auth/*` are on the same host, and the code uses relative paths.
2. **P2. The panel's Worker handles `/api/auth/*`.** Login belongs to the web app, for MCP and the CLI too.
3. **P3. The session cookie is for the panel's host only:** `__Host-`, `Secure`, `HttpOnly`, `SameSite=Lax`, without `Domain`. A cookie for the parent domain reaches every subdomain. Do not use it. Local HTTP uses a plain name, because a browser refuses `__Host-` there.
4. **P4. `BETTER_AUTH_SECRET` is a secret of each environment.** The local one is in `apps/react-app/.dev.vars`, copied from the example beside it. Changing it signs everybody out.
5. **P5. Every new Worker path goes into `runWorkerFirst`.** Without the entry, a GET request returns the SPA page with status 200, and a POST returns 405.
6. **P6. The Worker rejects `/rpc` with a foreign or empty `Origin` header.** The RPC server does not check the content type. Without this check a `text/plain` request from another site reaches the database.
7. **P7. One RPC middleware checks the session and the access, not the handler.** It provides `CurrentUser`, or fails with `Unauthorized` or `Forbidden` before the handler's database connection opens.
8. **P8. A procedure or endpoint without `RequiredAccess` is closed to everybody,** admins included.
9. **P9. `.middleware(...)` stands at the end of the group.** A procedure added after it is unprotected, and the compiler says nothing. `apps/react-app/test/access.test.ts` walks `PanelRpc.requests` and fails. Only `PublicRpc` is exempt, by name. `apps/api/test/worker.test.ts` does the same for REST, where only `health` is exempt.
10. **P10. Read identity only from the session cookie, or in the API from the key.** A client can add any header in the body of an RPC call, so `x-user-id` proves nothing.
11. **P11. The permission answers "is it allowed", the query answers "whose data".** The filter by owner or organisation is a condition in SQL and comes from `CurrentUser`, never from the input. `projects.created_by` shows where the owner comes from; the example has no filter, because everyone with `projects:read` sees every project.
12. **P12. A change to an account is a function in `packages/auth/src/accounts.ts`,** in one transaction. One that can take an admin's access away starts with `actOn`. Its handler ends with `logChange`. Better Auth keeps signing in, signing out and the password itself.
13. **P13. An API key never opens account management.** Users, groups and keys have procedures in the panel only. Add no REST endpoint for them, or a leaked admin key could make accounts.
14. **P14. Hiding a button or a route is convenience, not protection.** The server always decides.
15. **P15. The panel's pages have a Content Security Policy,** in `apps/react-app/public/_headers`. A script, font, image or API from another address is blocked until you add it there. The dev server does not send the policy, so check a new screen with `pnpm run build` and `pnpm run --filter react-app preview`.

### Data for browser tests

Not built. [references/browser-test-data.md](references/browser-test-data.md) has a seed script to start from.

16. **P16. The `db:seed` script clears and fills the database the same way every time,** with one user per role. It runs only on `localhost`.
17. **P17. The data is invented, in the `example.com` domain.** The seed uses the same functions as the query tests.
18. **P18. The browser test signs in through the real path:** it opens the link the seed printed and sets a password. No back door in production code.

## 8. React and atoms

1. **R1. Effect Atom by default, not TanStack Query.** A promise loses the error type; an atom keeps it all the way to the screen.
2. **R2. One RPC client, `PanelClient`, at module level.** Every group is merged into `PanelRpc`.
3. **R3. A write and a read of the same list share `reactivityKeys`.** The list then refreshes by itself.
4. **R4. A screen handles three states:** loading, success, and an error recognised by `_tag`. The previous data stays during a refresh.
5. **R5. `Unauthorized` leads to `/login` in one place,** `apps/react-app/src/atoms/rpc.ts`, not in every component. Signing in and out loads the page anew, so no atom keeps another account's data.

## 9. Public API, CLI and MCP

1. **H1. API authentication is `ApiKeyMiddleware` in the contract.** It gives the same `CurrentUser` as a session, before the request is decoded. A generated client does not compile until it supplies a key, with `HttpApiMiddleware.layerClient`.
2. **H2. The HTTP client is created from the contract** (`HttpApiClient.make(WorkerApi)`). Do not write `fetch` by hand.
3. **H3. CLI: a schema on every flag, `--json`, fixed exit codes, a 10 s limit, retries for reads only.**
4. **H4. An MCP tool has a description of when to use it, and a schema for input, output and error.**
5. **H5. An MCP tool acts as its caller.** The Worker passes the caller's API key to the API and keeps none itself, because its own key would give every caller the same access. Anyone can list the tools. An MCP client that cannot send a header needs OAuth, which is not built.

## 10. AI operations

1. **O1. Input and output have a schema, and the operation does not know the model's name.** The model is a layer at the entry point.
2. **O2. Every call has a time limit and retries only transient errors.**
3. **O3. A change of prompt or model requires a comparison on a set of cases.**

## 11. Tests

| Layer | What to check | Model in the repo |
| --- | --- | --- |
| Queries | Result, missing record, duplicate, field too long | `packages/db/test/integration` |
| Worker | A bad shape does not open the database, the connection closes | `apps/react-app/test/worker.test.ts` |
| Access | No session or key, missing permission, right permission, whole batch, every procedure has a rule | `apps/react-app/test/access.test.ts`, `apps/api/test/worker.test.ts` |
| Accounts | Link, password, session, block, reset, API key, on real Postgres | `packages/auth/test` |
| Atoms | A successful write refreshes the list, a failed one keeps the data | `apps/react-app/test/projects-atoms.test.ts` |
| Browser | Login and one path per feature | None; start from `references/browser-test-data.md` |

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
| How do I give a user access to a new resource? | A permission, an annotation on its procedures, a tick in an access group | section 7 |
| How does a program get access? | A user, a group and an API key from `/users` | section 7 |
| How does the first admin get in? | `pnpm run admin:create`, then the link it prints | section 7 |
| Should I wait for a decision about the domain? | No, the code uses relative paths | P1, P3 |
| How do I enforce access on every procedure? | An annotation in the contract, no access by default, a test of the whole group | P7, P8, P9 |
| Where does data for browser tests come from? | `db:seed` and signing in through the real path | P16, P17, P18 |
| RPC or API? | Our own screen: RPC. Anyone outside the repo: API | section 4 |
| Where do I put a long task? | A separate Worker with Durable Objects, the screen polls for progress | section 4 |
| Should I add a new library? | First check Effect's modules and `packages`. Add one when neither covers the need | Z1 |
