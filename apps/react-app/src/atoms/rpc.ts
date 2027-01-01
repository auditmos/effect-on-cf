import { PanelRpc } from "@repo/contracts/rpc";
import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { Atom, AtomRpc, type Reactivity } from "effect/reactivity";
import { RpcClient, RpcSerialization } from "effect/rpc";
import { openLogin } from "@/lib/navigation";

const client = RpcClient.make(PanelRpc, { flatten: true });

/**
 * The one client of `/rpc`. An ended session leads to the login screen from
 * here, whichever query or write finds out, so no screen handles it.
 */
export class PanelClient extends AtomRpc.Service<PanelClient>()("@repo/react-app/PanelClient", {
	group: PanelRpc,
	protocol: RpcClient.layerProtocolHttp({ url: "/rpc" }).pipe(
		Layer.provide([RpcSerialization.layerJson, FetchHttpClient.layer]),
	),
	makeEffect: Effect.map(
		client,
		(send) =>
			new Proxy(send, {
				apply: (target, self, args: Parameters<typeof send>) =>
					Effect.tapError(
						Reflect.apply(target, self, args) as Effect.Effect<unknown, { readonly _tag: string }>,
						({ _tag }) => (_tag === "Unauthorized" ? Effect.sync(openLogin) : Effect.void),
					),
			}),
	),
}) {}

/** Binds a write to the queries it refreshes on success, so every caller refreshes the same ones. */
export const refreshing = <A, P>(
	mutation: Atom.Writable<
		A,
		{ readonly payload: P; readonly reactivityKeys?: Reactivity.KeysInput | undefined }
	>,
	reactivityKeys: readonly string[],
) =>
	Atom.writable(
		(get) => get(mutation),
		(ctx, payload: P) => ctx.set(mutation, { payload, reactivityKeys }),
	);
