# Data for browser tests: a seed to start from

This script ran against the template's own schema. Save it as
`packages/auth/scripts/seed.ts`, and add `"db:seed": "bun scripts/seed.ts"` to the
scripts of `packages/auth/package.json`. Extend it with the tables of your project.

It prints one password link per role. The browser test opens a link, sets a password
and is signed in, as a person would be.

```ts
/** Clears the local database and fills it the same way every time. */
import { connect } from "@repo/db/connect";
import { Database } from "@repo/db/database";
import { AccessGroupQueries } from "@repo/db/queries";
import { passwordLinkUrl } from "@repo/domain";
import { Console, Effect } from "effect";
import { seedProjects } from "../../db/test/support/seeds";
import { createAdmin, inviteUser } from "../src";

const url = process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/effect_worker";
const createdAt = new Date("2026-01-02T03:04:05.000Z");

const seed = Effect.gen(function* () {
	// The script empties tables, so it only ever runs against this machine.
	if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
		return yield* Effect.die("db:seed runs only against a local database");
	}
	const sql = yield* connect(url);
	const links = yield* Effect.gen(function* () {
		yield* sql`TRUNCATE users, access_groups, verifications, projects RESTART IDENTITY CASCADE`;
		yield* seedProjects({ name: "Apollo", description: "To the Moon", createdAt });
		yield* AccessGroupQueries.createGroup({ name: "Readers", permissions: ["projects:read"] });
		return {
			admin: yield* createAdmin({ email: "admin@example.com", reset: false }),
			reader: yield* inviteUser({ email: "reader@example.com", role: "user", accessGroupId: 1 }),
		};
	}).pipe(sql.withTransaction, Effect.provideService(Database, sql));
	const linkOf = ({ token }: { token: string }) => passwordLinkUrl("http://localhost:3001", token);
	yield* Console.log(
		JSON.stringify({ admin: linkOf(links.admin), reader: linkOf(links.reader) }, null, 2),
	);
});

await Effect.runPromise(Effect.scoped(seed));
```
