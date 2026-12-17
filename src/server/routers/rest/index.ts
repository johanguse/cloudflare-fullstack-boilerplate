import { Hono } from "hono";
import { getConfiguredSocialProviders } from "../../lib/social-auth";
import type { AppBindings } from "../../lib/types";
import { registerCreditRoutes } from "./credits";
import { registerInvoiceRoutes } from "./invoices";
import { registerWebhookRoutes } from "./webhooks";

export const restApiRouter = new Hono<AppBindings>();

restApiRouter.get("/health", (c) => {
	return c.json({
		status: "ok",
		environment: c.env.ENVIRONMENT,
		timestamp: new Date().toISOString(),
	});
});

// Public, non-sensitive: which social sign-in buttons the client should show.
restApiRouter.get("/auth/providers", (c) => {
	c.header("Cache-Control", "public, max-age=300");
	return c.json({ providers: getConfiguredSocialProviders(c.env) });
});

registerWebhookRoutes(restApiRouter);
registerInvoiceRoutes(restApiRouter);
registerCreditRoutes(restApiRouter);
