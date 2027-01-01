import type { ReactNode } from "react";

export function ErrorMessage({ children }: { children: ReactNode }) {
	return (
		<p role="alert" className="text-sm text-destructive">
			{children}
		</p>
	);
}

/** A screen without the menu: signing in and setting a password. */
export function SignedOutPage({
	title,
	lead,
	children,
}: {
	title: string;
	lead?: string;
	children?: ReactNode;
}) {
	return (
		<main className="flex min-h-dvh items-center justify-center p-4">
			<div className="w-full max-w-sm space-y-4 rounded-lg border border-border bg-surface p-6">
				<h1 className="text-2xl font-bold">{title}</h1>
				{lead && <p className="text-sm text-muted-foreground">{lead}</p>}
				{children}
			</div>
		</main>
	);
}
