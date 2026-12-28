# Szkielet panelu: sprawdzony kod

Kod przechodzi build, typy i testy na wersjach przypiętych w `package.json` (Effect 4.1.5). Skopiuj go i dopasuj role. Dopóki nie podłączysz `SessionsLive` do prawdziwego logowania, każde wywołanie RPC kończy się `Unauthorized`, więc wdrażaj całość razem z logowaniem. Wariant poniżej zakłada `/api/auth/*` w `apps/api`. Jeśli logowanie obsługuje Worker panelu, pomiń binding `API` i obsłuż `/api/auth/*` w bramie.

## 1. Błędy dostępu

`packages/domain/src/errors/auth.ts`

Wyeksportuj oba z `packages/domain/src/errors/index.ts`.

```ts
import { Schema as S } from "effect"

/** No valid session. The panel sends the user to the login screen. */
export class Unauthorized extends S.TaggedError<Unauthorized>()(
  "Unauthorized",
  {},
  { httpApiStatus: 401 }
) {}

/** A valid session without the role this procedure needs. */
export class Forbidden extends S.TaggedError<Forbidden>()(
  "Forbidden",
  {},
  { httpApiStatus: 403 }
) {}
```

## 2. Kontrakt middleware

`packages/contracts/src/rpc/middleware/session.ts`

Wyeksportuj z `packages/contracts/src/rpc/index.ts`.

```ts
import { Context, Schema } from "effect"
import { RpcMiddleware } from "effect/rpc"
import { Forbidden, Unauthorized } from "@repo/domain"

export const RoleSchema = Schema.Literals(["member", "admin"])
export type Role = typeof RoleSchema.Type

/** The signed-in user. Only SessionMiddleware provides it. */
export class CurrentUser extends Context.Service<CurrentUser, {
  readonly id: string
  readonly role: Role
}>()("@repo/contracts/CurrentUser") {}

/** Roles allowed to call a procedure. The default is nobody, so a missing annotation fails closed. */
export const AllowedRoles = Context.Reference<ReadonlyArray<Role>>("@repo/contracts/AllowedRoles", {
  defaultValue: () => [],
})

export class SessionMiddleware extends RpcMiddleware.Service<SessionMiddleware, {
  provides: CurrentUser
}>()("@repo/contracts/SessionMiddleware", {
  error: Schema.Union([Unauthorized, Forbidden]),
}) {}
```

## 3. Role przy procedurach

`packages/contracts/src/rpc/procedures/users.ts`

```diff
@@ -6,6 +6,7 @@ import {
   UserCreationError,
   UserNotFoundError,
 } from "@repo/domain"
+import { AllowedRoles, SessionMiddleware } from "../middleware"
 
 /** `createdAt` is a Date in the application and an ISO string on the wire. */
 export const UserRpcSchema = Schema.Struct({
@@ -24,17 +25,19 @@ export const getUser = Rpc.make("getUser", {
   payload: Schema.Struct({ id: Schema.Number }),
   success: UserRpcSchema,
   error: Schema.Union([UserNotFoundError, DatabaseConnectionError]),
-})
+}).annotate(AllowedRoles, ["member", "admin"])
 
 export const listUsers = Rpc.make("listUsers", {
   success: UsersListRpcSchema,
   error: DatabaseConnectionError,
-})
+}).annotate(AllowedRoles, ["member", "admin"])
 
 export const createUser = Rpc.make("createUser", {
   payload: CreateUserSchema,
   success: UserRpcSchema,
   error: Schema.Union([UserCreationError, DatabaseConnectionError]),
-})
+}).annotate(AllowedRoles, ["admin"])
 
 export const UsersRpc = RpcGroup.make(getUser, listUsers, createUser)
+  // Covers only the procedures already in the group. Keep it last.
+  .middleware(SessionMiddleware)
```

## 4. Implementacja middleware

`apps/react-app/worker/services/session.ts`

```ts
import { Context, Effect, Layer, Option } from "effect"
import { AllowedRoles, CurrentUser, SessionMiddleware } from "@repo/contracts/rpc"
import { Forbidden, Unauthorized } from "@repo/domain"

/** Resolves the session cookie. The live layer wraps the shared Auth service. */
export class Sessions extends Context.Service<Sessions, {
  readonly find: (cookie: string) => Effect.Effect<Option.Option<CurrentUser["Service"]>>
}>()("@repo/react-app/Sessions") {}

export const SessionMiddlewareLive = Layer.effect(
  SessionMiddleware,
  Effect.gen(function* () {
    const sessions = yield* Sessions
    return SessionMiddleware.of((effect, { headers, rpc }) =>
      Effect.gen(function* () {
        const cookie = headers["cookie"]
        const user = cookie === undefined ? Option.none() : yield* sessions.find(cookie)
        if (Option.isNone(user)) return yield* new Unauthorized()
        const allowed = Context.get(rpc.annotations, AllowedRoles)
        if (!allowed.includes(user.value.role)) return yield* new Forbidden()
        return yield* Effect.provideService(effect, CurrentUser, user.value)
      }))
  }),
)
```

