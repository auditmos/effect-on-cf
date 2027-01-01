import { bindings, defineConfig } from "cf/config";

/** Set by `pnpm run init-project`, which looks for this exact line. */
const projectName = "effect-on-cf";

/**
 * What every environment has in common. `BETTER_AUTH_SECRET` signs the session
 * cookies: each environment has its own, and `.dev.vars` holds the local one.
 * The Hyperdrive configurations have caching turned off, or a revoked session
 * could keep working for up to a minute.
 */
const shared = {
	compatibilityDate: "2026-12-07",
	compatibilityFlags: ["nodejs_compat"],
	entrypoint: "./worker/index.ts",
	assets: {
		notFoundHandling: "single-page-application" as const,
		// The Worker answers RPC and sign-in requests; everything else is a static asset
		// with SPA fallback. One origin for all lets the client use relative paths and
		// keeps the session cookie on this host. The RPC client posts to the
		// trailing-slash form.
		runWorkerFirst: ["/rpc", "/rpc/", "/api/*"],
	},
	observability: {
		// Every event while traffic is low. Lower the rate once volume gets expensive.
		logs: { enabled: true, headSamplingRate: 1 },
		traces: { enabled: true, headSamplingRate: 0.01 },
	},
};

/**
 * One complete configuration per environment, chosen with `--mode`. cf's API
 * commands load this file without a mode, so that means `dev` as well.
 */
export default defineConfig(({ mode }) => {
	switch (mode) {
		case undefined:
		case "dev":
			return {
				worker: {
					...shared,
					name: `${projectName}-react-app-dev`,
					env: {
						BETTER_AUTH_SECRET: bindings.secret(),
						HYPERDRIVE: bindings.hyperdrive({
							id: "your-dev-hyperdrive-id",
							// The packages/db docker-compose database. Set
							// CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE to override it.
							dev: {
								connectionString: "postgres://postgres:postgres@localhost:5432/effect_worker",
							},
						}),
					},
				},
			};
		case "staging":
			return {
				worker: {
					...shared,
					name: `${projectName}-react-app-staging`,
					// domains: ["staging.YOUR_DOMAIN.COM"],
					env: {
						BETTER_AUTH_SECRET: bindings.secret(),
						HYPERDRIVE: bindings.hyperdrive({ id: "your-staging-hyperdrive-id" }),
					},
				},
			};
		case "production":
			return {
				worker: {
					...shared,
					name: `${projectName}-react-app-production`,
					// domains: ["app.YOUR_DOMAIN.COM"],
					env: {
						BETTER_AUTH_SECRET: bindings.secret(),
						HYPERDRIVE: bindings.hyperdrive({ id: "your-production-hyperdrive-id" }),
					},
				},
			};
		default:
			throw new Error(
				`Unknown mode "${mode}". Pass --mode dev, --mode staging or --mode production.`,
			);
	}
});
