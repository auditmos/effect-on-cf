/**
 * Says whether a job of .github/workflows/ci.yml already passed on exactly the
 * files a push brought to main, as the checks of the pull request it merges.
 * The job then skips its steps. Anything else, an error included, means: run them.
 *
 *   node scripts/tested-tree.ts "Checks"
 *
 * It runs before anything is installed, on the runner's own Node.js, so it
 * imports `node:` modules only and uses no syntax that Node.js cannot strip.
 */

import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export type Verdict =
	| { readonly kind: "tested"; readonly run: string }
	| { readonly kind: "untested"; readonly reason: string };

/** Reads a path of the repository's REST API, such as `commits/main`. */
export type Get = (path: string) => Promise<unknown>;

interface Pull {
	number: number;
	merged_at: string | null;
	merge_commit_sha: string | null;
	head: { sha: string };
}
interface Commit {
	commit: { tree: { sha: string } };
}
interface Run {
	id: number;
	status: string;
	html_url: string;
}
interface Job {
	name: string;
	conclusion: string | null;
}

const PAGE = 100;
/** After one of these, a run may have tested the head merged into something other than its base. */
const BASE_MOVED = ["base_ref_changed", "automatic_base_change_succeeded", "base_ref_force_pushed"];

const untested = (reason: string): Verdict => ({ kind: "untested", reason });

/** Whether the job passed in every run that had it, and in one at least. */
async function passedInEvery(get: Get, runs: readonly Run[], job: string): Promise<Verdict> {
	let passed: string | undefined;
	for (const run of runs) {
		if (run.status !== "completed") return untested(`${run.html_url} has not finished`);
		const { jobs } = (await get(`actions/runs/${run.id}/jobs?per_page=${PAGE}`)) as { jobs: Job[] };
		// A bot's `pull_request` run that nobody approved has no jobs, and says nothing.
		for (const { conclusion } of jobs.filter(({ name }) => name === job)) {
			if (conclusion !== "success") return untested(`"${job}" ended as ${conclusion} once`);
			passed = run.html_url;
		}
	}
	return passed
		? { kind: "tested", run: passed }
		: untested(`"${job}" never ran on the pull request`);
}

export async function findTestedRun(
	get: Get,
	push: { readonly before: string; readonly after: string; readonly job: string },
): Promise<Verdict> {
	const { before, after, job } = push;
	const pulls = (await get(`commits/${after}/pulls?per_page=${PAGE}`)) as Pull[];
	const pull = pulls.find((each) => each.merged_at && each.merge_commit_sha === after);
	if (!pull) return untested("the push does not end with the merge of a pull request");

	const head = pull.head.sha;
	const [pushed, proposed, comparison, sharing, events, { total_count, workflow_runs }] =
		(await Promise.all([
			get(`commits/${after}`),
			get(`commits/${head}`),
			get(`compare/${before}...${head}?per_page=1`),
			get(`commits/${head}/pulls?per_page=${PAGE}`),
			get(`issues/${pull.number}/events?per_page=${PAGE}`),
			get(`actions/workflows/ci.yml/runs?head_sha=${head}&per_page=${PAGE}`),
		])) as [
			Commit,
			Commit,
			{ status: string },
			Pull[],
			{ event: string }[],
			{ total_count: number; workflow_runs: Run[] },
		];

	const tree = pushed.commit.tree.sha;
	if (!tree || tree !== proposed.commit.tree.sha) {
		return untested(`the files differ from those of pull request #${pull.number}`);
	}
	// A pull request is tested merged into its base. That is the head's own tree
	// only when the head already contains the base.
	if (comparison.status !== "ahead") {
		return untested(`pull request #${pull.number} was behind main`);
	}
	if (sharing.some(({ number }) => number !== pull.number)) {
		return untested(`another pull request has the head of #${pull.number}`);
	}
	if (events.length >= PAGE || events.some(({ event }) => BASE_MOVED.includes(event))) {
		return untested(`the base of pull request #${pull.number} may have changed`);
	}
	if (total_count !== workflow_runs.length) return untested("there are too many runs to read");
	return passedInEvery(get, workflow_runs, job);
}

const fromGitHub: Get = async (path) => {
	const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN } = process.env;
	const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/${path}`, {
		headers: {
			accept: "application/vnd.github+json",
			authorization: `Bearer ${GITHUB_TOKEN}`,
			"x-github-api-version": "2022-11-28",
		},
		signal: AbortSignal.timeout(10_000),
	});
	if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}`);
	return response.json();
};

async function main(): Promise<void> {
	const { GITHUB_EVENT_PATH = "", GITHUB_OUTPUT = "", GITHUB_SHA = "" } = process.env;
	const job = process.argv[2];
	if (!job) throw new Error("Name the job, as ci.yml does");
	const { before } = JSON.parse(readFileSync(GITHUB_EVENT_PATH, "utf8")) as { before: string };
	const verdict = await findTestedRun(fromGitHub, { before, after: GITHUB_SHA, job });
	if (verdict.kind === "tested") {
		appendFileSync(GITHUB_OUTPUT, "skip=true\n");
		console.log(`::notice title=${job} skipped::The same files passed in ${verdict.run}`);
	} else {
		console.log(`Running every step: ${verdict.reason}.`);
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main().catch((error: Error) => {
		console.error(`Running every step: ${error.message}`);
		process.exitCode = 1;
	});
}
