import { makeWorker } from "@/runtime";
import { makeApiKeysLayer } from "@/services/api-keys";
import { DatabaseLive } from "@/services/database";

export default makeWorker(
	DatabaseLive,
	makeApiKeysLayer(DatabaseLive),
) satisfies ExportedHandler<Env>;
