export const DEFAULT_AUTH_REDIRECT = "/dashboard";

const AUTH_PAGES = [
	"/login",
	"/register",
	"/forgot-password",
	"/reset-password",
	"/verify-email",
];

/**
 * Validate a `?redirect=` value so it can only point inside this app.
 * Rejects absolute URLs, protocol-relative `//host`, backslash tricks
 * (`/\host` is treated as `//host` by browsers), control characters, and auth
 * pages (which would bounce a signed-in user in a loop).
 */
export function safeRedirectPath(
	value: unknown,
	fallback: string = DEFAULT_AUTH_REDIRECT,
): string {
	if (typeof value !== "string" || value.length === 0) return fallback;
	if (!value.startsWith("/") || value.startsWith("//")) return fallback;
	if (value.includes("\\")) return fallback;
	// biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting them is the point
	if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
	const pathname = value.split(/[?#]/)[0] ?? "";
	if (AUTH_PAGES.includes(pathname)) return fallback;
	return value;
}

/** Search params for links between auth pages that keep the redirect. */
export function redirectSearch(redirect: string | undefined) {
	return redirect ? { redirect } : {};
}
