# React app

A React SPA and the RPC Worker that serves it, on one origin.

- `src/`: routes, and atoms that call the RPC client. Follow the [effect-atom skill](../../.agents/skills/effect-atom/SKILL.md)
- `worker/`: `worker/index.ts` selects the live layers, `worker/runtime.ts` builds the RPC server, `worker/handlers/` holds thin handlers
- A new Worker path also needs an entry in `runWorkerFirst` in `cloudflare.config.ts`, or the SPA answers it
- TanStack Router generates the route tree during a build, so build before the first type check
