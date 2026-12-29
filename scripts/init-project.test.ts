import { afterEach, describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import {
	bindDomain,
	isValidDomain,
	isValidName,
	renameProject,
	WORKER_CONFIGS,
} from "./init-project";

const ROOT = join(import.meta.dirname, "..");
const TEMPLATE = `const projectName = "template";
		// domains: ["api.YOUR_DOMAIN.COM"],
		// domains: other prose
		API_URL: "https://api.YOUR_DOMAIN.COM",
`;

const projects: string[] = [];
afterEach(() => {
	for (const dir of projects.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function copyOfProject(): string {
	const dir = mkdtempSync(join(tmpdir(), "init-project-"));
	projects.push(dir);
	for (const file of ["package.json", ...WORKER_CONFIGS]) {
		cpSync(join(ROOT, file), join(dir, file), { recursive: true });
	}
	return dir;
}

function init(cwd: string, input: string, ...args: string[]) {
	return spawnSync(
		join(ROOT, "node_modules/.bin/tsx"),
		[join(ROOT, "scripts/init-project.ts"), ...args],
		{ cwd, input, encoding: "utf8", timeout: 15_000 },
	);
}

describe("bindDomain", () => {
	it("uncomments the domains line and fills in every placeholder", () => {
		expect(bindDomain(TEMPLATE, "example.com")).toBe(`const projectName = "template";
		domains: ["api.example.com"],
		// domains: other prose
		API_URL: "https://api.example.com",
`);
	});

	it("leaves a domain that is already bound alone", () => {
		const bound = bindDomain(TEMPLATE, "example.com");
		expect(bindDomain(bound, "other.com")).toBe(bound);
	});
});

describe("input", () => {
	it("accepts kebab-case names and bare hostnames only", () => {
		expect(["my-app", "app2"].every(isValidName)).toBe(true);
		expect(["My-App", "my_app", "-app", ""].some(isValidName)).toBe(false);
		expect(["example.com", "a.co.uk"].every(isValidDomain)).toBe(true);
		expect(["https://example.com", "example.com/x", "localhost", ""].some(isValidDomain)).toBe(
			false,
		);
	});

	it("rejects a config without the constant it sets", () => {
		expect(() => renameProject("export default {}", "my-app")).toThrow("projectName");
	});
});

describe("a run", () => {
	it("names the project from piped answers", () => {
		const dir = copyOfProject();
		const result = init(dir, "my-app\nexample.com\n");
		expect(result.stderr).toBe("");
		expect(result.status).toBe(0);
		expect(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).name).toBe("my-app");
		for (const file of WORKER_CONFIGS) {
			const config = readFileSync(join(dir, file), "utf8");
			expect(config).toContain('const projectName = "my-app";');
			expect(config).not.toContain("YOUR_DOMAIN");
		}
	});

	it("changes nothing when an answer is invalid", () => {
		const dir = copyOfProject();
		const before = readFileSync(join(dir, "package.json"), "utf8");
		const result = init(dir, "", "--name", "my-app", "--domain", "https://example.com");
		expect(result.status).toBe(1);
		expect(readFileSync(join(dir, "package.json"), "utf8")).toBe(before);
	});
});

describe("the committed Worker configs", () => {
	type Config = (context: { mode?: string }) => { worker: { name: string } };
	const load = async (file: string): Promise<Config> =>
		(await import(pathToFileURL(join(ROOT, file)).href)).default;

	it.each(WORKER_CONFIGS)("%s names a different Worker per environment", async (file) => {
		const config = await load(file);
		const app = dirname(file).split(/[\\/]/).at(-1);
		for (const mode of ["dev", "staging", "production"]) {
			expect(config({ mode }).worker.name).toEndWith(`-${app}-${mode}`);
		}
		expect(config({}).worker.name).toEndWith("-dev");
		expect(() => config({ mode: "live" })).toThrow('Unknown mode "live"');
	});
});
