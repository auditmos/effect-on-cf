import { AccountQueries, ApiKeyQueries } from "@repo/db/queries";
import { API_KEY_PREFIX } from "@repo/domain";
import { Effect, Layer, Option, Redacted } from "effect";
import { Digest, SecureRandom } from "effect/crypto";
import { Base64Url } from "effect/encoding";
import { transaction } from "./transaction";

const crypto = Layer.merge(Digest.layerWebCrypto, SecureRandom.layerWebCrypto);

const hashOf = (key: string) =>
	Digest.Digest.use(({ digestHex }) => digestHex(Digest.sha256, new TextEncoder().encode(key)));

/**
 * A new key for the account, readable only here: the database keeps its hash.
 * The key carries no rights of its own. It acts as its account.
 */
export const issueApiKey = ({ userId, name }: { readonly userId: string; readonly name: string }) =>
	Effect.gen(function* () {
		const random = yield* SecureRandom.SecureRandom;
		const key = API_KEY_PREFIX + Base64Url.encode(yield* random.randomBytes(32));
		// Locks the account, so two keys made at once cannot pass the limit.
		yield* AccountQueries.getAccount(userId);
		yield* ApiKeyQueries.insertKey({
			id: yield* random.uuidV4(),
			userId,
			name,
			hash: yield* hashOf(key),
			last4: key.slice(-4),
		});
		return Redacted.make(key);
	}).pipe(transaction, Effect.provide(crypto));

/**
 * The account a key acts as, with what it may do now. None for an unknown or
 * revoked key, and for a blocked account.
 */
export const findApiKeyUser = (credential: Redacted.Redacted) =>
	Effect.gen(function* () {
		const key = Redacted.value(credential);
		if (!key.startsWith(API_KEY_PREFIX)) return Option.none();
		const found = yield* ApiKeyQueries.findWorkingKey(yield* hashOf(key));
		if (Option.isNone(found)) return Option.none();
		const user = yield* AccountQueries.findAccess(found.value.userId);
		// A write every few minutes is enough to see whether a key is still in use.
		if (Option.isSome(user) && found.value.stale) yield* ApiKeyQueries.noteUse(found.value.id);
		return user;
	}).pipe(Effect.provide(crypto));