## 5. Podpięcie w routerze

`apps/react-app/worker/runtime.ts`

```diff
@@ -6,14 +6,19 @@ import { UsersRpc } from "@repo/contracts/rpc"
 import type { Database } from "@repo/db/database"
 import type { DatabaseConnectionError } from "@repo/domain"
 import { makeUsersHandlers } from "./handlers/users"
+import { SessionMiddlewareLive, type Sessions } from "./services/session"
 
 /** Initialize the router and RPC server once per isolate. */
-export const makeWorker = (database: Layer.Layer<Database, DatabaseConnectionError>) =>
+export const makeWorker = (
+  database: Layer.Layer<Database, DatabaseConnectionError>,
+  sessions: Layer.Layer<Sessions>,
+) =>
   Worker.make(
     HttpRouter.toHttpEffect(
       RpcServer.layerHttp({ group: UsersRpc, path: "/rpc", protocol: "http" }).pipe(
         Layer.provide([
           makeUsersHandlers(database),
+          SessionMiddlewareLive.pipe(Layer.provide(sessions)),
           RpcSerialization.layerJson,
           HttpServer.layerServices,
         ]),
```

## 6. Brama: jeden host i kontrola Origin

`apps/react-app/worker/gateway.ts`

```ts
interface Handler {
  readonly fetch: (request: Request, env: unknown, ctx: ExecutionContext) => Promise<Response>
}

/** One origin for the browser: /api/* goes to the api Worker, everything else is RPC. */
export const makeGateway = (rpc: Handler, api: () => { fetch: (request: Request) => Promise<Response> }) => ({
  fetch(request: Request, env: unknown, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname.startsWith("/api/")) return api().fetch(request)
    // Browsers send Origin on every POST. The RPC server does not check the content type,
    // so without this a form on another site could call procedures with the user's cookie.
    if (request.headers.get("origin") !== url.origin) {
      return Promise.resolve(new Response(null, { status: 403 }))
    }
    return rpc.fetch(request, env, ctx)
  },
})
```

## 7. Punkt wejścia

`apps/react-app/worker/index.ts`

```ts
import { env } from "cloudflare:workers"
import { Effect, Layer, Option } from "effect"
import { makeGateway } from "./gateway"
import { makeWorker } from "./runtime"
import { DatabaseLive } from "./services/database"
import { Sessions } from "./services/session"

// TODO: resolve the cookie with the shared Auth service. Until then nobody is signed in.
const SessionsLive = Layer.succeed(Sessions, {
  find: () => Effect.succeed(Option.none()),
})

export default makeGateway(makeWorker(DatabaseLive, SessionsLive), () => env.API) satisfies ExportedHandler<Env>
```

## 8. Trasy i binding

`apps/react-app/cloudflare.config.ts`

```diff
@@ -13,9 +13,11 @@ export default defineConfig({
       // origin, so the client calls the relative path `/rpc`. Both the bare path
       // and the trailing-slash form (what the RPC client actually posts to) route
       // to the Worker.
-      runWorkerFirst: ["/rpc", "/rpc/"],
+      runWorkerFirst: ["/rpc", "/rpc/", "/api/*"],
     },
     env: {
+      // The api Worker owns /api/auth/*. The browser only ever sees the panel origin.
+      API: bindings.worker({ worker: "api" }),
       // Hyperdrive — Postgres connection pooling for the RPC worker. `cf dev`
       // connects to the packages/db docker-compose database; set
       // CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE (shell or .env)
```

## 9. Test dostępu

`apps/react-app/test/session.test.ts`

Istniejący `worker.test.ts` potrzebuje warstwy `Sessions` z zalogowanym użytkownikiem i nagłówka `cookie`. W `src/routes/index.tsx` obsłuż `Unauthorized` i `Forbidden`, czego wymaga kompilator.

