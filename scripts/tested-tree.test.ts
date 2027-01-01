import { describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findTestedRun, type Verdict } from "./tested-tree";

const pull = {
	number: 7,
	merged_at: "2026-01-02T03:04:05Z",
	merge_commit_sha: "merged",
	head: { sha: "head" },
};
const run = (id: number, status = "completed") => ({ id, status, html_url: `run/${id}` });
const jobs = (...conclusions: (string | null)[]) => ({
	jobs: [
		...conclusions.map((conclusion) => ({ name: "Checks", conclusion })),
		{ name: "New project", conclusion: "failure" },
	],
});
const runs = (...workflow_runs: ReturnType<typeof run>[]) => ({
	total_count: workflow_runs.length,
	workflow_runs,
});
const commit = (sha: string) => ({ commit: { tree: { sha } } });

/** What GitHub says about a squash merge whose pull request was up to date and green. */
const GREEN = {
	"commits/merged/pulls": [pull],
	"commits/merged": commit("tree"),
	"commits/head": commit("tree"),
	"compare/before...head": { status: "ahead" },
	"commits/head/pulls": [pull],
	"issues/7/events": [{ event: "merged" }],
	"actions/workflows/ci.yml/runs": runs(run(1)),
	"actions/runs/1/jobs": jobs("success"),
};

const verdict = (changes: Record<string, unknown> = {}): Promise<Verdict> => {
	const answers: Record<string, unknown> = { ...GREEN, ...changes };
	return findTestedRun(
		async (path) => {
			const [key = ""] = path.split("?");
			if (!(key in answers)) throw new Error(`GitHub answered 404 for ${path}`);
			return answers[key];
		},
		{ before: "before", after: "merged", job: "Checks" },
	);
};

describe("a push that repeats a tested pull request", () => {
	it("names the run that tested the same files", async () => {
		expect(await verdict()).toEqual({ kind: "tested", run: "run/1" });
	});

	it("ignores a bot's run that nobody approved, which has no jobs", async () => {
		const changes = {
			"actions/workflows/ci.yml/runs": runs(run(2), run(1)),
			"actions/runs/2/jobs": { jobs: [] },
		};
		expect(await verdict(changes)).toEqual({ kind: "tested", run: "run/1" });
	});
});

describe("a push that has to be tested", () => {
	const ci = "actions/workflows/ci.yml/runs";
	const second = (...conclusions: (string | null)[]) => ({
		[ci]: runs(run(1), run(2)),
		"actions/runs/2/jobs": jobs(...conclusions),
	});

	it.each<[string, Record<string, unknown>, string]>([
		["a direct push", { "commits/merged/pulls": [] }, "does not end with the merge"],
		[
			"a commit of a pull request that is still open",
			{ "commits/merged/pulls": [{ ...pull, merged_at: null }] },
			"does not end with the merge",
		],
		[
			"a push that only contains an earlier merge",
			{ "commits/merged/pulls": [{ ...pull, merge_commit_sha: "earlier" }] },
			"does not end with the merge",
		],
		["other files", { "commits/merged": commit("other") }, "files differ"],
		["a tree GitHub does not name", { "commits/merged": commit("") }, "files differ"],
		["a head behind main", { "compare/before...head": { status: "diverged" } }, "behind main"],
		[
			"a head that two pull requests share",
			{ "commits/head/pulls": [pull, { ...pull, number: 8 }] },
			"another pull request",
		],
		[
			"a changed base branch",
			{ "issues/7/events": [{ event: "base_ref_changed" }] },
			"base of pull request",
		],
		[
			"more events than one page holds",
			{ "issues/7/events": Array(100).fill({ event: "labeled" }) },
			"base of pull request",
		],
		[
			"more runs than one page holds",
			{ [ci]: { ...runs(run(1)), total_count: 101 } },
			"too many runs",
		],
		["no run", { [ci]: runs() }, "never ran"],
		["a run still going", { [ci]: runs(run(1), run(2, "in_progress")) }, "has not finished"],
		["a failed job", { "actions/runs/1/jobs": jobs("failure") }, "ended as failure"],
		["a skipped job", { "actions/runs/1/jobs": jobs("skipped") }, "ended as skipped"],
		["a job that passed once and failed once", second("failure"), "ended as failure"],
		["a job that passed once and was cancelled once", second("cancelled"), "ended as cancelled"],
	])("%s", async (_, changes, reason) => {
		expect(await verdict(changes)).toEqual({
			kind: "untested",
			reason: expect.stringContaining(reason),
		});
	});

	it.each(Object.keys(GREEN))("rejects when GitHub does not answer %s", async (path) => {
		const { [path]: _, ...rest } = GREEN as Record<string, unknown>;
		const get = async (asked: string) => {
			const [key = ""] = asked.split("?");
			if (!(key in rest)) throw new Error("no answer");
			return rest[key];
		};
		const push = { before: "before", after: "merged", job: "Checks" };
		await expect(findTestedRun(get, push)).rejects.toThrow("no answer");
	});
});

describe("the script, as ci.yml runs it", () => {
	/** Runs it on plain Node.js against a server that gives `answers`. */
	const script = async (answers: Record<string, unknown>) => {
		const dir = mkdtempSync(join(tmpdir(), "tested-tree-"));
		const output = join(dir, "output");
		const event = join(dir, "event.json");
		writeFileSync(output, "");
		writeFileSync(event, JSON.stringify({ before: "before" }));
		const server = Bun.serve({
			hostname: "127.0.0.1",
			port: 0,
			fetch(request) {
				const key = new URL(request.url).pathname.replace("/repos/me/app/", "");
				const allowed = request.headers.get("authorization") === "Bearer token";
				return allowed && key in answers
					? Response.json(answers[key])
					: new Response(null, { status: 404 });
			},
		});
		try {
			const child = Bun.spawn(["node", join(import.meta.dirname, "tested-tree.ts"), "Checks"], {
				env: {
					PATH: process.env.PATH,
					GITHUB_API_URL: server.url.origin,
					GITHUB_EVENT_PATH: event,
					GITHUB_OUTPUT: output,
					GITHUB_REPOSITORY: "me/app",
					GITHUB_SHA: "merged",
					GITHUB_TOKEN: "token",
				},
				stdout: "pipe",
				stderr: "pipe",
				timeout: 15_000,
			});
			const code = await child.exited;
			return { code, output: readFileSync(output, "utf8") };
		} finally {
			await server.stop(true);
			rmSync(dir, { recursive: true });
		}
	};

	it("skips the steps of a tested push", async () => {
		expect(await script(GREEN)).toEqual({ code: 0, output: "skip=true\n" });
	}, 20_000);

	it("skips nothing for an untested push", async () => {
		expect(await script({ ...GREEN, "commits/merged": commit("other") })).toEqual({
			code: 0,
			output: "",
		});
	}, 20_000);

	it("skips nothing when GitHub gives an error", async () => {
		expect(await script({})).toEqual({ code: 1, output: "" });
	}, 20_000);
});
