import type { CurrentUser } from "@repo/contracts/access";
import type { Permission } from "@repo/domain";
import { Effect, Layer, Option } from "effect";
import { Auth } from "../../worker/services/auth";

/** Sessions by cookie: `admin`, or a user with the permissions after `user:`, joined by `+`. */
export const fakeAuth = () => {
	const lookups: string[] = [];
	const userOf = (cookie: string): Option.Option<CurrentUser["Service"]> => {
		const account = { id: "me", email: "me@example.com" };
		if (cookie === "admin") return Option.some({ ...account, role: "admin", permissions: [] });
		if (!cookie.startsWith("user:")) return Option.none();
		const permissions = cookie.slice(5).split("+").filter(Boolean) as Permission[];
		return Option.some({ ...account, role: "user", permissions });
	};
	const layer = Layer.succeed(Auth, {
		handle: (request) => Effect.sync(() => new Response(`auth ${new URL(request.url).pathname}`)),
		find: ({ cookie }) =>
			Effect.sync(() => {
				lookups.push(cookie);
				return userOf(cookie);
			}),
	});
	return { layer, lookups };
};
