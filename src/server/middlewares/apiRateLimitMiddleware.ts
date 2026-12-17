import type { MiddlewareHandler } from "hono";
import { createAuthRateLimiter } from "../lib/auth-security";
import type { AppBindings } from "../lib/types";

/** Per-user (or per-IP when signed out) budget for tRPC mutations. */
export const TRPC_MUTATION_LIMIT = { window: 60, max: 60 } as const;

/**
 * Rate-limits tRPC mutations (POST /trpc/*) with the same D1-backed,
 * HMAC-keyed limiter Better Auth uses, so limits hold across isolates.
 * Queries (GET) are not limited.
 */
export const apiRateLimitMiddleware: MiddlewareHandler<AppBindings> = async (
	c,
	next,
) => {
	if (c.req.method !== "POST" || !c.env.BETTER_AUTH_SECRET) return next();
	const session = c.get("session" as never) as { userId?: string } | null;
	const subject = session?.userId
		? `user:${session.userId}`
		: `ip:${c.req.header("cf-connecting-ip") ?? "unknown"}`;
	const limiter = createAuthRateLimiter(c.env.DB, c.env.BETTER_AUTH_SECRET);
	const result = await limiter.consume(`trpc:${subject}`, TRPC_MUTATION_LIMIT);
	if (!result.allowed) {
		return c.json({ error: "Too many requests. Please slow down." }, 429, {
			"Retry-After": String(result.retryAfter),
		});
	}
	return next();
};
