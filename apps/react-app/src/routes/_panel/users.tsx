import { useAtomValue } from "@effect/atom-react";
import type { AccessGroup, Account } from "@repo/contracts/rpc";
import type { Role } from "@repo/domain";
import { Button } from "@repo/ui/button";
import { Dialog } from "@repo/ui/dialog";
import { TextField } from "@repo/ui/text-field";
import { createFileRoute } from "@tanstack/react-router";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { type FormEvent, useState } from "react";
import {
	accessGroupsAtom,
	accountsAtom,
	deleteInvitationAtom,
	inviteUserAtom,
	meAtom,
	renewPasswordLinkAtom,
	setAccessGroupAtom,
	setBlockedAtom,
	setRoleAtom,
} from "@/atoms";
import { GroupField, RoleField } from "@/components/access-fields";
import { ApiKeysDialog } from "@/components/api-keys-dialog";
import { Loaded } from "@/components/loaded";
import { ErrorMessage } from "@/components/page";
import { type LinkToPassOn, PasswordLinkDialog } from "@/components/password-link-dialog";
import { useAction } from "@/lib/use-action";

export const Route = createFileRoute("/_panel/users")({
	component: UsersPage,
});

function UsersPage() {
	const [adding, setAdding] = useState(false);
	const [link, setLink] = useState<LinkToPassOn>();
	return (
		<div className="space-y-8">
			<div className="flex flex-wrap items-center justify-between gap-4">
				<h1 className="text-3xl font-bold">Users</h1>
				<Button onClick={() => setAdding(true)}>Add user</Button>
			</div>
			<Loaded atom={accessGroupsAtom} what="access groups">
				{(groups) => (
					<>
						<Loaded atom={accountsAtom} what="users">
							{(accounts) => <UsersTable accounts={accounts} groups={groups} onLink={setLink} />}
						</Loaded>
						<Dialog
							open={adding}
							onClose={() => setAdding(false)}
							title="Add user"
							description="You get a link to send them. They set their own password with it."
							closeOnOutsidePress={false}
						>
							{adding && (
								<AddUserForm
									groups={groups}
									onCancel={() => setAdding(false)}
									onAdded={(issued) => {
										setAdding(false);
										setLink(issued);
									}}
								/>
							)}
						</Dialog>
					</>
				)}
			</Loaded>
			<PasswordLinkDialog link={link} onClose={() => setLink(undefined)} />
		</div>
	);
}

interface UsersTableProps {
	accounts: readonly Account[];
	groups: readonly AccessGroup[];
	onLink: (link: LinkToPassOn) => void;
}

function UsersTable({ accounts, groups, onLink }: UsersTableProps) {
	const me = Option.getOrUndefined(AsyncResult.value(useAtomValue(meAtom)));
	return (
		<div className="relative overflow-x-auto rounded-lg border border-border bg-surface">
			<table className="w-full text-left">
				<thead className="border-b border-border text-sm text-muted-foreground">
					<tr>
						{["Email", "Role", "Access group", "Status", "Actions"].map((heading) => (
							<th key={heading} scope="col" className="px-4 py-3 font-normal">
								{heading}
							</th>
						))}
					</tr>
				</thead>
				<tbody className="divide-y divide-border">
					{accounts.map((account) => (
						<UserRow
							key={account.id}
							account={account}
							groups={groups}
							own={account.id === me?.id}
							onLink={onLink}
						/>
					))}
				</tbody>
			</table>
		</div>
	);
}

function statusOf({ blocked, password }: Account) {
	if (blocked) return "Blocked";
	return { set: "Active", invited: "Invited", reset: "Waiting for a new password" }[password];
}

interface UserRowProps {
	account: Account;
	groups: readonly AccessGroup[];
	/** The account signed in here. The server refuses to let it lock itself out. */
	own: boolean;
	onLink: (link: LinkToPassOn) => void;
}

