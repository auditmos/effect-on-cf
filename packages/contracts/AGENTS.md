# Contracts

The HTTP and RPC contracts between clients and servers, without implementation.

- `src/access.ts`: `CurrentUser`, `RequiredAccess` and the rule `allows`, for RPC and HTTP alike
- `src/api/groups/`: HTTP endpoints, combined into `WorkerApi` in `src/api/api.ts`
- `src/api/middleware/`: the API key check. Annotate every endpoint and keep `.middleware(ApiKeyMiddleware)` after the group's last one
- `src/rpc/procedures/`: RPC procedures and their groups
- `src/rpc/middleware/`: the session check. Annotate every procedure and keep `.middleware(SessionMiddleware)` last on its group
- Every endpoint and procedure lists its success and error schemas; the errors come from `@repo/domain`
- Never import `@repo/db` here
