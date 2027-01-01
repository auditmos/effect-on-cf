import { useAtomValue } from "@effect/atom-react";
import { allows } from "@repo/contracts/access";
import { Button } from "@repo/ui/button";
import { TextField } from "@repo/ui/text-field";
import { createFileRoute } from "@tanstack/react-router";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { type FormEvent, useState } from "react";
import { createProjectAtom, meAtom, projectsAtom } from "@/atoms";
import { Loaded } from "@/components/loaded";
import { ErrorMessage } from "@/components/page";
import { useAction } from "@/lib/use-action";

export const Route = createFileRoute("/_panel/")({
	component: ProjectsPage,
});

function ProjectsPage() {
	const me = AsyncResult.value(useAtomValue(meAtom));
	const mayCreate = Option.isSome(me) && allows("projects:write", me.value);
	return (
		<div className="space-y-8">
			<h1 className="text-3xl font-bold">Projects</h1>
			{mayCreate && <CreateProjectForm />}
			<ProjectsList />
		</div>
	);
}

function CreateProjectForm() {
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const create = useAction(
		createProjectAtom,
		{ ProjectCreationError: "A project with this name already exists." },
		"Could not create the project.",
	);

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const payload = { name: name.trim(), description: description.trim() };
		if (!payload.name) return;
		if (Option.isSome(await create.run(payload))) {
			setName("");
			setDescription("");
		}
	};

	return (
		<form
			onSubmit={handleSubmit}
			aria-labelledby="create-project"
			className="space-y-4 rounded-lg border border-border bg-surface p-4"
		>
			<h2 id="create-project" className="text-lg font-semibold">
				New project
			</h2>
			<div className="grid gap-4 sm:grid-cols-2">
				<TextField
					name="name"
					label="Name"
					autoComplete="off"
					maxLength={255}
					value={name}
					onValueChange={setName}
					required
				/>
				<TextField
					name="description"
					label="Description (optional)"
					autoComplete="off"
					value={description}
					onValueChange={setDescription}
				/>
			</div>
			{create.error && <ErrorMessage>{create.error}</ErrorMessage>}
			<Button type="submit" busy={create.busy}>
				{create.busy ? "Creating..." : "Create project"}
			</Button>
		</form>
	);
}

function ProjectsList() {
	return (
		<Loaded atom={projectsAtom} what="projects">
			{({ projects }) =>
				projects.length === 0 ? (
					<p className="text-muted-foreground">No projects yet.</p>
				) : (
					<ul className="divide-y divide-border rounded-lg border border-border bg-surface">
						{projects.map((project) => (
							<li key={project.id} className="flex items-center justify-between gap-4 px-4 py-3">
								<div>
									<p className="font-medium">{project.name}</p>
									<p className="text-sm text-muted-foreground">{project.description}</p>
								</div>
								<p className="text-xs text-muted-foreground">
									{project.createdAt.toLocaleDateString()}
								</p>
							</li>
						))}
					</ul>
				)
			}
		</Loaded>
	);
}
