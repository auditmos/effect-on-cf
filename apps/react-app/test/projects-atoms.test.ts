import { expect, it } from "bun:test";
import { Effect } from "effect";
import { type AsyncResult, type Atom, AtomRegistry } from "effect/reactivity";
import { createProjectAtom, projectsAtom } from "../src/atoms";
import { failure, openPage, success } from "./support/rpc-page";

it("refreshes the mounted projects query only after a successful create", async () => {
	const registry = AtomRegistry.make();
	const page = openPage("https://atom.test/");
	const payload = { name: "Apollo", description: "To the Moon" };
	const project = { ...payload, id: 1, createdBy: "me", createdAt: "2026-01-02T03:04:05.000Z" };
	let created = false;

	page.answer((call) => {
		if (call.tag === "listProjects") {
			return success(created ? { projects: [project], total: 1 } : { projects: [], total: 0 });
		}
		expect(call).toEqual({ tag: "createProject", payload });
		if (created) return failure({ _tag: "ProjectCreationError", name: payload.name });
		created = true;
		return success(project);
	});

	const settled = <A, E>(atom: Atom.Atom<AsyncResult.AsyncResult<A, E>>) =>
		AtomRegistry.getResult(registry, atom, { suspendOnWaiting: true }).pipe(
			Effect.timeout("2 seconds"),
		);

	try {
		registry.mount(projectsAtom);
		registry.mount(createProjectAtom);
		expect(await Effect.runPromise(settled(projectsAtom))).toEqual({ projects: [], total: 0 });

		registry.set(createProjectAtom, payload);
		expect(await Effect.runPromise(settled(createProjectAtom))).toEqual({
			...project,
			createdAt: new Date(project.createdAt),
		});
		const refreshed = await Effect.runPromise(settled(projectsAtom));
		expect(refreshed).toEqual({
			projects: [{ ...project, createdAt: new Date(project.createdAt) }],
			total: 1,
		});

		registry.set(createProjectAtom, payload);
		expect(await Effect.runPromise(Effect.result(settled(createProjectAtom)))).toMatchObject({
			_tag: "Failure",
			failure: { _tag: "ProjectCreationError", name: payload.name },
		});
		expect(await Effect.runPromise(settled(projectsAtom))).toEqual(refreshed);
		expect(page.calls).toEqual(["listProjects", "createProject", "listProjects", "createProject"]);
	} finally {
		registry.dispose();
		page.close();
	}
});
