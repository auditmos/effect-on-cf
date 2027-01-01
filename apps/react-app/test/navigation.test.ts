import { expect, it } from "bun:test";
import { safeNext } from "../src/lib/navigation";

it("returns to a path of the panel after signing in, and to nothing else", () => {
	expect(safeNext("/users?page=2#top")).toBe("/users?page=2#top");
	for (const next of [
		undefined,
		"",
		"users",
		"https://evil.test/",
		"//evil.test",
		"/\\evil.test",
		"/\t/evil.test",
		"/.//evil.test",
		"javascript:alert(1)",
		"/login?next=/login",
	]) {
		expect(safeNext(next)).toBe("/");
	}
});
