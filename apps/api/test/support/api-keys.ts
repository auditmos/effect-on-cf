import type { CurrentUser } from "@repo/contracts/access";
import type { Permission } from "@repo/domain";
import { Effect, Layer, Option, Redacted } from "effect";
import { ApiKeys } from "../../src/services/api-keys";

const userOf = (key: string): Option.Option<CurrentUser["Service"]> => {
	const account = { id: "me", email: "me@example.com" };
	if (key === "admin") return Option.some({ ...account, role: "admin", permissions: [] });
	if (!key.startsWith("user:")) return Option.none();
	const permissions = key.slice(5).split("+").filter(Boolean) as Permission[];
	return Option.some({ ...account, role: "user", permissions });
};

/** Keys by their text: `admin`, or a user with the permissions after `user:`, joined by `+`. */
export const fakeApiKeys = Layer.succeed(ApiKeys, {
	find: (key) => Effect.succeed(userOf(Redacted.value(key))),
});
