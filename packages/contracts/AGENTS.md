# Contracts

The HTTP and RPC contracts between clients and servers, without implementation.

- `src/api/groups/`: HTTP endpoints, combined into `WorkerApi` in `src/api/api.ts`
- `src/rpc/procedures/`: RPC procedures and their groups
- Every endpoint and procedure lists its success and error schemas; the errors come from `@repo/domain`
- Never import `@repo/db` here
