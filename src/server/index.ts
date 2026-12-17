import * as Sentry from "@sentry/cloudflare";
import { sentry } from "@sentry/hono/cloudflare";
import { Hono } from "hono";
import { setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { prettyJSON } from "hono/pretty-json";
import { secureHeaders } from "hono/secure-headers";
import { timing } from "hono/timing";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import {
	isValidReferralSlug,
	normalizeReferralSlug,
	REFERRAL_COOKIE_MAX_AGE,
	REFERRAL_COOKIE_NAME,
} from "../shared/referral";
import { initDb } from "./db";
import { getSentryOptions } from "./lib/sentry";
import { trpcServer } from "./lib/trpc-http";
import type { AppBindings, StripeWebhookMessage } from "./lib/types";
import authMiddleware from "./middlewares/authMiddleware";
import corsMiddleware from "./middlewares/corsMiddleware";
import { csrfMiddleware } from "./middlewares/csrfMiddleware";
import sessionMiddleware from "./middlewares/sessionMiddleware";
import { appRouter } from "./routers";
import { restApiRouter } from "./routers/rest";
import { processStripeWebhookBatch } from "./routers/rest/webhooks";
import { runScheduledCleanup } from "./services/cron-cleanup";

const app = new Hono<AppBindings>({ strict: false });

app.use("*", sentry(app, getSentryOptions));

app.onError((err, c) => {
	console.error("Unhandled error:", err);

	const isHTTPException =
		err instanceof HTTPException ||
		(err &&
			typeof err === "object" &&
			"status" in err &&
			typeof (err as HTTPException).status === "number");

	if (isHTTPException) {
		const status = (err as HTTPException).status;
		return c.json(
			{ error: err.message ?? "HTTP Error" },
			status as ContentfulStatusCode,
		);
	}

	return c.json(
		{
			error: "Internal Server Error",
			message:
				c.env.ENVIRONMENT === "development"
					? err.message
					: "Something went wrong",
		},
		500,
	);
});

app.use("*", logger());
app.use("*", async (c, next) => {
	if (c.env.ENVIRONMENT !== "production") {
		return prettyJSON()(c, next);
	}
	return next();
});
app.use("*", authMiddleware);
app.use("*", corsMiddleware);
app.use("*", csrfMiddleware);
app.use("*", sessionMiddleware);
app.use("*", timing());
// Built per environment: local dev needs Vite's inline React-refresh preamble
// and the HMR websocket, which production must never allow.
function contentSecurityPolicy(isDevelopment: boolean) {
	return {
		defaultSrc: ["'self'"],
		// Turnstile + PostHog inject their own scripts.
		scriptSrc: [
			"'self'",
			"https://challenges.cloudflare.com",
			"https://*.posthog.com",
			"https://*.i.posthog.com",
			...(isDevelopment ? ["'unsafe-inline'"] : []),
		],
		// Tailwind/shadcn and the generated invoice HTML use inline styles.
		styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
		imgSrc: ["'self'", "data:", "https:"],
		fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
		connectSrc: [
			"'self'",
			"https://*.posthog.com",
			"https://*.i.posthog.com",
			"https://*.ingest.sentry.io",
			"https://*.sentry.io",
			"https://challenges.cloudflare.com",
			// CEP (postal code) lookups for Brazilian addresses.
			"https://viacep.com.br",
			...(isDevelopment ? ["ws:", "wss:"] : []),
		],
		frameSrc: ["https://challenges.cloudflare.com"],
		frameAncestors: ["'none'"],
		baseUri: ["'self'"],
		formAction: ["'self'"],
		objectSrc: ["'none'"],
	};
}
const prodSecureHeaders = secureHeaders({
	contentSecurityPolicy: contentSecurityPolicy(false),
});
const devSecureHeaders = secureHeaders({
	contentSecurityPolicy: contentSecurityPolicy(true),
});
app.use("*", (c, next) =>
	c.env.ENVIRONMENT === "development"
		? devSecureHeaders(c, next)
		: prodSecureHeaders(c, next),
);

// Detect API subdomain to route API-only requests
app.use("*", async (c, next) => {
	const rawHost = c.req.header("host") ?? "";
	const hostname = rawHost.split(":")[0]?.toLowerCase() ?? "";
	const isDev = rawHost.includes("localhost:8787");
	const isApiDomain =
		hostname.startsWith("api.") || hostname.startsWith("api-staging.") || isDev;
	c.set("isApiDomain", isApiDomain);
	return next();
});

// Auth (Better Auth) — only on app domain
app.use("/api/auth/*", async (c, next) => {
	if (c.get("isApiDomain") && !c.env.ENVIRONMENT?.includes("development")) {
		return c.json({ error: "Not available on API domain" }, 404);
	}
	return next();
});

app.on(["POST", "GET"], "/api/auth/*", async (c) => {
	const authInstance = c.get("auth");
	if (!authInstance) throw new Error("Auth instance not found");
	return authInstance.handler(c.req.raw);
});

// REST API
app.route("/api/v1", restApiRouter);

// tRPC — only on app domain
app.use("/trpc/*", async (c, next) => {
	if (c.get("isApiDomain") && c.env.ENVIRONMENT === "production") {
		return c.json({ error: "tRPC is not available on API domain" }, 404);
	}

	const cf = c.req.raw.cf as
		| {
				country?: string;
				city?: string;
				region?: string;
				timezone?: string;
				isEUCountry?: "1";
		  }
		| undefined;

	return trpcServer({
		router: appRouter,
		createContext: (_opts, ctx) => ({
			session: ctx.get("session"),
			db: ctx.get("db"),
			env: ctx.env,
			headers: ctx.req.raw.headers,
			geo: cf
				? {
						country: cf.country,
						city: cf.city,
						region: cf.region,
						timezone: cf.timezone,
						isEUCountry: cf.isEUCountry === "1",
					}
				: undefined,
		}),
	})(c, next);
});

// Referral links: `/r/:code` stamps a 30-day attribution cookie and forwards to
// signup. The cookie is read server-side at user creation (works for both email
// and OAuth signup) and is readable by the client so the register page can show
// the applied-referral hint.
app.get("/r/:code", (c) => {
	const code = normalizeReferralSlug(c.req.param("code"));
	if (isValidReferralSlug(code)) {
		setCookie(c, REFERRAL_COOKIE_NAME, code, {
			path: "/",
			maxAge: REFERRAL_COOKIE_MAX_AGE,
			sameSite: "Lax",
			httpOnly: false,
			secure: c.env.ENVIRONMENT !== "development",
		});
	}
	return c.redirect("/register");
});

// Root route
app.get("/", async (c) => {
	if (c.get("isApiDomain")) {
		return c.json({
			name: c.env.APP_NAME ?? "My SaaS API",
			version: "1.0.0",
			docs: "/api/v1/health",
		});
	}
	return c.env.ASSETS.fetch(c.req.raw);
});

// SPA fallback
app.notFound(async (c) => {
	if (c.get("isApiDomain")) {
		return c.json({ error: "Not Found" }, 404);
	}
	return c.env.ASSETS.fetch(c.req.raw);
});

// Cron handler — expired Better Auth verification + session rows
const scheduled = async (
	controller: ScheduledController,
	env: AppBindings["Bindings"],
	_ctx: ExecutionContext,
) => {
	console.log(`[CRON] ${controller.cron} at ${new Date().toISOString()}`);
	try {
		const db = initDb(env);
		await runScheduledCleanup(db);
	} catch (e) {
		console.error("[CRON] cleanup failed:", e);
	}
};

// Queue handler — processes verified Stripe webhook events asynchronously.
const queue = async (
	batch: MessageBatch<unknown>,
	env: AppBindings["Bindings"],
) => {
	if (batch.queue.includes("stripe-webhooks")) {
		await processStripeWebhookBatch(
			batch as MessageBatch<StripeWebhookMessage>,
			env,
		);
	}
};

export type AppType = typeof app;
export { NfseGenerationWorkflow } from "./workflows/nfse-generation";

const workerHandler: ExportedHandler<AppBindings["Bindings"]> = {
	// Reuse the instrumented fetch so withSentry does not wrap it twice.
	fetch: app.fetch,
	scheduled,
	queue,
};

export default Sentry.withSentry(getSentryOptions, workerHandler);
