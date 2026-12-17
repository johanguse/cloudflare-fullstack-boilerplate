import type { AppBindings, AppEnv } from "@server/lib/types";
import { csrfMiddleware } from "@server/middlewares/csrfMiddleware";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";

const app = new Hono<AppBindings>();
app.use("*", csrfMiddleware);
app.all("*", (c) => c.json({ ok: true }));

const env = {
	ENVIRONMENT: "production",
	BETTER_AUTH_URL: "https://app.example.com",
	TRUSTED_ORIGINS: "https://admin.example.com",
} as AppEnv;
const cookie = "better-auth.session_token=abc";

function send(path: string, headers: Record<string, string>, method = "POST") {
	return app.request(
		`https://app.example.com${path}`,
		{ method, headers },
		env,
	);
}

describe("csrfMiddleware", () => {
	it("blocks cookie-authenticated mutations from foreign origins", async () => {
		const res = await send("/trpc/user.updateProfile", {
			cookie,
			origin: "https://evil.example",
		});
		expect(res.status).toBe(403);
	});

	it("blocks cookie-authenticated mutations without any origin", async () => {
		expect((await send("/trpc/x", { cookie })).status).toBe(403);
	});

	it("allows same-origin, frontend and trusted origins", async () => {
		for (const origin of [
			"https://app.example.com",
			"https://admin.example.com",
		]) {
			expect((await send("/trpc/x", { cookie, origin })).status).toBe(200);
		}
	});

	it("falls back to Referer when Origin is absent", async () => {
		const res = await send("/trpc/x", {
			cookie,
			referer: "https://app.example.com/dashboard",
		});
		expect(res.status).toBe(200);
	});

	it("exempts safe methods, cookieless calls, API keys, auth and webhooks", async () => {
		const foreign = { origin: "https://evil.example" };
		expect((await send("/trpc/x", { cookie, ...foreign }, "GET")).status).toBe(
			200,
		);
		expect((await send("/api/v1/x", foreign)).status).toBe(200);
		expect(
			(
				await send("/api/v1/x", {
					cookie,
					authorization: "Bearer k",
					...foreign,
				})
			).status,
		).toBe(200);
		expect(
			(await send("/api/auth/sign-in/email", { cookie, ...foreign })).status,
		).toBe(200);
		expect(
			(await send("/api/webhooks/stripe", { cookie, ...foreign })).status,
		).toBe(200);
	});
});
