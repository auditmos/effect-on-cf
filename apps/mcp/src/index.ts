import { env } from "cloudflare:workers";
import { FetchHttpClient } from "effect/http";
import { makeWorker } from "./runtime";

export default makeWorker({
	apiUrl: env.API_URL,
	http: FetchHttpClient.layer,
}) satisfies ExportedHandler<Env>;
