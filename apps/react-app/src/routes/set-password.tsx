import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { Button } from "@repo/ui/button";
import { TextField } from "@repo/ui/text-field";
import { createFileRoute, useLocation } from "@tanstack/react-router";
import { Cause, Option } from "effect";
import { useMemo, useState } from "react";
import { passwordLinkOwnerAtom } from "@/atoms";
import { NewPasswordForm } from "@/components/new-password-form";
import { SignedOutPage } from "@/components/page";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { openPage } from "@/lib/navigation";

export const Route = createFileRoute("/set-password")({
	component: SetPasswordPage,
});

function SetPasswordPage() {
	// After the `#`, so the token reaches no server log.
	const hash = useLocation({ select: (location) => location.hash });
	const token = new URLSearchParams(hash).get("token");
	return token ? <PasswordLink key={token} token={token} /> : <LinkExpired />;
}

function LinkExpired() {
	return (
		<SignedOutPage
			title="This link no longer works"
			lead="It has expired, has been used or was replaced by a newer one. Ask an administrator for a new link."
		>
			<Button variant="secondary" onClick={() => openPage("/login")}>
				Go to sign in
			</Button>
		</SignedOutPage>
	);
}

/** Says whose the link is before a password is typed, so a dead link shows at once. */
function PasswordLink({ token }: { token: string }) {
	const atom = useMemo(() => passwordLinkOwnerAtom(token), [token]);
	const result = useAtomValue(atom);
	const refresh = useAtomRefresh(atom);
	const [expired, setExpired] = useState(false);

	if (expired) return <LinkExpired />;
	if (result._tag === "Failure" && !result.waiting) {
		const error = Option.getOrUndefined(Cause.findErrorOption(result.cause));
		if (error?._tag === "PasswordLinkExpiredError") return <LinkExpired />;
		return (
			<SignedOutPage title="Could not check the link" lead="The link may still be valid.">
				<Button onClick={refresh}>Try again</Button>
			</SignedOutPage>
		);
	}
	if (result._tag !== "Success") return <SignedOutPage title="Checking the link..." />;

	const { email, kind } = result.value;
	const save = async (password: string) => {
		const saved = await authClient.resetPassword({ token, newPassword: password });
		if (saved.error?.code === "INVALID_TOKEN") {
			setExpired(true);
			return undefined;
		}
		const failure = authErrorMessage(saved.error, "Could not save the password. Try again.");
		if (failure !== undefined) return failure;
		const signedIn = await authClient.signIn.email({ email, password });
		// The password is saved and the link used up, so a failure here goes on at the login screen.
		openPage(signedIn.error ? "/login" : "/");
		return undefined;
	};

	return (
		<SignedOutPage title={kind === "invite" ? "Welcome" : "Set a new password"}>
			<NewPasswordForm submitLabel="Save and sign in" onSubmit={save}>
				<TextField name="email" label="Account" autoComplete="username" value={email} readOnly />
			</NewPasswordForm>
		</SignedOutPage>
	);
}
