import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { Button } from "@repo/ui/button";
import { Option } from "effect";
import { AsyncResult, type Atom } from "effect/reactivity";
import type { ReactNode } from "react";
import { requestError } from "@/lib/request-error";
import { ErrorMessage } from "./page";

interface LoadedProps<A, E> {
	atom: Atom.Atom<AsyncResult.AsyncResult<A, E>>;
	/** What is loading, in the plural and lower case: "projects". */
	what: string;
	children: (value: A) => ReactNode;
}

/** A query's data, kept on screen while it refreshes and if the refresh fails. */
export function Loaded<A, E extends { readonly _tag: string }>({
	atom,
	what,
	children,
}: LoadedProps<A, E>) {
	const result = useAtomValue(atom);
	const refresh = useAtomRefresh(atom);
	const data = AsyncResult.value(result);
	const failed = result._tag === "Failure" && !result.waiting;

	return (
		<div aria-busy={result.waiting || undefined} className="space-y-4">
			{failed && (
				<div className="flex flex-wrap items-center gap-4">
					<ErrorMessage>{requestError(result.cause, {}, `Could not load ${what}.`)}</ErrorMessage>
					<Button variant="secondary" onClick={refresh}>
						Try again
					</Button>
				</div>
			)}
			{Option.isSome(data)
				? children(data.value)
				: !failed && (
						<p role="status" className="text-muted-foreground">
							Loading {what}...
						</p>
					)}
		</div>
	);
}
