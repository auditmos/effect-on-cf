import { afterEach, beforeEach, expect, it } from "bun:test";
import { Effect } from "effect";
import { type AsyncResult, type Atom, AtomRegistry } from "effect/reactivity";
import { accessGroupsAtom, accountsAtom, inviteUserAtom, setBlockedAtom } from "../src/atoms";
import { failure, openPage, success } from "./support/rpc-page";

let page: ReturnType<typeof openPage>;
let registry: AtomRegistry.AtomRegistry;
beforeEach(() => {
	page = openPage("https://panel.test/users?page=2");
	registry = AtomRegistry.make();
});
afterEach(() => {
	registry.dispose();
	page.close();
});

const settled = <A, E>(atom: Atom.Atom<AsyncResult.AsyncResult<A, E>>) =>
	Effect.runPromise(
		AtomRegistry.getResult(registry, atom, { suspendOnWaiting: true }).pipe(
			Effect.timeout("2 seconds"),
			Effect.result,
		),
	);

it("leads to the login screen, and back, when a query finds the session ended", async () => {
	page.answer(() => failure({ _tag: "Unauthorized" }));
	registry.mount(accountsAtom);
	expect(await settled(accountsAtom)).toMatchObject({ failure: { _tag: "Unauthorized" } });
	expect(page.replaced).toEqual(["/login?next=%2Fusers%3Fpage%3D2"]);
});

it("does the same when a write finds it, and stays put for a missing permission", async () => {
	page.answer(() => failure({ _tag: "Forbidden" }));
	registry.mount(setBlockedAtom);
	registry.set(setBlockedAtom, { userId: "u1", blocked: true });
	expect(await settled(setBlockedAtom)).toMatchObject({ failure: { _tag: "Forbidden" } });
	expect(page.replaced).toEqual([]);

	page.answer(() => failure({ _tag: "Unauthorized" }));
	registry.set(setBlockedAtom, { userId: "u1", blocked: true });
	await settled(setBlockedAtom);
	expect(page.replaced).toHaveLength(1);
});

it("refreshes users and group counts after an invitation, and neither after a failed one", async () => {
	const lists = ["listAccessGroups", "listAccounts"];
	page.answer(({ tag }) =>
		tag === "inviteUser"
			? success({ kind: "invite", token: "t", expiresAt: "2027-01-02T03:04:05.000Z" })
			: success([]),
	);
	registry.mount(accountsAtom);
	registry.mount(accessGroupsAtom);
	registry.mount(inviteUserAtom);
	await Promise.all([settled(accountsAtom), settled(accessGroupsAtom)]);

	const input = { email: "member@example.com", role: "user", accessGroupId: null } as const;
	registry.set(inviteUserAtom, input);
	expect(await settled(inviteUserAtom)).toMatchObject({ success: { token: "t" } });
	await Promise.all([settled(accountsAtom), settled(accessGroupsAtom)]);
	expect(page.calls.toSorted()).toEqual(["inviteUser", ...lists, ...lists].toSorted());

	page.answer(() => failure({ _tag: "AccountExistsError", email: input.email }));
	registry.set(inviteUserAtom, input);
	expect(await settled(inviteUserAtom)).toMatchObject({
		failure: { _tag: "AccountExistsError" },
	});
	expect(page.calls).toHaveLength(6);
});
