import { env } from "cloudflare:workers";
import { makeCloudflare } from "@repo/cloudflare";
import { makeWorker } from "./runtime";
import { makeAuthLayer } from "./services/auth";
import { DatabaseLive } from "./services/database";

const { binding } = makeCloudflare<Env>(() => env);

export default makeWorker(
	DatabaseLive,
	makeAuthLayer(
		DatabaseLive,
		binding((bindings) => bindings.BETTER_AUTH_SECRET),
	),
) satisfies ExportedHandler<Env>;
