/**
 * Creates the first admin, or brings one back when no admin can sign in, and
 * prints the link that sets the password. It writes to the database itself: an
 * API call would need an admin to authorise it.
 *
 *   DATABASE_URL=postgres://... pnpm run admin:create --email ada@example.com --url https://app.example.com
 */
import { BunRuntime, BunServices } from "@effect/platform-bun";
import { connect } from "@repo/db/connect";
import { Database } from "@repo/db/database";
import { EmailSchema, passwordLinkUrl } from "@repo/domain";
import { Config, Console, Data, Effect, Option, Redacted, Runtime, Schema } from "effect";
import { Command, Flag } from "effect/cli";
import { createAdmin } from "../src";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
/** Where `pnpm run dev:react-app` serves the panel. */
const LOCAL_PANEL = "http://localhost:3001";

/** Exit code 2 is a mistake in the call, 1 a failure of the work itself. */
class AdminFailure extends Data.TaggedError("AdminFailure")<{
	readonly exitCode: number;
	readonly message: string;
}> {
	get [Runtime.errorExitCode]() {
		return this.exitCode;
	}
}
const misuse = (message: string) => new AdminFailure({ exitCode: 2, message });

const OriginSchema = Schema.URLFromString.check(
	Schema.makeFilter(
		(url) =>
			(["http:", "https:"].includes(url.protocol) && url.href === `${url.origin}/`) ||
			"Expected the panel's address, such as https://app.example.com",
	),
);

const command = Command.make(
	"admin:create",
	{
		email: Flag.String("email").pipe(
			Flag.withDescription("The admin's e-mail address"),
			Flag.withSchema(EmailSchema),
		),
		url: Flag.String("url").pipe(
			Flag.withDescription(`The panel's address. Defaults to ${LOCAL_PANEL} for a local database`),
			Flag.withSchema(OriginSchema),
			Flag.optional,
		),
		reset: Flag.Boolean("reset").pipe(
			Flag.withDescription("End the password and the sessions of an account that has them"),
			Flag.withDefault(false),
		),
		json: Flag.Boolean("json").pipe(
			Flag.withDescription("Print a JSON result"),
			Flag.withDefault(false),
		),
	},
	Effect.fn(function* ({ email, url, reset, json }) {
		const databaseUrl = Redacted.value(
			yield* Config.Redacted("DATABASE_URL").pipe(
				Effect.mapError(() => misuse("Set DATABASE_URL to the environment's database.")),
			),
		);
		if (!URL.canParse(databaseUrl)) return yield* misuse("DATABASE_URL is not a URL.");
		const local = LOCAL_HOSTS.includes(new URL(databaseUrl).hostname);
		if (Option.isNone(url) && !local) {
			return yield* misuse("Pass --url with the panel's address: the database is not local.");
		}
		const origin = Option.match(url, { onNone: () => LOCAL_PANEL, onSome: ({ origin }) => origin });

		const sql = yield* connect(databaseUrl).pipe(
			Effect.mapError(
				() => new AdminFailure({ exitCode: 1, message: "Could not connect to the database." }),
			),
		);
		const link = yield* createAdmin({ email, reset }).pipe(
			Effect.provideService(Database, sql),
			Effect.catchTag("PasswordSetError", () =>
				Effect.fail(misuse(`${email} has a password. Pass --reset to end it and its sessions.`)),
			),
			Effect.mapError((error) =>
				error._tag === "AdminFailure"
					? error
					: new AdminFailure({ exitCode: 1, message: "The account was not created." }),
			),
		);

		const address = passwordLinkUrl(origin, link.token);
		const expiresAt = link.expiresAt.toISOString();
		yield* Console.log(
			json
				? JSON.stringify({ email, kind: link.kind, url: address, expiresAt })
				: `${email} is an admin. Open this link to set the password. It works once, until ${expiresAt}:\n\n${address}`,
		);
	}, Effect.scoped),
).pipe(Command.withDescription("Create the first admin, or bring one back"));

BunRuntime.runMain(
	Command.run(command, { version: "1.0.0" }).pipe(
		Effect.tapError((error) =>
			error._tag === "AdminFailure" ? Console.error(error.message) : Effect.void,
		),
		Effect.provide(BunServices.layer),
	),
	{ disableErrorReporting: true },
);
