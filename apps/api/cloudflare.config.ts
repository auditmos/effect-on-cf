import { bindings, defineConfig } from "cf/config";

/** Set by `pnpm run init-project`, which looks for this exact line. */
const projectName = "effect-on-cf";

/** What every environment has in common. */
const shared = {
	compatibilityDate: "2026-12-07",
	compatibilityFlags: ["nodejs_compat"],
	entrypoint: "src/index.ts",
	observability: {
		// Every event while traffic is low. Lower the rate once volume gets expensive.
		logs: { enabled: true, headSamplingRate: 1 },
		traces: { enabled: true, headSamplingRate: 0.01 },
	},
};

/**
 * One complete configuration per environment, chosen with `--mode`. cf's API
 * commands load this file without a mode, so that means `dev` as well.
 *
 * The Hyperdrive configurations have caching turned off, or a revoked API key
 * could keep working for up to a minute.
 */
export default defineConfig(({ mode }) => {
	switch (mode) {
		case undefined:
		case "dev":
			return {
				worker: {
					...shared,
					name: `${projectName}-api-dev`,
					env: {
						ENVIRONMENT: bindings.text<string>("dev"),
						LOG_LEVEL: bindings.text<string>("info"),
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
					name: `${projectName}-api-staging`,
					// domains: ["api-staging.YOUR_DOMAIN.COM"],
					env: {
						ENVIRONMENT: bindings.text<string>("staging"),
						LOG_LEVEL: bindings.text<string>("info"),
						HYPERDRIVE: bindings.hyperdrive({ id: "your-staging-hyperdrive-id" }),
					},
				},
			};
		case "production":
			return {
				worker: {
					...shared,
					name: `${projectName}-api-production`,
					// domains: ["api.YOUR_DOMAIN.COM"],
					env: {
						ENVIRONMENT: bindings.text<string>("production"),
						LOG_LEVEL: bindings.text<string>("info"),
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
