import type { Database } from "@repo/db/database";
import { AccountQueries } from "@repo/db/queries";
import { MIN_PASSWORD_LENGTH } from "@repo/domain";
import { APIError, betterAuth } from "better-auth";
import { Effect, Option } from "effect";
import { makeDialect } from "./dialect";

interface AuthOptions {
	/** Signs the session cookie. At least 32 random characters. */
	readonly secret: string | undefined;
	/** The address the browser sees, e.g. `https://app.example.com`. */
	readonly origin: string;
}

const timestamps = { createdAt: "created_at", updatedAt: "updated_at" };

/**
 * Better Auth on the caller's connection: e-mail and password only, sessions in
 * the database, and no way to create an account or ask for a password link over
 * HTTP. Build it per request, as the connection is.
 */
const makeAuth = ({ secret, origin }: AuthOptions) =>
	Effect.gen(function* () {
		// Without one, Better Auth signs with a secret anyone can look up: it refuses
		// only under NODE_ENV=production, which a Worker does not set.
		if (secret === undefined || secret.length < 32) {
			return yield* Effect.die("BETTER_AUTH_SECRET needs at least 32 characters");
		}
		const context = yield* Effect.context<Database>();
		const secure = origin.startsWith("https://");
		return betterAuth({
			database: { dialect: makeDialect(context), type: "postgres", transaction: false },
			secret,
			baseURL: origin,
			basePath: "/api/auth",
			telemetry: { enabled: false },
			emailAndPassword: {
				enabled: true,
				disableSignUp: true,
				minPasswordLength: MIN_PASSWORD_LENGTH,
			},
			// Only an admin issues a link (src/password-links.ts). POST /reset-password
			// stays: the link's page sets the password with it.
			disabledPaths: ["/sign-up/email", "/request-password-reset", "/update-user", "/delete-user"],
			// On everywhere, not only under NODE_ENV=production, which a Worker does not set.
			rateLimit: { enabled: true },
			advanced: {
				// Cloudflare overwrites whatever a client puts in this header. The default,
				// X-Forwarded-For, would put every client in one rate-limit bucket.
				ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
				// `__Host-` keeps the cookie on this host alone. A browser takes it only over HTTPS.
				useSecureCookies: false,
				cookiePrefix: secure ? "__Host-app" : "app",
				defaultCookieAttributes: { secure },
				database: { validateSchema: false },
			},
			user: {
				modelName: "users",
				fields: { emailVerified: "email_verified", ...timestamps },
			},
			session: {
				modelName: "sessions",
				fields: {
					expiresAt: "expires_at",
					ipAddress: "ip_address",
					userAgent: "user_agent",
					userId: "user_id",
					...timestamps,
				},
			},
			account: {
				modelName: "accounts",
				fields: {
					accountId: "account_id",
					providerId: "provider_id",
					userId: "user_id",
					accessToken: "access_token",
					refreshToken: "refresh_token",
					idToken: "id_token",
					accessTokenExpiresAt: "access_token_expires_at",
					refreshTokenExpiresAt: "refresh_token_expires_at",
					...timestamps,
				},
			},
			verification: {
				modelName: "verifications",
				fields: { expiresAt: "expires_at", ...timestamps },
				storeIdentifier: "hashed",
			},
			databaseHooks: {
				session: {
					create: {
						// Runs once the password has been checked, so only its owner learns of the block.
						before: async (session) => {
							const access = await Effect.runPromiseWith(context)(
								AccountQueries.findAccess(session.userId),
							);
							if (Option.isNone(access)) {
								throw new APIError("FORBIDDEN", {
									code: "ACCOUNT_BLOCKED",
									message: "This account is blocked",
								});
							}
						},
					},
				},
			},
		});
	});

/** Answers a request to `/api/auth/*`. */
export const handleAuthRequest = (secret: string | undefined, request: Request) =>
	Effect.gen(function* () {
		const auth = yield* makeAuth({ secret, origin: new URL(request.url).origin });
		return yield* Effect.promise(() => auth.handler(request));
	});

/** The account a session cookie signs in, with what it may do now. */
export const findSession = (options: AuthOptions & { readonly cookie: string }) =>
	Effect.gen(function* () {
		const auth = yield* makeAuth(options);
		const session = yield* Effect.promise(() =>
			auth.api.getSession({
				headers: new Headers({ cookie: options.cookie }),
				// The cookie cannot be renewed from here, so the row is not either.
				query: { disableRefresh: true },
			}),
		);
		return session === null ? Option.none() : yield* AccountQueries.findAccess(session.user.id);
	});
