/// <reference path="../../../worker-configuration.d.ts" />

import type { Session, User } from "better-auth";
import type { DBInstance } from "../db";
import type { BetterAuthInstance } from "./auth";

export interface StripeWebhookMessage {
	event: {
		id: string;
		type: string;
		created: number;
		data: { object: Record<string, unknown> };
	};
}

// Extend the generated Env with secrets (injected via .dev.vars / wrangler secret put)
// These are not in wrangler.jsonc vars, so wrangler types won't generate them.
export type AppEnv = Env & {
	APP_URL: string;
	BETTER_AUTH_SECRET: string;
	BETTER_AUTH_GOOGLE_CLIENT_ID: string;
	BETTER_AUTH_GOOGLE_CLIENT_SECRET: string;
	BETTER_AUTH_GITHUB_CLIENT_ID: string;
	BETTER_AUTH_GITHUB_CLIENT_SECRET: string;
	STRIPE_API_KEY: string;
	STRIPE_WEBHOOK_SECRET: string;
	// Optional in direct unit tests without a Queue binding (falls back inline).
	STRIPE_WEBHOOK_QUEUE?: Queue<StripeWebhookMessage>;
	// Cloudflare Turnstile server secret — when set, the captcha plugin verifies
	// tokens on sign-in/sign-up and email-sending routes. Required outside local dev.
	TURNSTILE_SECRET_KEY?: string;
	// NFSe (Brazilian fiscal invoicing) — optional. Leave unset to skip NFSe
	// generation entirely; Stripe billing works fully without it.
	FISCAL_NACIONAL_API_KEY?: string;
	FISCAL_NACIONAL_ENVIRONMENT: string;
	NFSE_WORKFLOW: Workflow;
	SENTRY_DSN?: string;
	CLOUDFLARE_ACCOUNT_ID?: string;
	CLOUDFLARE_API_TOKEN?: string;
	CLOUDFLARE_DATABASE_ID?: string;
	CLOUDFLARE_DATABASE_ID_LOCAL?: string;
	CLOUDFLARE_DATABASE_ID_STAGING?: string;
	CLOUDFLARE_DATABASE_ID_PRODUCTION?: string;
};

export interface AppBindings {
	Bindings: AppEnv;
	Variables: {
		user: User | null;
		session: Session | null;
		db: DBInstance;
		auth: BetterAuthInstance;
		isApiDomain?: boolean;
		executionCtx?: ExecutionContext;
	};
}

export interface CfGeoProperties {
	country?: string;
	city?: string;
	region?: string;
	timezone?: string;
	postalCode?: string;
	latitude?: string;
	longitude?: string;
	isEUCountry?: boolean;
}

export interface tRPCContext {
	env: AppEnv;
	db: DBInstance;
	session: Session | null;
	headers: Headers;
	geo?: CfGeoProperties;
}
