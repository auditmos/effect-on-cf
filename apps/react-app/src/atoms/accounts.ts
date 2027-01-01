import { PanelClient, refreshing } from "./rpc";

const accountsKeys = ["accounts"];
const groupsKeys = ["access-groups"];
const apiKeysKeys = ["api-keys"];
// A group shows how many accounts it has.
const bothKeys = [...accountsKeys, ...groupsKeys];

/** Who is signed in. Read once per page load: signing in and out loads the page anew. */
export const meAtom = PanelClient.query("me", undefined);

export const accountsAtom = PanelClient.query("listAccounts", undefined, {
	reactivityKeys: accountsKeys,
});
export const inviteUserAtom = refreshing(PanelClient.mutation("inviteUser"), bothKeys);
export const deleteInvitationAtom = refreshing(PanelClient.mutation("deleteInvitation"), bothKeys);
export const renewPasswordLinkAtom = refreshing(
	PanelClient.mutation("renewPasswordLink"),
	accountsKeys,
);
export const setRoleAtom = refreshing(PanelClient.mutation("setRole"), accountsKeys);
export const setBlockedAtom = refreshing(PanelClient.mutation("setBlocked"), accountsKeys);
export const setAccessGroupAtom = refreshing(PanelClient.mutation("setAccessGroup"), bothKeys);

export const accessGroupsAtom = PanelClient.query("listAccessGroups", undefined, {
	reactivityKeys: groupsKeys,
});
export const createAccessGroupAtom = refreshing(
	PanelClient.mutation("createAccessGroup"),
	groupsKeys,
);
export const updateAccessGroupAtom = refreshing(
	PanelClient.mutation("updateAccessGroup"),
	groupsKeys,
);
export const deleteAccessGroupAtom = refreshing(
	PanelClient.mutation("deleteAccessGroup"),
	groupsKeys,
);

export const apiKeysAtom = (userId: string) =>
	PanelClient.query("listApiKeys", { userId }, { reactivityKeys: apiKeysKeys });
// An account shows how many keys it has.
export const createApiKeyAtom = refreshing(PanelClient.mutation("createApiKey"), [
	...apiKeysKeys,
	...accountsKeys,
]);
export const revokeApiKeyAtom = refreshing(PanelClient.mutation("revokeApiKey"), [
	...apiKeysKeys,
	...accountsKeys,
]);

export const passwordLinkOwnerAtom = (token: string) =>
	PanelClient.query("passwordLinkOwner", { token });