```ts
import { expect, it } from "bun:test"
import { Context, Effect, Layer, Option } from "effect"
import { AllowedRoles, SessionMiddleware, UsersRpc, type Role } from "@repo/contracts/rpc"
import { Database } from "@repo/db/database"
import { makeGateway } from "../worker/gateway"
import { makeWorker } from "../worker/runtime"
import { Sessions } from "../worker/services/session"

const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined }
const rpc = (id: string, tag: string, payload: unknown = null, headers: unknown[] = []) =>
  ({ _tag: "Request", id, tag, payload, headers })

const setup = () => {
  let opened = 0
  const lookups: string[] = []
  const database = Layer.effect(Database, Effect.suspend(() => { opened++; return Effect.die("db reached") }))
  const sessions = Layer.succeed(Sessions, {
    find: (cookie: string) => Effect.sync(() => {
      lookups.push(cookie)
      const role = /session=(member|admin)/.exec(cookie)?.[1] as Role | undefined
      return role ? Option.some({ id: "u1", role }) : Option.none()
    }),
  })
  const worker = makeWorker(database, sessions)
  const call = async (body: unknown, headers: Record<string, string> = {}) => {
    const response = await worker.fetch(new Request("https://panel.test/rpc", {
      method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body),
    }), {}, ctx)
    return { status: response.status, body: await response.json() as any[] }
  }
  return { call, lookups, opened: () => opened }
}
const tagOf = (exit: any) => exit.exit.cause?.[0]?.error?._tag ?? exit.exit.cause?.[0]?._tag

it("rejects a call without a session before the database opens", async () => {
  const t = setup()
  const r = await t.call([rpc("1", "listUsers")])
  expect(tagOf(r.body[0])).toBe("Unauthorized")
  expect(t.opened()).toBe(0)
})

it("rejects the wrong role before the database opens, and lets the right role through", async () => {
  const t = setup()
  const payload = { email: "a@b.co", name: "A" }
  expect(tagOf((await t.call([rpc("1", "createUser", payload)], { cookie: "session=member" })).body[0])).toBe("Forbidden")
  expect(t.opened()).toBe(0)
  await t.call([rpc("1", "createUser", payload)], { cookie: "session=admin" })
  expect(t.opened()).toBe(1)
})

it("checks every call in a batch", async () => {
  const t = setup()
  await t.call([rpc("1", "listUsers"), rpc("2", "listUsers"), rpc("3", "getUser", { id: 1 })], { cookie: "session=x" })
  expect(t.lookups.length).toBe(3)
})

it("every procedure has the middleware and at least one role", () => {
  for (const [tag, procedure] of UsersRpc.requests) {
    expect([tag, procedure.middlewares.has(SessionMiddleware as never)]).toEqual([tag, true])
    expect([tag, Context.get(procedure.annotations as Context.Context<never>, AllowedRoles).length > 0]).toEqual([tag, true])
  }
})

it("sends /api/* to the api Worker and rejects RPC posts from another origin", async () => {
  const reached: string[] = []
  const handler = (name: string) => ({ fetch: async () => { reached.push(name); return new Response(name) } })
  const gateway = makeGateway(handler("rpc"), () => handler("api"))
  const send = (path: string, origin?: string) =>
    gateway.fetch(new Request(`https://panel.test${path}`, {
      method: "POST", body: "[]", headers: { "content-type": "text/plain", ...(origin ? { origin } : {}) },
    }), {}, ctx as never)

  expect((await send("/api/auth/sign-in")).status).toBe(200)
  expect((await send("/rpc", "https://evil.test")).status).toBe(403)
  expect((await send("/rpc")).status).toBe(403)
  expect((await send("/rpc", "https://panel.test")).status).toBe(200)
  expect(reached).toEqual(["api", "rpc"])
})
```

## 10. Seed

`packages/db/scripts/seed.ts`

Dodaj skrypt `"db:seed": "bun scripts/seed.ts"` w `packages/db/package.json`. Gdy powstanie tabela z rolami, seed zapisuje też rolę.

```ts
import { Effect } from "effect"
import { connect } from "../src/connect.js"
import { Database } from "../src/database.js"
import { seedUsers } from "../test/support/seeds.js"

const url = process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/effect_worker"
// The script empties tables, so it only ever runs against this machine.
if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
  throw new Error("db:seed runs only against a local database")
}

const createdAt = new Date("2026-01-02T03:04:05.000Z")

await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
  const sql = yield* connect(url)
  yield* Effect.gen(function* () {
    yield* sql`TRUNCATE users RESTART IDENTITY CASCADE`
    yield* seedUsers(
      { email: "admin@example.com", name: "Anna Admin", createdAt },
      { email: "member@example.com", name: "Marek Member", createdAt },
    )
  }).pipe(sql.withTransaction, Effect.provideService(Database, sql))
})))
console.log("Seeded 2 users")
```
