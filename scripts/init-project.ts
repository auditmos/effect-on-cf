/**
 * Names a project made from this template and binds its domain. Safe to re-run:
 * it never overwrites a domain someone has already set.
 *
 *   pnpm run init-project                                      asks for both
 *   pnpm run init-project --name my-app --domain example.com   asks nothing
 *   pnpm run init-project --name my-app --domain ""            leaves the domain for later
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

export const WORKER_CONFIGS = ["api", "react-app", "mcp"].map((app) =>
	join("apps", app, "cloudflare.config.ts"),
);

/** What every placeholder host in a cloudflare.config.ts is built from. */
const DOMAIN_PLACEHOLDER = "YOUR_DOMAIN.COM";
const PROJECT_NAME = /^const projectName = ".*";$/m;

export function isValidName(name: string): boolean {
	return /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name);
}

/** A hostname of at least two labels, without a scheme or a path. */
export function isValidDomain(domain: string): boolean {
	return /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(
		domain,
	);
}

/** Sets the constant every Worker name is built from. */
export function renameProject(config: string, name: string): string {
	if (!PROJECT_NAME.test(config)) throw new Error("no projectName constant");
	return config.replace(PROJECT_NAME, `const projectName = "${name}";`);
}

/** Uncomments the `domains` lines and fills in the domain, once. */
export function bindDomain(config: string, domain: string): string {
	return config
		.replace(/^(\s*)\/\/ (domains: \[".*YOUR_DOMAIN\.COM"\],)$/gm, "$1$2")
		.replaceAll(DOMAIN_PLACEHOLDER, domain);
}

async function answers(): Promise<{ name: string; domain: string }> {
	const { values } = parseArgs({
		options: { name: { type: "string" }, domain: { type: "string" } },
	});
	if (values.name !== undefined && values.domain !== undefined) {
		return { name: values.name, domain: values.domain };
	}
	const rl = createInterface({ input: process.stdin });
	// Read as a stream: a piped line that arrives before its question waits its turn.
	const lines = rl[Symbol.asyncIterator]();
	const ask = async (question: string): Promise<string> => {
		process.stdout.write(question);
		const { value, done } = await lines.next();
		return done ? "" : value.trim();
	};
	const name = values.name ?? (await ask("Project name (kebab-case): "));
	const domain = values.domain ?? (await ask("Custom domain (e.g. example.com), blank to skip: "));
	rl.close();
	return { name, domain };
}

async function main(): Promise<void> {
	const { name, domain } = await answers();
	if (!isValidName(name)) throw new Error(`"${name}" is not kebab-case, such as my-app`);
	if (domain !== "" && !isValidDomain(domain)) {
		throw new Error(`"${domain}" is not a bare hostname, such as example.com`);
	}

	// Every file is prepared before any is written: all change, or none.
	const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { name: string };
	const files = [
		{ file: "package.json", content: `${JSON.stringify({ ...pkg, name }, null, "\t")}\n` },
		...WORKER_CONFIGS.map((file) => {
			const renamed = renameProject(readFileSync(file, "utf8"), name);
			return { file, content: domain === "" ? renamed : bindDomain(renamed, domain) };
		}),
	];
	for (const { file, content } of files) writeFileSync(file, content);

	const unbound = files.some(({ content }) => content.includes(DOMAIN_PLACEHOLDER));
	console.log(`\n✓ ${name} is set in ${files.map(({ file }) => file).join(", ")}

Next steps:
${unbound ? "  - Run this again with a domain before you deploy mcp: its API_URL needs one\n" : ""}  - Local database: docker compose -f packages/db/docker-compose.yml up -d --wait
    then DATABASE_URL=postgres://postgres:postgres@localhost:5432/effect_worker pnpm run db:migrate
  - Local sign-in: cp apps/react-app/.dev.vars.example apps/react-app/.dev.vars
  - First admin: DATABASE_URL=<the same> pnpm run admin:create --email you@example.com, then open its link
  - Before a deploy: set the Hyperdrive IDs in the api and react-app cloudflare.config.ts,
    and give each environment its own BETTER_AUTH_SECRET
  - Start developing: pnpm run dev`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main().catch((error: Error) => {
		console.error(`✗ ${error.message}`);
		process.exitCode = 1;
	});
}
