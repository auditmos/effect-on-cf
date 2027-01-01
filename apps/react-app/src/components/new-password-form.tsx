import { MIN_PASSWORD_LENGTH } from "@repo/domain";
import { Button } from "@repo/ui/button";
import { TextField } from "@repo/ui/text-field";
import { type FormEvent, type ReactNode, useState } from "react";
import { ErrorMessage } from "./page";

interface NewPasswordFormProps {
	submitLabel: string;
	/** Fields above the new password, such as the current one. */
	children?: ReactNode;
	/** Saves the password, and answers with what went wrong, if anything. */
	onSubmit: (password: string) => Promise<string | undefined>;
}

/** A new password, typed twice. */
export function NewPasswordForm({ submitLabel, children, onSubmit }: NewPasswordFormProps) {
	const [password, setPassword] = useState("");
	const [repeated, setRepeated] = useState("");
	const [differ, setDiffer] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string>();

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setDiffer(password !== repeated);
		if (busy || password !== repeated) return;
		setBusy(true);
		setError(undefined);
		try {
			const failure = await onSubmit(password);
			setError(failure);
			if (failure === undefined) {
				setPassword("");
				setRepeated("");
			}
		} finally {
			setBusy(false);
		}
	};

	return (
		<form onSubmit={handleSubmit} className="space-y-4">
			{children}
			<TextField
				name="password"
				label="New password"
				type="password"
				autoComplete="new-password"
				description={`At least ${MIN_PASSWORD_LENGTH} characters.`}
				minLength={MIN_PASSWORD_LENGTH}
				value={password}
				onValueChange={setPassword}
				required
			/>
			<TextField
				name="repeated-password"
				label="Repeat the new password"
				type="password"
				autoComplete="new-password"
				{...(differ && password !== repeated ? { error: "The passwords differ." } : {})}
				value={repeated}
				onValueChange={setRepeated}
				required
			/>
			{error && <ErrorMessage>{error}</ErrorMessage>}
			<Button type="submit" busy={busy}>
				{busy ? "Saving..." : submitLabel}
			</Button>
		</form>
	);
}
