import { Cause, Option } from "effect";

interface Tagged {
	readonly _tag: string;
}

/** A screen's own messages for the errors its request can fail with. */
export type Messages<E extends Tagged> = { readonly [Tag in E["_tag"]]?: string };

export function requestError<E extends Tagged>(
	cause: Cause.Cause<E>,
	messages: Messages<E>,
	fallback: string,
): string {
	const error = Option.getOrUndefined(Cause.findErrorOption(cause));
	if (error === undefined) return fallback;
	const message = messages[error._tag as E["_tag"]];
	if (message !== undefined) return message;
	switch (error._tag) {
		case "DatabaseConnectionError":
			return "The database is not available. Try again in a moment.";
		case "Forbidden":
			return "Your account may not do this. Ask an administrator.";
		case "AccountNotFoundError":
		case "AccessGroupNotFoundError":
			return "This no longer exists. Reload the page.";
		default:
			return fallback;
	}
}
