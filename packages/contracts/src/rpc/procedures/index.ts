/**
 * RPC Procedures
 *
 * @module
 */
import { AccountsRpc, PublicRpc } from "./accounts";
import { ProjectsRpc } from "./projects";

export {
	type AccessGroup,
	type Account,
	AccountsRpc,
	type ApiKey,
	type IssuedLink,
	type Me,
	PublicRpc,
} from "./accounts";
export { ProjectsRpc } from "./projects";

/** Everything the panel's Worker serves at `/rpc`. Merge a new resource's group here. */
export const PanelRpc = PublicRpc.merge(AccountsRpc, ProjectsRpc);
