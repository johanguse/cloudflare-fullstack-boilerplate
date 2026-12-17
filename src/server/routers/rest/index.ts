import { Hono } from "hono";
import { getConfiguredSocialProviders } from "../../lib/social-auth";
import type { AppBindings } from "../../lib/types";
import { registerCreditRoutes } from "./credits";
import { registerInvoiceRoutes } from "./invoices";
import { registerWebhookRoutes } from "./webhooks";

export const restApiRouter = new Hono<AppBindings>();

// Liveness: the worker is up (no dependencies).
restApiRouter.get("/health/live", (c) => c.json({ status: "ok" }));

// Readiness: checks D1 with a trivial query; 503 when it fails.
restApiRouter.get("/health", async (c) => {
	const started = Date.now();
	let database: { ok: boolean; latencyMs: number; error?: string };
	try {
		await c.env.DB.prepare("SELECT 1").first();
		database = { ok: true, latencyMs: Date.now() - started };
	} catch (err) {
		console.error("[health] database check failed", err);
		database = {
			ok: false,
			latencyMs: Date.now() - started,
			error: "database unavailable",
		};
	}
	return c.json(
		{
			status: database.ok ? "ok" : "unhealthy",
			environment: c.env.ENVIRONMENT,
			timestamp: new Date().toISOString(),
			checks: { database },
		},
		database.ok ? 200 : 503,
	);
});

// Public, non-sensitive: which social sign-in buttons the client should show.
restApiRouter.get("/auth/providers", (c) => {
	c.header("Cache-Control", "public, max-age=300");
	return c.json({ providers: getConfiguredSocialProviders(c.env) });
});

registerWebhookRoutes(restApiRouter);
registerInvoiceRoutes(restApiRouter);
registerCreditRoutes(restApiRouter);
