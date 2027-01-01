import { AccountQueries } from "@repo/db/queries";
import { Effect, Option } from "effect";
import type { startTestPostgres } from "../../../db/test/support/postgres";
import { createAdmin, handleAuthRequest } from "../../src";

export type Db = Parameters<
	Parameters<Awaited<ReturnType<typeof startTestPostgres>>["withDatabase"]>[0]
>[0];

export const secret = "test-secret-with-at-least-32-characters";
export const origin = "https://panel.test";
export const PASSWORD = "correct horse";

/** An admin with a password, which acting on other accounts requires. Gives the account's id. */
export const signedUpAdmin = (db: Db, email = "admin@example.com") =>
	db.run(
		Effect.gen(function* () {
			const { token } = yield* createAdmin({ email, reset: true });
			const response = yield* handleAuthRequest(
				secret,
				new Request(`${origin}/api/auth/reset-password`, {
					method: "POST",
					headers: {
						"content-type": "application/json",
						origin,
						"cf-connecting-ip": "198.51.100.1",
					},
					body: JSON.stringify({ token, newPassword: PASSWORD }),
				}),
			);
			if (response.status !== 200) return yield* Effect.die(`Password refused: ${response.status}`);
			return Option.getOrThrow(yield* AccountQueries.findAccountByEmail(email)).id;
		}),
	);
