// Stands in for the panel's origin: a path that resolves anywhere else named another site.
const PANEL = "https://panel.invalid";

/**
 * Where signing in returns to: a path of the panel itself, else `/`. Anyone can
 * write `next` into a link, so the URL parser decides: backslashes, tabs and `//`
 * all resolve to another origin, and `/.//evil` to a path that starts with `//`.
 */
export function safeNext(next: string | undefined): string {
	if (!next?.startsWith("/") || !URL.canParse(next, PANEL)) return "/";
	const url = new URL(next, PANEL);
	if (url.origin !== PANEL || url.pathname.startsWith("//") || url.pathname === "/login") {
		return "/";
	}
	return url.pathname + url.search + url.hash;
}

/**
 * Loads a screen as a new page. Used whenever who is signed in changes, so
 * nothing one account loaded stays in memory for the next.
 */
export const openPage = (path: string) => window.location.replace(path);

/** To the login screen, and back here after signing in. */
export function openLogin() {
	const { pathname, search } = window.location;
	if (pathname === "/login") return;
	openPage(`/login?${new URLSearchParams({ next: pathname + search })}`);
}
