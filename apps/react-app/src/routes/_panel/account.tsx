import { useAtomValue } from "@effect/atom-react";
import { TextField } from "@repo/ui/text-field";
import { createFileRoute } from "@tanstack/react-router";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { meAtom } from "@/atoms";
import { NewPasswordForm } from "@/components/new-password-form";
import { PERMISSION_LABELS } from "@/lib/access";
import { authClient, authErrorMessage } from "@/lib/auth-client";

export const Route = createFileRoute("/_panel/account")({
	component: AccountPage,
});

function AccountPage() {
	const me = Option.getOrUndefined(AsyncResult.value(useAtomValue(meAtom)));
	if (!me) return null;
	const access =
		me.role === "admin"
			? "Everything, as an administrator"
			: me.permissions.map((permission) => PERMISSION_LABELS[permission]).join(", ") ||
				"Nothing yet. An administrator can give this account access.";
	return (
		<div className="max-w-md space-y-8">
			<h1 className="text-3xl font-bold">My account</h1>
			<dl className="space-y-4">
				<div>
					<dt className="text-sm text-muted-foreground">Email</dt>
					<dd>{me.email}</dd>
				</div>
				<div>
					<dt className="text-sm text-muted-foreground">Access</dt>
					<dd>{access}</dd>
				</div>
			</dl>
			<section aria-labelledby="change-password" className="space-y-4">
				<h2 id="change-password" className="text-lg font-semibold">
					Change password
				</h2>
				<ChangePassword />
			</section>
		</div>
	);
}

function ChangePassword() {
	const [currentPassword, setCurrentPassword] = useState("");
	const [saved, setSaved] = useState(false);
	const change = async (newPassword: string) => {
		setSaved(false);
		const { error } = await authClient.changePassword({
			currentPassword,
			newPassword,
			revokeOtherSessions: true,
		});
		const failure = authErrorMessage(error, "Could not change the password. Try again.");
		if (failure === undefined) {
			setCurrentPassword("");
			setSaved(true);
		}
		return failure;
	};
	return (
		<>
			<NewPasswordForm submitLabel="Change password" onSubmit={change}>
				<TextField
					name="current-password"
					label="Current password"
					type="password"
					autoComplete="current-password"
					value={currentPassword}
					onValueChange={setCurrentPassword}
					required
				/>
			</NewPasswordForm>
			<p role="status" className="text-sm text-muted-foreground">
				{saved && "Password changed. Your other devices are signed out."}
			</p>
		</>
	);
}
