import type { AccessGroup } from "@repo/contracts/rpc";
import { PERMISSIONS, type Permission } from "@repo/domain";
import { Button } from "@repo/ui/button";
import { CheckboxField } from "@repo/ui/checkbox-field";
import { Dialog } from "@repo/ui/dialog";
import { TextField } from "@repo/ui/text-field";
import { createFileRoute } from "@tanstack/react-router";
import { Option } from "effect";
import { type FormEvent, useState } from "react";
import {
	accessGroupsAtom,
	createAccessGroupAtom,
	deleteAccessGroupAtom,
	updateAccessGroupAtom,
} from "@/atoms";
import { Loaded } from "@/components/loaded";
import { ErrorMessage } from "@/components/page";
import { PERMISSION_LABELS } from "@/lib/access";
import { useAction } from "@/lib/use-action";

export const Route = createFileRoute("/_panel/groups")({
	component: GroupsPage,
});

function GroupsPage() {
	const [editing, setEditing] = useState<AccessGroup | "new">();
	const [deleting, setDeleting] = useState<AccessGroup>();
	const close = () => setEditing(undefined);
	return (
		<div className="space-y-8">
			<div className="flex flex-wrap items-center justify-between gap-4">
				<h1 className="text-3xl font-bold">Access groups</h1>
				<Button onClick={() => setEditing("new")}>Add group</Button>
			</div>
			<p className="text-muted-foreground">
				A group says what its users may open. Administrators can open everything.
			</p>
			<Loaded atom={accessGroupsAtom} what="access groups">
				{(groups) =>
					groups.length === 0 ? (
						<p className="text-muted-foreground">No groups yet.</p>
					) : (
						<ul className="divide-y divide-border rounded-lg border border-border bg-surface">
							{groups.map((group) => (
								<li key={group.id} className="flex flex-wrap items-center gap-4 px-4 py-3">
									<div className="min-w-48 flex-1">
										<p className="font-medium">{group.name}</p>
										<p className="text-sm text-muted-foreground">
											{group.permissions
												.map((permission) => PERMISSION_LABELS[permission])
												.join(", ") || "Opens nothing"}
										</p>
									</div>
									<p className="text-sm text-muted-foreground">
										{group.accounts === 1 ? "1 user" : `${group.accounts} users`}
									</p>
									<Button
										variant="secondary"
										aria-label={`Edit ${group.name}`}
										onClick={() => setEditing(group)}
									>
										Edit
									</Button>
									<Button
										variant="secondary"
										aria-label={`Delete ${group.name}`}
										onClick={() => setDeleting(group)}
									>
										Delete
									</Button>
								</li>
							))}
						</ul>
					)
				}
			</Loaded>
			<Dialog
				open={editing !== undefined}
				onClose={close}
				title={editing === "new" ? "Add group" : "Edit group"}
				closeOnOutsidePress={false}
			>
				{editing && <GroupForm group={editing === "new" ? undefined : editing} onDone={close} />}
			</Dialog>
			<Dialog
				open={deleting !== undefined}
				onClose={() => setDeleting(undefined)}
				title={`Delete ${deleting?.name ?? "group"}?`}
				description="This cannot be undone."
			>
				{deleting && <DeleteGroup group={deleting} onDone={() => setDeleting(undefined)} />}
			</Dialog>
		</div>
	);
}

function GroupForm({ group, onDone }: { group: AccessGroup | undefined; onDone: () => void }) {
	const [name, setName] = useState(group?.name ?? "");
	const [permissions, setPermissions] = useState<readonly Permission[]>(group?.permissions ?? []);
	const messages = { AccessGroupExistsError: "A group with this name already exists." };
	const create = useAction(createAccessGroupAtom, messages, "Could not save the group.");
	const update = useAction(updateAccessGroupAtom, messages, "Could not save the group.");
	const busy = create.busy || update.busy;
	const error = create.error ?? update.error;

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!name.trim()) return;
		const input = { name: name.trim(), permissions };
		const saved = await (group ? update.run({ id: group.id, ...input }) : create.run(input));
		if (Option.isSome(saved)) onDone();
	};

	return (
		<form onSubmit={handleSubmit} className="space-y-4">
			<TextField
				name="name"
				label="Name"
				autoComplete="off"
				maxLength={100}
				value={name}
				onValueChange={setName}
				required
			/>
			<fieldset>
				<legend className="text-sm font-semibold">Its users may</legend>
				{PERMISSIONS.map((permission) => (
					<CheckboxField
						key={permission}
						label={PERMISSION_LABELS[permission]}
						checked={permissions.includes(permission)}
						onCheckedChange={(checked) =>
							setPermissions((current) =>
								checked
									? [...current, permission]
									: current.filter((candidate) => candidate !== permission),
							)
						}
					/>
				))}
			</fieldset>
			{error && <ErrorMessage>{error}</ErrorMessage>}
			<div className="flex gap-4">
				<Button type="submit" busy={busy}>
					{busy ? "Saving..." : "Save"}
				</Button>
				<Button variant="secondary" onClick={onDone}>
					Cancel
				</Button>
			</div>
		</form>
	);
}

function DeleteGroup({ group, onDone }: { group: AccessGroup; onDone: () => void }) {
	const remove = useAction(
		deleteAccessGroupAtom,
		{ AccessGroupInUseError: "The group still has users. Move them to another group first." },
		"Could not delete the group.",
	);
	return (
		<>
			{remove.error && <ErrorMessage>{remove.error}</ErrorMessage>}
			<div className="flex gap-4">
				<Button
					variant="danger"
					busy={remove.busy}
					onClick={async () => {
						if (Option.isSome(await remove.run({ id: group.id }))) onDone();
					}}
				>
					Delete
				</Button>
				<Button variant="secondary" onClick={onDone}>
					Cancel
				</Button>
			</div>
		</>
	);
}
