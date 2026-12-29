import { afterAll, describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
// Plugins are scoped by path, so each probe sits at a real relative path under a
// copy of the config, outside the repository.
const PROBES = mkdtempSync(join(tmpdir(), "biome-plugin-probe-"));
cpSync(join(ROOT, "biome.json"), join(PROBES, "biome.json"));
cpSync(join(ROOT, ".biome-plugins"), join(PROBES, ".biome-plugins"), { recursive: true });
afterAll(() => rmSync(PROBES, { recursive: true, force: true }));

function pluginMessages(file: string, source: string): string[] {
	mkdirSync(join(PROBES, dirname(file)), { recursive: true });
	writeFileSync(join(PROBES, file), source);
	const { stdout } = spawnSync(
		join(ROOT, "node_modules/.bin/biome"),
		["lint", "--reporter=json", file],
		{ cwd: PROBES, encoding: "utf8", timeout: 30_000 },
	);
	const { diagnostics } = JSON.parse(stdout) as {
		diagnostics: { category: string; message: string }[];
	};
	return diagnostics.filter((d) => d.category === "plugin").map((d) => d.message);
}

describe("lint plugins", () => {
	it("reject a thrown built-in error in source, and allow it in a test", () => {
		const source = 'throw new Error("no");\n';
		expect(pluginMessages("apps/api/src/probe.ts", source)).toHaveLength(1);
		expect(pluginMessages("apps/react-app/worker/probe.ts", source)).toHaveLength(1);
		expect(pluginMessages("apps/api/test/probe.test.ts", source)).toEqual([]);
	});

	it("reject an Error subclass, and allow a tagged error", () => {
		const file = "packages/domain/src/probe.ts";
		expect(pluginMessages(file, "export class A extends Error {}\n")).toHaveLength(1);
		expect(pluginMessages(file, 'export class A extends S.TaggedError<A>()("A", {}) {}\n')).toEqual(
			[],
		);
	});

	it("reject a .then() chain", () => {
		expect(pluginMessages("packages/db/src/probe.ts", "load().then(use);\n")).toHaveLength(1);
	});
});
