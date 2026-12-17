import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { PLAN_CATALOG, type PlanId } from "../../../shared/plans";
import { user } from "./auth";

export const subscriptions = sqliteTable("subscriptions", {
	id: text("id").primaryKey(),
	userId: text("user_id")
		.notNull()
		.unique()
		.references(() => user.id, { onDelete: "cascade" }),
	stripeCustomerId: text("stripe_customer_id").notNull(),
	stripeSubscriptionId: text("stripe_subscription_id"),
	stripePriceId: text("stripe_price_id"),
	stripeProductId: text("stripe_product_id"),
	plan: text("plan", {
		enum: ["free", "starter", "professional", "business", "agency"],
	})
		.notNull()
		.default("free"),
	status: text("status", {
		enum: ["active", "inactive", "past_due", "canceled", "trialing", "paused"],
	})
		.notNull()
		.default("inactive"),
	currentPeriodStart: integer("current_period_start", { mode: "timestamp" }),
	currentPeriodEnd: integer("current_period_end", { mode: "timestamp" }),
	cancelAtPeriodEnd: integer("cancel_at_period_end", { mode: "boolean" })
		.notNull()
		.default(false),
	creditBalance: integer("credit_balance").notNull().default(0),
	// A downgrade / switch to monthly scheduled for the period end through a
	// Stripe Subscription Schedule. Cleared when it takes effect or is undone.
	scheduledPlan: text("scheduled_plan", {
		enum: ["free", "starter", "professional", "business", "agency"],
	}),
	scheduledBillingCycle: text("scheduled_billing_cycle", {
		enum: ["monthly", "annual"],
	}),
	scheduledChangeAt: integer("scheduled_change_at", { mode: "timestamp" }),
	stripeScheduleId: text("stripe_schedule_id"),
	// App-managed no-card trial (see TRIAL in shared/plans.ts). Kept after the
	// trial ends so each account can only trial once.
	trialStartedAt: integer("trial_started_at", { mode: "timestamp" }),
	trialEndsAt: integer("trial_ends_at", { mode: "timestamp" }),
	// Unix timestamp (seconds) of the newest applied Stripe subscription event.
	// Guards against out-of-order or stale webhook redeliveries reviving a
	// canceled subscription or overwriting a newer plan change.
	lastStripeEventCreated: integer("last_stripe_event_created")
		.notNull()
		.default(0),
	createdAt: integer("created_at", { mode: "timestamp" })
		.notNull()
		.$defaultFn(() => new Date()),
	updatedAt: integer("updated_at", { mode: "timestamp" })
		.notNull()
		.$defaultFn(() => new Date()),
});

export type Subscription = typeof subscriptions.$inferSelect;
export type NewSubscription = typeof subscriptions.$inferInsert;

export const creditTransactions = sqliteTable("credit_transactions", {
	id: text("id").primaryKey(),
	userId: text("user_id")
		.notNull()
		.references(() => user.id, { onDelete: "cascade" }),
	amount: integer("amount").notNull(),
	type: text("type", {
		enum: [
			"purchase",
			"subscription_grant",
			"usage",
			"refund",
			"adjustment",
			"referral",
		],
	}).notNull(),
	description: text("description").notNull(),
	stripePaymentIntentId: text("stripe_payment_intent_id"),
	// Optional business-level idempotency key (e.g. `sub_checkout:cs_...`,
	// `invoice_renewal:in_...`, `credit_checkout:cs_...`, `refund_pack:ch_...`)
	// so concurrent checkout verification and webhook deliveries never double-grant.
	idempotencyKey: text("idempotency_key").unique(),
	balanceAfter: integer("balance_after").notNull().default(0),
	createdAt: integer("created_at", { mode: "timestamp" })
		.notNull()
		.$defaultFn(() => new Date()),
});

export type CreditTransaction = typeof creditTransactions.$inferSelect;
export type NewCreditTransaction = typeof creditTransactions.$inferInsert;

export const creditPackages = sqliteTable("credit_packages", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	credits: integer("credits").notNull(),
	priceInCents: integer("price_in_cents").notNull(),
	stripePriceId: text("stripe_price_id"),
	isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
	displayOrder: integer("display_order").notNull().default(0),
	createdAt: integer("created_at", { mode: "timestamp" })
		.notNull()
		.$defaultFn(() => new Date()),
});

export type CreditPackage = typeof creditPackages.$inferSelect;
export type NewCreditPackage = typeof creditPackages.$inferInsert;

// Stripe webhook event audit & deduplication log.
// Tracks status across ingestion -> queue -> processing -> processed | failed
// so failed deliveries remain retryable (never silently swallowed as duplicates)
// while processed/in-flight events ignore redeliveries.
export const webhookEvents = sqliteTable("webhook_events", {
	id: text("id").primaryKey(), // Stripe event.id
	type: text("type").notNull(),
	stripeCreatedAt: integer("stripe_created_at", { mode: "timestamp" }),
	status: text("status", {
		enum: ["received", "queued", "processing", "processed", "failed"],
	})
		.notNull()
		.default("received"),
	attempts: integer("attempts").notNull().default(0),
	lastError: text("last_error"),
	processedAt: integer("processed_at", { mode: "timestamp" }),
	createdAt: integer("created_at", { mode: "timestamp" })
		.notNull()
		.$defaultFn(() => new Date()),
});

export type WebhookEvent = typeof webhookEvents.$inferSelect;
export type NewWebhookEvent = typeof webhookEvents.$inferInsert;

// Plans are defined once in src/shared/plans.ts (shared with the pricing UI).
export const plans = PLAN_CATALOG.map((p) => ({
	id: p.id,
	name: p.name,
	creditsPerMonth: p.creditsPerMonth,
	priceInCents: p.monthlyPriceInCents,
}));

export type { PlanId };
