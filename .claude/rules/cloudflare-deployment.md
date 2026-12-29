---
paths:
  - "apps/*/cloudflare.config.ts"
  - "apps/*/vite.config.ts"
  - ".github/workflows/**"
  - "scripts/init-project.ts"
---

# Cloudflare deployment rules

- `cloudflare.config.ts` is the only Worker configuration, and `cf` the only CLI that reads it. Never add a Wrangler config: an edit there does nothing
- An environment is a `--mode`: `dev`, `staging` or `production`. Each case in the file is complete; spread `shared` for what they have in common. A command without a mode loads `dev`
- Deploy with the `deploy:staging` and `deploy:production` scripts, never a bare `cf deploy`
- Keep the `projectName` line and the commented `domains` lines as they are: `scripts/init-project.ts` looks for them
- `compatibilityDate` belongs in these files only; `.github/workflows/compat-date.yml` moves it
- Never put a secret in `bindings.text()`: that is committed, and readable in the dashboard. Declare it with `bindings.secret()` and keep its local value in the app's `.dev.vars`
- Each Worker has its own hostname. Prefer `domains`, which create the DNS record and certificate, over a route
- The zone's SSL/TLS mode is Full or Full (strict), never Flexible. For HTTPS use "Always Use HTTPS", not a redirect rule: a rule can loop on a Worker's custom domain
- Apply an environment's migrations before you deploy code that needs them
