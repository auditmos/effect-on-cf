# Cloudflare adapter

- `src/worker.ts`: `Worker.make` builds an app once per isolate and gives each request its own scope
- `src/make.ts`: `makeCloudflare` returns typed accessors for the bindings in `Env`
- `src/kv.ts`, `src/queue.ts`, `src/r2.ts`: effectful clients for one binding type each
- `test/worker.test.ts` covers cold starts, overlapping requests and scope release. Extend it before you change `src/worker.ts`
