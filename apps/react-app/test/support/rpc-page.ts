import { Schema } from "effect";

const decodeCall = Schema.decodeUnknownSync(
	Schema.Struct({
		id: Schema.Union([Schema.Number, Schema.String]),
		tag: Schema.String,
		payload: Schema.Unknown,
	}),
);

type Answer = (call: { readonly tag: string; readonly payload: unknown }) => unknown;

export const success = (value: unknown) => ({ _tag: "Success", value });
export const failure = (error: unknown) => ({
	_tag: "Failure",
	cause: [{ _tag: "Fail", error }],
});

let answer: Answer = () => failure({ _tag: "NoPageOpen" });

// One function for every test file: Effect keeps the first `fetch` it finds.
const stub = Object.assign(
	async (...[input, init]: Parameters<typeof globalThis.fetch>) => {
		const { id, ...call } = decodeCall(await new Request(input, init).json());
		return Response.json([{ _tag: "Exit", requestId: id, exit: answer(call) }]);
	},
	{ preconnect: globalThis.fetch.preconnect },
);

/** Gives atoms a browser page to run in, with `/rpc` answered by the test. */
export const openPage = (address: string) => {
	const calls: string[] = [];
	const replaced: string[] = [];
	const location = Object.assign(new URL(address), {
		replace: (path: string) => replaced.push(path),
	});
	const globals = { location, window: { location }, fetch: stub };
	const original = Object.keys(globals).map(
		(name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
	);
	for (const [name, value] of Object.entries(globals)) {
		Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
	}
	return {
		/** The procedures called, in order. */
		calls,
		/** The addresses the page was sent to. */
		replaced,
		answer: (next: Answer) => {
			answer = (call) => {
				calls.push(call.tag);
				return next(call);
			};
		},
		close: () => {
			for (const [name, descriptor] of original) {
				if (descriptor) Object.defineProperty(globalThis, name, descriptor);
				else Reflect.deleteProperty(globalThis, name);
			}
		},
	};
};
