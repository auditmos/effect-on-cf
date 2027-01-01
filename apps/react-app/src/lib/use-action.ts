import { useAtomSet } from "@effect/atom-react";
import { Exit, Option } from "effect";
import type { AsyncResult, Atom } from "effect/reactivity";
import { useRef, useState } from "react";
import { type Messages, requestError } from "./request-error";

/**
 * A write and what to show for it. `run` gives the answer, or nothing if the
 * write failed or another is still running: a promise setter observes the
 * atom's next result, so its writes go one at a time.
 */
export function useAction<A, E extends { readonly _tag: string }, P>(
	atom: Atom.Writable<AsyncResult.AsyncResult<A, E>, P>,
	messages: Messages<E>,
	fallback: string,
) {
	const submit = useAtomSet(atom, { mode: "promiseExit" });
	const running = useRef(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string>();

	const run = async (payload: P): Promise<Option.Option<A>> => {
		if (running.current) return Option.none();
		running.current = true;
		setBusy(true);
		setError(undefined);
		try {
			const exit = await submit(payload);
			if (Exit.isSuccess(exit)) return Option.some(exit.value);
			setError(requestError(exit.cause, messages, fallback));
			return Option.none();
		} finally {
			running.current = false;
			setBusy(false);
		}
	};
	return { run, busy, error };
}
