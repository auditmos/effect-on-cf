import { allows } from "@repo/contracts/access";
import type { Me } from "@repo/contracts/rpc";
import { Button } from "@repo/ui/button";
import { createFileRoute, Link, Outlet, useLocation } from "@tanstack/react-router";
import { useState } from "react";
import { meAtom } from "@/atoms";
import { Loaded } from "@/components/loaded";
import { ErrorMessage } from "@/components/page";
import { SCREENS } from "@/lib/access";
import { authClient } from "@/lib/auth-client";
import { openPage } from "@/lib/navigation";

export const Route = createFileRoute("/_panel")({
	component: () => (
		<Loaded atom={meAtom} what="your account">
			{(me) => <Panel me={me} />}
		</Loaded>
	),
});

function Panel({ me }: { me: Me }) {
	const pathname = useLocation({ select: (location) => location.pathname });
	const screen = SCREENS.find(({ to }) => to === pathname);
	const open = screen === undefined || allows(screen.access, me);
	return (
		<>
			<header className="flex flex-wrap items-center gap-4 border-b border-border p-4">
				<nav aria-label="Main" className="flex flex-wrap gap-4">
					{SCREENS.filter(({ access }) => allows(access, me)).map(({ to, label }) => (
						<Link
							key={to}
							to={to}
							activeOptions={{ exact: true }}
							activeProps={{ className: "font-bold" }}
							className="py-2 text-foreground hover:text-primary"
						>
							{label}
						</Link>
					))}
				</nav>
				<SignOut email={me.email} />
			</header>
			<main className="mx-auto max-w-5xl p-4">
				{open ? (
					<Outlet />
				) : (
					<div className="space-y-2">
						<h1 className="text-3xl font-bold">{screen.label}</h1>
						<p className="text-muted-foreground">
							Your account cannot open this screen. An administrator can give it access.
						</p>
					</div>
				)}
			</main>
		</>
	);
}

function SignOut({ email }: { email: string }) {
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const signOut = async () => {
		setBusy(true);
		const { error } = await authClient.signOut();
		if (!error) return openPage("/login");
		setFailed(true);
		setBusy(false);
	};
	return (
		<div className="ml-auto flex flex-wrap items-center gap-4">
			{failed && <ErrorMessage>Could not sign out. You are still signed in.</ErrorMessage>}
			<span className="text-sm text-muted-foreground">{email}</span>
			<Button variant="secondary" busy={busy} onClick={signOut}>
				Sign out
			</Button>
		</div>
	);
}
