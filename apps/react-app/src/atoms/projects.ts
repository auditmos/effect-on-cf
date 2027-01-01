import { PanelClient, refreshing } from "./rpc";

const projectsKeys = ["projects"];

export const projectsAtom = PanelClient.query("listProjects", undefined, {
	reactivityKeys: projectsKeys,
});

export const createProjectAtom = refreshing(PanelClient.mutation("createProject"), projectsKeys);
