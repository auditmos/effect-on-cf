import { Button } from "@repo/ui/button";
import { TextField } from "@repo/ui/text-field";
import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { ErrorMessage, SignedOutPage } from "@/components/page";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { openPage, safeNext } from "@/lib/navigation";

export const Route = createFileRoute("/login")({
	validateSearch: (search): { next?: string } =>
		typeof search.next === "string" ? { next: search.next } : {},
	component: LoginPage,
});

function LoginPage() {
	const { next } = Route.useSearch();
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string>();

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (busy) return;
		setBusy(true);
		const result = await authClient.signIn.email({ email: email.trim(), password });
		const failure = authErrorMessage(result.error, "Could not sign in. Try again.");
		setError(failure);
		if (failure === undefined) openPage(safeNext(next));
		else setBusy(false);
	};

	return (
		<SignedOutPage title="Sign in">
			<form onSubmit={handleSubmit} className="space-y-4">
				<TextField
					name="email"
					label="Email"
					type="email"
					autoComplete="username"
					value={email}
					onValueChange={setEmail}
					required
				/>
				<TextField
					name="password"
					label="Password"
					type="password"
					autoComplete="current-password"
					value={password}
					onValueChange={setPassword}
					required
				/>
				{error && <ErrorMessage>{error}</ErrorMessage>}
				<Button type="submit" busy={busy}>
					{busy ? "Signing in..." : "Sign in"}
				</Button>
			</form>
			<p className="text-sm text-muted-foreground">
				No account or no password? Ask an administrator for a link.
			</p>
		</SignedOutPage>
	);
}
