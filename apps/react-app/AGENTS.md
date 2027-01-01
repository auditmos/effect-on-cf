# React app

A React SPA and the Worker that serves its RPC and sign-in, on one origin.

- `src/`: routes, and atoms that call the RPC client. Follow the [effect-atom skill](../../.agents/skills/effect-atom/SKILL.md)
- `worker/`: `worker/index.ts` selects the live layers, `worker/runtime.ts` builds the RPC server, `worker/handlers/` holds thin handlers, `worker/gateway.ts` mounts `/api/auth/*` and checks `Origin`, `worker/services/session.ts` checks every procedure's access
- Screens behind the login are in `src/routes/_panel/`. Add each to `SCREENS` in `src/lib/access.ts`
- Local sign-in needs `.dev.vars`: copy `.dev.vars.example`
- A new Worker path also needs an entry in `runWorkerFirst` in `cloudflare.config.ts`, or the SPA answers it
- `public/_headers` holds the Content Security Policy and other security headers of the pages. The dev server does not send them: check with `pnpm run build` and `pnpm run preview`
- A handler that changes access ends with `logChange` in `worker/handlers/accounts.ts`
- TanStack Router generates the route tree during a build, so build before the first type check
