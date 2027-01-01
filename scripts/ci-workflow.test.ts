import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const ROOT = join(import.meta.dirname, "..");
const WORKFLOWS = join(ROOT, ".github", "workflows");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
const workflow = (name: string): string => readFileSync(join(WORKFLOWS, name), "utf8");
const FILES = readdirSync(WORKFLOWS).filter((name) => name.endsWith(".yml"));

interface Step {
	id?: string;
	if?: string;
	name?: string;
	run?: string;
	uses?: string;
	with?: Record<string, unknown>;
}
interface Workflow {
	name: string;
	on: Record<string, unknown>;
	env?: Record<string, string>;
	permissions?: Record<string, string>;
	jobs: Record<
		string,
		{
			name?: string;
			needs?: string;
			permissions?: Record<string, string>;
			uses?: string;
			steps?: Step[];
		}
	>;
}
const load = (name: string): Workflow => parse(workflow(name)) as Workflow;
const runs = (steps: Step[] = []): string[] => steps.flatMap((step) => step.run ?? []);

// The workflow and job names are the same in every template, so a branch rule or
// a bot that names one of them works in each repository.
describe("CI workflow", () => {
	const ci = load("ci.yml");

	it("runs on a pull request, on a dispatch and when release.yml calls it", () => {
		expect(ci.name).toBe("CI");
		expect(Object.keys(ci.on).sort()).toEqual([
			"pull_request",
			"workflow_call",
			"workflow_dispatch",
		]);
	});

	it("runs every check in the job `checks`, in one order", () => {
		expect(ci.jobs.checks?.name).toBe("Checks");
		expect(runs(ci.jobs.checks?.steps)).toEqual([
			'node scripts/tested-tree.ts "Checks"',
			"pnpm install --frozen-lockfile",
			"pnpm peers check",
			"pnpm run lint:ci",
			"pnpm run build",
			"pnpm run types",
			"pnpm run db:check",
			"pnpm run test",
			"pnpm run knip",
		]);
	});

	it("only reads the repository, and needs no secret", () => {
		expect(ci.permissions).toEqual({ contents: "read", actions: "read", "pull-requests": "read" });
		expect(workflow("ci.yml")).not.toContain("secrets.");
	});

	// Anything but a push to main runs every step, whatever the script says.
	it.each(Object.entries(ci.jobs))("%s skips only what the script found tested", (_, job) => {
		const [checkout, tested, ...rest] = job.steps ?? [];
		expect(checkout?.uses).toStartWith("actions/checkout@");
		expect(tested).toMatchObject({
			id: "tested",
			if: "github.event_name == 'push'",
			"continue-on-error": true,
			run: `node scripts/tested-tree.ts "${job.name}"`,
		});
		expect(rest.length).toBeGreaterThan(0);
		for (const step of rest) expect(step.if).toBe("steps.tested.outputs.skip != 'true'");
	});
});

describe("release workflow", () => {
	const release = load("release.yml");

	it("releases a push to main, and only what passed the CI workflow", () => {
		expect(release.on).toEqual({ push: { branches: ["main"] } });
		expect(release.jobs.ci?.uses).toBe("./.github/workflows/ci.yml");
		expect(release.jobs.release?.needs).toBe("ci");
	});

	// GitHub refuses to start a run whose called workflow asks for more than this.
	it("grants the CI workflow what it asks for", () => {
		expect(release.jobs.ci?.permissions).toEqual(load("ci.yml").permissions);
	});
});

describe("deps-update workflow", () => {
	// The bump installs releases nobody has reviewed, and their install scripts run.
	it("gives the job that installs packages no token that can write", () => {
		const [bump = "", openPr = ""] = workflow("deps-update.yml").split(/^ {2}open-pr:$/m);
		expect(bump).toMatch(/^permissions:\n {2}contents: read$/m);
		expect(bump).toContain("persist-credentials: false");
		expect(bump).not.toMatch(/^\s*[\w-]+:\s*write/m);
		expect(bump).not.toContain("secrets.");
		expect(openPr).toMatch(/^ {6}contents: write$/m);
		expect(openPr).not.toMatch(/uses: (pnpm\/|actions\/setup-node)|run: (pnpm|npm|npx|node)\b/);
	});
});

describe("every workflow", () => {
	it.each(FILES)("%s takes Node.js from .node-version", (file) => {
		const body = workflow(file);
		const setups = body.match(/uses:\s*actions\/setup-node@/g) ?? [];
		expect(body.match(/node-version-file: \.node-version/g) ?? []).toHaveLength(setups.length);
		expect(body).not.toMatch(/^\s*node-version:/m);
	});

	// `prepare` installs the hooks in the runner too, where they must not fire.
	it.each(FILES)("%s turns the git hooks off", (file) => {
		expect(load(file).env?.SKIP_SIMPLE_GIT_HOOKS).toBe("1");
	});
});

describe("pinned tools", () => {
	const pkg = JSON.parse(read("package.json")) as {
		packageManager: string;
		engines: { node: string };
		scripts: Record<string, string>;
	};

	it("name exact versions", () => {
		expect(pkg.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+$/);
		expect(read(".node-version").trim()).toMatch(/^\d+\.\d+\.\d+$/);
	});

	it("agree on the oldest Node.js", () => {
		expect(pkg.engines.node).toBe(`>=${read(".node-version").trim()}`);
	});

	it.each(["deps:update", "deps:major:update"])("%s leaves Node.js alone", (script) => {
		expect(pkg.scripts[script]).toContain("--no-node-version");
	});
});
