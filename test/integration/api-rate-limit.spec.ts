import { applyD1Migrations, env } from "cloudflare:test";
import type { AppBindings } from "@server/lib/types";
import {
	apiRateLimitMiddleware,
	TRPC_MUTATION_LIMIT,
} from "@server/middlewares/apiRateLimitMiddleware";
import { Hono } from "hono";
import { beforeAll, describe, expect, it } from "vitest";

const bindings = env as unknown as {
	AUTH_TEST_DB: D1Database;
	AUTH_TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};

function app(userId: string) {
	const hono = new Hono<AppBindings>();
	hono.use("*", async (c, next) => {
		c.set("session" as never, { userId } as never);
		await next();
	});
	hono.use("*", apiRateLimitMiddleware);
	hono.all("*", (c) => c.json({ ok: true }));
	return hono;
}

const appEnv = {
	DB: bindings.AUTH_TEST_DB,
	BETTER_AUTH_SECRET: "test-secret-with-enough-entropy-0123456789",
} as never;

beforeAll(() =>
	applyD1Migrations(bindings.AUTH_TEST_DB, bindings.AUTH_TEST_MIGRATIONS),
);

describe("apiRateLimitMiddleware", () => {
	it("allows the budget, then returns 429 with Retry-After", async () => {
		const limited = app("u_rate");
		for (let i = 0; i < TRPC_MUTATION_LIMIT.max; i++) {
			const res = await limited.request("/trpc/x", { method: "POST" }, appEnv);
			expect(res.status).toBe(200);
		}
		const res = await limited.request("/trpc/x", { method: "POST" }, appEnv);
		expect(res.status).toBe(429);
		expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);

		// Other users have their own budget; queries are never limited.
		expect(
			(await app("u_other").request("/trpc/x", { method: "POST" }, appEnv))
				.status,
		).toBe(200);
		expect((await limited.request("/trpc/x", {}, appEnv)).status).toBe(200);
	});
});
