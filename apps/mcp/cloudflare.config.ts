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
 */
export default defineConfig(({ mode }) => {
	switch (mode) {
		case undefined:
		case "dev":
			return {
				worker: {
					...shared,
					name: `${projectName}-mcp-dev`,
					env: {
						API_URL: bindings.text<string>("http://127.0.0.1:8787"),
						// Without caller authentication, user tools stay local.
						LOCAL_USER_TOOLS: bindings.text<string>("false"),
					},
				},
			};
		case "staging":
			return {
				worker: {
					...shared,
					name: `${projectName}-mcp-staging`,
					// domains: ["mcp-staging.YOUR_DOMAIN.COM"],
					env: {
						API_URL: bindings.text<string>("https://api-staging.YOUR_DOMAIN.COM"),
						// Without caller authentication, user tools stay local.
						LOCAL_USER_TOOLS: bindings.text<string>("false"),
					},
				},
			};
		case "production":
			return {
				worker: {
					...shared,
					name: `${projectName}-mcp-production`,
					// domains: ["mcp.YOUR_DOMAIN.COM"],
					env: {
						API_URL: bindings.text<string>("https://api.YOUR_DOMAIN.COM"),
						// Without caller authentication, user tools stay local.
						LOCAL_USER_TOOLS: bindings.text<string>("false"),
					},
				},
			};
		default:
			throw new Error(
				`Unknown mode "${mode}". Pass --mode dev, --mode staging or --mode production.`,
			);
	}
});