function UserRow({ account, groups, own, onLink }: UserRowProps) {
	const { id: userId, email, role, blocked, accessGroupId } = account;
	const [confirming, setConfirming] = useState<"link" | "delete">();
	const [showingKeys, setShowingKeys] = useState(false);
	const setRole = useAction(setRoleAtom, {}, "Could not change the role.");
	const setGroup = useAction(setAccessGroupAtom, {}, "Could not change the group.");
	const setBlocked = useAction(setBlockedAtom, {}, "Could not change the account.");
	const renew = useAction(renewPasswordLinkAtom, {}, "Could not create a link.");
	const remove = useAction(
		deleteInvitationAtom,
		{ AccountInUseError: "This account has been used. Block it instead." },
		"Could not delete the invitation.",
	);
	const actions = [setRole, setGroup, setBlocked, renew, remove];
	const busy = actions.some((action) => action.busy);
	const error = actions.find((action) => action.error)?.error;

	const createLink = async () => {
		const issued = await renew.run({ userId });
		setConfirming(undefined);
		if (Option.isSome(issued)) onLink({ ...issued.value, email });
	};

	const deleteInvitation = async () => {
		await remove.run({ userId });
		setConfirming(undefined);
	};

	return (
		<tr>
			<th scope="row" className="px-4 py-3 font-medium">
				{email}
				{own && <span className="font-normal text-muted-foreground"> (you)</span>}
				{error && <ErrorMessage>{error}</ErrorMessage>}
			</th>
			<td className="px-4 py-3">
				<RoleField
					label={`Role of ${email}`}
					hideLabel
					value={role}
					disabled={own || busy}
					onChange={(next) => setRole.run({ userId, role: next })}
				/>
			</td>
			<td className="px-4 py-3">
				{role === "admin" ? (
					<span className="text-muted-foreground">Everything</span>
				) : (
					<GroupField
						label={`Access group of ${email}`}
						hideLabel
						groups={groups}
						value={accessGroupId}
						disabled={busy}
						onChange={(next) => setGroup.run({ userId, accessGroupId: next })}
					/>
				)}
			</td>
			<td className="px-4 py-3">{statusOf(account)}</td>
			<td className="px-4 py-3">
				<div className="flex min-w-60 flex-wrap gap-2">
					<Button
						variant="secondary"
						aria-label={`API keys of ${email}: ${account.apiKeys}`}
						onClick={() => setShowingKeys(true)}
					>
						API keys ({account.apiKeys})
					</Button>
					{!own && (
						<>
							<Button
								variant="secondary"
								aria-label={`New link for ${email}`}
								busy={renew.busy}
								disabled={busy}
								onClick={() => (account.password === "set" ? setConfirming("link") : createLink())}
							>
								New link
							</Button>
							<Button
								variant="secondary"
								aria-label={`${blocked ? "Unblock" : "Block"} ${email}`}
								busy={setBlocked.busy}
								disabled={busy}
								onClick={() => setBlocked.run({ userId, blocked: !blocked })}
							>
								{blocked ? "Unblock" : "Block"}
							</Button>
							{account.password === "invited" && account.apiKeys === 0 && (
								<Button
									variant="secondary"
									aria-label={`Delete the invitation of ${email}`}
									disabled={busy}
									onClick={() => setConfirming("delete")}
								>
									Delete
								</Button>
							)}
						</>
					)}
				</div>
				<ApiKeysDialog account={account} open={showingKeys} onClose={() => setShowingKeys(false)} />
				<Dialog
					open={confirming === "link"}
					onClose={() => setConfirming(undefined)}
					title="Create a new password link?"
					description={`The current password of ${email} stops working now, and they are signed out everywhere. Their API keys keep working.`}
				>
					<div className="flex gap-4">
						<Button variant="danger" busy={renew.busy} onClick={createLink}>
							Create link
						</Button>
						<Button variant="secondary" onClick={() => setConfirming(undefined)}>
							Cancel
						</Button>
					</div>
				</Dialog>
				<Dialog
					open={confirming === "delete"}
					onClose={() => setConfirming(undefined)}
					title="Delete this invitation?"
					description={`${email} leaves the list, and their link stops working. You can add them again later.`}
				>
					<div className="flex gap-4">
						<Button variant="danger" busy={remove.busy} onClick={deleteInvitation}>
							Delete invitation
						</Button>
						<Button variant="secondary" onClick={() => setConfirming(undefined)}>
							Cancel
						</Button>
					</div>
				</Dialog>
			</td>
		</tr>
	);
}

interface AddUserFormProps {
	groups: readonly AccessGroup[];
	onAdded: (link: LinkToPassOn) => void;
	onCancel: () => void;
}

function AddUserForm({ groups, onAdded, onCancel }: AddUserFormProps) {
	const [email, setEmail] = useState("");
	const [role, setRole] = useState<Role>("user");
	const [accessGroupId, setAccessGroupId] = useState<number | null>(null);
	const invite = useAction(
		inviteUserAtom,
		{ AccountExistsError: "This email already has an account." },
		"Could not add the user. Check the email address.",
	);

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const address = email.trim().toLowerCase();
		const issued = await invite.run({
			email: address,
			role,
			accessGroupId: role === "admin" ? null : accessGroupId,
		});
		if (Option.isSome(issued)) onAdded({ ...issued.value, email: address });
	};

	return (
		<form onSubmit={handleSubmit} className="space-y-4">
			<TextField
				name="email"
				label="Email"
				type="email"
				autoComplete="off"
				value={email}
				onValueChange={setEmail}
				required
			/>
			<RoleField label="Role" value={role} onChange={setRole} />
			{role === "user" && (
				<GroupField
					label="Access group"
					groups={groups}
					value={accessGroupId}
					onChange={setAccessGroupId}
				/>
			)}
			{invite.error && <ErrorMessage>{invite.error}</ErrorMessage>}
			<div className="flex gap-4">
				<Button type="submit" busy={invite.busy}>
					{invite.busy ? "Adding..." : "Add user"}
				</Button>
				<Button variant="secondary" onClick={onCancel}>
					Cancel
				</Button>
			</div>
		</form>
	);
}
