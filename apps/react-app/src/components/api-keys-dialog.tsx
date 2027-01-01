import type { Account, ApiKey } from "@repo/contracts/rpc";
import { MAX_ACTIVE_API_KEYS } from "@repo/domain";
import { Button } from "@repo/ui/button";
import { Dialog } from "@repo/ui/dialog";
import { TextField } from "@repo/ui/text-field";
import { Option, Redacted } from "effect";
import { type FormEvent, useState } from "react";
import { apiKeysAtom, createApiKeyAtom, revokeApiKeyAtom } from "@/atoms";
import { useAction } from "@/lib/use-action";
import { CopyField } from "./copy-field";
import { Loaded } from "./loaded";
import { ErrorMessage } from "./page";

interface ApiKeysDialogProps {
	account: Account;
	open: boolean;
	onClose: () => void;
}

/** The keys programs reach the API with as this account. */
export function ApiKeysDialog({ account, open, onClose }: ApiKeysDialogProps) {
	return (
		<Dialog
			open={open}
			onClose={onClose}
			title={`API keys of ${account.email}`}
			description="A program with a key can do what this user can, and no more. Changing their role or group, or blocking them, changes it for their keys at once."
			closeOnOutsidePress={false}
		>
			{open && <ApiKeys account={account} />}
			<Button variant="secondary" onClick={onClose}>
				Done
			</Button>
		</Dialog>
	);
}

function ApiKeys({ account }: { account: Account }) {
	const [created, setCreated] = useState<Redacted.Redacted>();
	return (
		<>
			{created ? (
				<section aria-label="New key" className="space-y-4">
					<p>Copy the key now. It is shown only this once.</p>
					<CopyField name="api-key" label="API key" value={Redacted.value(created)} />
				</section>
			) : account.apiKeys < MAX_ACTIVE_API_KEYS ? (
				<NewKeyForm userId={account.id} onCreated={setCreated} />
			) : (
				<p className="text-sm text-muted-foreground">
					A user can have {MAX_ACTIVE_API_KEYS} working keys. Revoke one to create another.
				</p>
			)}
			<Loaded atom={apiKeysAtom(account.id)} what="API keys">
				{(keys) =>
					keys.length === 0 ? (
						<p className="text-sm text-muted-foreground">No keys yet.</p>
					) : (
						<ul className="divide-y divide-border">
							{keys.map((key) => (
								<KeyRow key={key.id} apiKey={key} />
							))}
						</ul>
					)
				}
			</Loaded>
		</>
	);
}

interface NewKeyFormProps {
	userId: string;
	onCreated: (key: Redacted.Redacted) => void;
}

function NewKeyForm({ userId, onCreated }: NewKeyFormProps) {
	const [name, setName] = useState("");
	const create = useAction(
		createApiKeyAtom,
		{ ApiKeyLimitError: `This user already has ${MAX_ACTIVE_API_KEYS} working keys.` },
		"Could not create the key.",
	);
	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!name.trim()) return;
		const key = await create.run({ userId, name: name.trim() });
		if (Option.isSome(key)) onCreated(key.value);
	};
	return (
		<form onSubmit={handleSubmit} className="space-y-4">
			<TextField
				name="key-name"
				label="Name"
				description="What the key is for, such as the tool that will use it."
				autoComplete="off"
				maxLength={80}
				value={name}
				onValueChange={setName}
				required
			/>
			{create.error && <ErrorMessage>{create.error}</ErrorMessage>}
			<Button type="submit" busy={create.busy}>
				{create.busy ? "Creating..." : "Create key"}
			</Button>
		</form>
	);
}

function stateOf({ lastUsedAt, revokedAt }: ApiKey) {
	if (revokedAt) return `Revoked ${revokedAt.toLocaleDateString()}`;
	return lastUsedAt ? `Last used ${lastUsedAt.toLocaleString()}` : "Never used";
}

function KeyRow({ apiKey }: { apiKey: ApiKey }) {
	const { id, name, last4, createdAt, revokedAt } = apiKey;
	const [confirming, setConfirming] = useState(false);
	const revoke = useAction(
		revokeApiKeyAtom,
		{ ApiKeyNotFoundError: "This key no longer exists. Reload the page." },
		"Could not revoke the key.",
	);
	return (
		<li className="flex flex-wrap items-center gap-4 py-3">
			<div className="flex-1">
				<p className="font-medium">{name}</p>
				<p className="text-sm text-muted-foreground">
					Ends in {last4}. Created {createdAt.toLocaleDateString()}. {stateOf(apiKey)}.
				</p>
				{revoke.error && <ErrorMessage>{revoke.error}</ErrorMessage>}
			</div>
			{!revokedAt &&
				(confirming ? (
					<div className="flex gap-2">
						<Button
							variant="danger"
							aria-label={`Revoke ${name} for good`}
							busy={revoke.busy}
							onClick={() => revoke.run({ id })}
						>
							Revoke for good
						</Button>
						<Button variant="secondary" onClick={() => setConfirming(false)}>
							Keep
						</Button>
					</div>
				) : (
					<Button
						variant="secondary"
						aria-label={`Revoke ${name}`}
						onClick={() => setConfirming(true)}
					>
						Revoke
					</Button>
				))}
		</li>
	);
}
