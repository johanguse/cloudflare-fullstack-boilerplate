import type { MiddlewareHandler } from "hono";
import { createAppConfig } from "../lib/config";
import type { AppBindings } from "../lib/types";

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
// Better Auth names the cookie `better-auth.session_token` (with a
// `__Secure-` prefix over HTTPS).
const SESSION_COOKIE = /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=/;

function originOf(url: string | undefined): string | null {
	if (!url) return null;
	try {
		return new URL(url).origin;
	} catch {
		return null;
	}
}

/**
 * Cookie-authenticated mutations (tRPC, REST) must come from this app's own
 * origin, the configured frontend, or TRUSTED_ORIGINS. Requests without the
 * session cookie, API-key/Bearer integrations (not vulnerable to browser
 * CSRF), Better Auth (has its own origin check) and signed webhooks are exempt.
 */
export const csrfMiddleware: MiddlewareHandler<AppBindings> = async (
	c,
	next,
) => {
	if (!UNSAFE_METHODS.has(c.req.method)) return next();
	const path = c.req.path;
	if (path.startsWith("/api/auth/") || path.includes("/webhooks/")) {
		return next();
	}
	if (c.req.header("authorization") || c.req.header("x-api-key")) {
		return next();
	}
	if (!SESSION_COOKIE.test(c.req.header("cookie") ?? "")) return next();

	const allowed = new Set<string>(
		[
			originOf(c.req.url),
			originOf(createAppConfig(c.env).frontendUrl),
			...(c.env.TRUSTED_ORIGINS ?? "")
				.split(",")
				.map((o) => originOf(o.trim())),
		].filter((o): o is string => o !== null),
	);

	// Browsers always send Origin on cross-site POSTs; fall back to Referer for
	// the rare same-origin request that omits it.
	const origin =
		c.req.header("origin") ?? originOf(c.req.header("referer")) ?? null;
	if (!origin || !allowed.has(origin)) {
		return c.json({ error: "Invalid request origin" }, 403);
	}
	return next();
};
