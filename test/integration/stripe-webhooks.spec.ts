import {
	createExecutionContext,
	waitOnExecutionContext,
} from "cloudflare:test";
import {
	creditTransactions,
	subscriptions,
	webhookEvents,
} from "@server/db/schema/billing";
import type {
	AppBindings,
	AppEnv,
	StripeWebhookMessage,
} from "@server/lib/types";
import {
	processStripeWebhookBatch,
	registerWebhookRoutes,
	STRIPE_RETRY_DELAY_SECONDS,
} from "@server/routers/rest/webhooks";
import { addCredits, clawbackCredits } from "@server/services/credits";
import {
	sendCheckoutAbandonedEmail,
	sendPaymentFailedEmail,
	sendRefundConfirmationEmail,
} from "@server/services/email";
import { createInvoiceFromStripe } from "@server/services/invoices";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	STRIPE_API_VERSION,
	signStripePayload,
	WEBHOOK_SECRET,
} from "../fixtures/stripe";

vi.mock("@server/services/credits", () => ({
	addCredits: vi.fn(async () => ({ applied: true, balanceAfter: 200 })),
	clawbackCredits: vi.fn(async () => ({
		applied: true,
		removed: 500,
		balanceAfter: 0,
	})),
}));
vi.mock("@server/services/invoices", () => ({
	createInvoiceFromStripe: vi.fn(async () => ({
		id: "invoice_local",
		number: "INV-001",
		amountTotal: 499,
		currency: "brl",
		customerEmail: null,
	})),
}));
vi.mock("@server/services/email", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@server/services/email")>();
	return {
		...actual,
		sendPaymentFailedEmail: vi.fn(async () => ({ ok: true })),
		sendCheckoutAbandonedEmail: vi.fn(async () => ({ ok: true })),
		sendRefundConfirmationEmail: vi.fn(async () => ({ ok: true })),
	};
});

interface FixtureOptions {
	webhookRowStatus?:
		| "received"
		| "queued"
		| "processing"
		| "processed"
		| "failed";
	subscriptionRow?: {
		userId: string;
		stripeCustomerId: string;
		stripeSubscriptionId: string | null;
		plan: string;
		status: string;
		lastStripeEventCreated: number;
	} | null;
	/** Simulates the guarded subscription UPDATE matching no rows (stale event). */
	subscriptionUpdateMatches?: boolean;
	creditPurchaseRow?: {
		id: string;
		userId: string;
		amount: number;
		description: string;
	} | null;
}

function createRouteFixture(opts: FixtureOptions = {}) {
	const inserted: Array<{ table: unknown; values: Record<string, unknown> }> =
		[];
	const updated: Array<{ table: unknown; values: Record<string, unknown> }> =
		[];
	const webhookStatuses = new Map<string, string>();
	if (opts.webhookRowStatus) {
		webhookStatuses.set("evt_local", opts.webhookRowStatus);
	}
	const subRow =
		opts.subscriptionRow === undefined
			? {
					userId: "user_local",
					stripeCustomerId: "cus_local",
					stripeSubscriptionId: "sub_local",
					plan: "starter",
					status: "active",
					lastStripeEventCreated: 1_700_000_000,
				}
			: opts.subscriptionRow;

	const db = {
		insert: (table: unknown) => ({
			values: (values: Record<string, unknown>) => {
				inserted.push({ table, values });
				const isWebhook = table === webhookEvents;
				const id = String(values.id ?? "");
				const existed = isWebhook && webhookStatuses.has(id);
				if (isWebhook && !existed) {
					webhookStatuses.set(id, String(values.status ?? "received"));
				}
				return {
					onConflictDoNothing: () => ({
						returning: async () => (existed ? [] : [{ id }]),
					}),
					onConflictDoUpdate: async () => {},
				};
			},
		}),
		update: (table: unknown) => ({
			set: (values: Record<string, unknown>) => {
				updated.push({ table, values });
				const isWebhook = table === webhookEvents;
				const nextStatus =
					typeof values.status === "string" ? values.status : undefined;
				return {
					where: () => {
						if (isWebhook && nextStatus) {
							const current = webhookStatuses.get("evt_local");
							if (nextStatus === "processing" && current === "processed") {
								return {
									returning: async () => [],
								};
							}
							webhookStatuses.set("evt_local", nextStatus);
						}
						if (
							table === subscriptions &&
							opts.subscriptionUpdateMatches === false
						) {
							return { returning: async () => [] };
						}
						return {
							returning: async () => [{ id: "evt_local" }],
						};
					},
				};
			},
		}),
		select: () => ({
			from: (table: unknown) => ({
				where: () => ({
					get: async () => {
						if (table === webhookEvents) {
							const status = webhookStatuses.get("evt_local");
							return status ? { status } : undefined;
						}
						if (table === creditTransactions) {
							return opts.creditPurchaseRow ?? undefined;
						}
						if (table === subscriptions) {
							return subRow ?? undefined;
						}
						return {
							email: "owner@example.com",
							name: "Owner",
							notifySubscriptionChanged: true,
							notifyPaymentReceipt: true,
							notifyInvoice: true,
						};
					},
				}),
			}),
		}),
	};

	const app = new Hono<AppBindings>();
	app.use("*", async (c, next) => {
		c.set("db", db as never);
		await next();
	});
	registerWebhookRoutes(app);
	return { app, db, inserted, updated, webhookStatuses };
}

const baseEnv = {
	ENVIRONMENT: "production",
	APP_URL: "https://app.example.com",
	APP_NAME: "Boilerplate",
	FROM_EMAIL: "no-reply@example.com",
	STRIPE_API_KEY: "local-fixture-key",
	STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
	STRIPE_PRICE_STARTER: "price_starter",
	STRIPE_PRICE_PROFESSIONAL: "price_pro",
} as AppEnv;

async function deliverRaw(
	app: Hono<AppBindings>,
	type: string,
	object: object,
	opts: {
		env?: Partial<AppEnv>;
		id?: string;
		created?: number;
		path?: string;
	} = {},
) {
	const payload = JSON.stringify({
		id: opts.id ?? "evt_local",
		object: "event",
		api_version: STRIPE_API_VERSION,
		created: opts.created ?? 1_800_000_000,
		type,
		data: { object },
	});
	const ctx = createExecutionContext();
	const response = await app.fetch(
		new Request(`https://example.com${opts.path ?? "/api/webhooks/stripe"}`, {
			method: "POST",
			headers: { "stripe-signature": await signStripePayload(payload) },
			body: payload,
		}),
		{ ...baseEnv, ...opts.env } as AppEnv,
		ctx,
	);
	await waitOnExecutionContext(ctx);
	return response;
}

async function deliver(
	app: Hono<AppBindings>,
	type: string,
	object: object,
	opts?: Parameters<typeof deliverRaw>[3],
) {
	const response = await deliverRaw(app, type, object, opts);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ received: true });
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => {
			throw new Error("Unexpected external request in webhook fixture");
		}),
	);
});
afterEach(() => vi.unstubAllGlobals());

describe("Stripe webhook ingress, dedup, and queue dispatch", () => {
	it("returns 503 when STRIPE_API_KEY or STRIPE_WEBHOOK_SECRET is missing", async () => {
		const { app } = createRouteFixture();
		const noKey = await deliverRaw(
			app,
			"checkout.session.completed",
			{},
			{ env: { STRIPE_API_KEY: "" } },
		);
		expect(noKey.status).toBe(503);

		const noSecret = await deliverRaw(
			app,
			"checkout.session.completed",
			{},
			{ env: { STRIPE_WEBHOOK_SECRET: "" } },
		);
		expect(noSecret.status).toBe(503);
	});

	it("enqueues onto STRIPE_WEBHOOK_QUEUE on thin ingress and deduplicates redeliveries", async () => {
		const { app, inserted } = createRouteFixture();
		const queued: StripeWebhookMessage[] = [];
		const queue = {
			send: async (msg: StripeWebhookMessage) => {
				queued.push(msg);
			},
		} as unknown as Queue<StripeWebhookMessage>;

		const first = await deliverRaw(
			app,
			"checkout.session.completed",
			{ id: "cs_q", mode: "subscription", metadata: { userId: "user_local" } },
			{ env: { STRIPE_WEBHOOK_QUEUE: queue }, path: "/webhooks/stripe" },
		);
		expect(first.status).toBe(200);
		expect(await first.json()).toEqual({ received: true, queued: true });
		expect(queued).toHaveLength(1);
		// No subscription write occurred inline.
		expect(inserted.some((w) => w.table === subscriptions)).toBe(false);

		const dup = await deliverRaw(
			app,
			"checkout.session.completed",
			{ id: "cs_q", mode: "subscription", metadata: { userId: "user_local" } },
			{ env: { STRIPE_WEBHOOK_QUEUE: queue }, path: "/webhooks/stripe" },
		);
		expect(dup.status).toBe(200);
		expect(await dup.json()).toEqual({ received: true, duplicate: true });
		expect(queued).toHaveLength(1);
	});

	it("allows retrying an event whose prior attempt ended in status=failed", async () => {
		const { app, webhookStatuses } = createRouteFixture({
			webhookRowStatus: "failed",
		});
		const queued: StripeWebhookMessage[] = [];
		const queue = {
			send: async (msg: StripeWebhookMessage) => {
				queued.push(msg);
			},
		} as unknown as Queue<StripeWebhookMessage>;

		const res = await deliverRaw(
			app,
			"invoice.payment_failed",
			{ id: "in_retry", customer: "cus_local" },
			{ env: { STRIPE_WEBHOOK_QUEUE: queue } },
		);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ received: true, queued: true });
		expect(queued).toHaveLength(1);
		expect(webhookStatuses.get("evt_local")).toBe("queued");
	});

	it("processStripeWebhookBatch acks on success and retries with 60s delay on error", async () => {
		const { db, webhookStatuses } = createRouteFixture();
		const acks: number[] = [];
		const retries: Array<{ delaySeconds?: number }> = [];

		const batch = {
			queue: "cf-boilerplate-stripe-webhooks",
			messages: [
				{
					id: "m1",
					timestamp: new Date(),
					attempts: 1,
					body: {
						event: {
							id: "evt_local",
							type: "checkout.session.completed",
							created: 1_800_000_000,
							data: {
								object: {
									id: "cs_fail",
									mode: "subscription",
									subscription: "sub_boom",
									customer: "cus_local",
									metadata: { userId: "user_local" },
								},
							},
						},
					},
					ack: () => acks.push(0),
					retry: (opts?: { delaySeconds?: number }) => retries.push(opts ?? {}),
				},
			],
			ackAll: () => {},
			retryAll: () => {},
		} as unknown as MessageBatch<StripeWebhookMessage>;

		// Fetch throws -> should retry with 60s delay and stay retryable.
		await processStripeWebhookBatch(batch, baseEnv, { db: db as never });
		expect(acks).toEqual([]);
		expect(retries).toEqual([{ delaySeconds: STRIPE_RETRY_DELAY_SECONDS }]);
		expect(webhookStatuses.get("evt_local")).toBe("queued");
	});
});

describe("Stripe subscription, credit pack, refund, and invoice webhook handlers", () => {
	it("reads subscription-item periods and grants idempotent checkout credits", async () => {
		const { app, inserted } = createRouteFixture();
		vi.stubGlobal(
			"fetch",
			vi.fn(async () =>
				Response.json({
					id: "sub_local",
					object: "subscription",
					status: "active",
					items: {
						data: [
							{
								price: { id: "price_starter" },
								current_period_start: 1_800_000_000,
								current_period_end: 1_802_592_000,
							},
						],
					},
				}),
			),
		);
		await deliver(app, "checkout.session.completed", {
			id: "cs_local",
			metadata: { userId: "user_local" },
			mode: "subscription",
			subscription: "sub_local",
			customer: "cus_local",
		});
		expect(
			inserted.find((write) => write.table === subscriptions)?.values,
		).toMatchObject({
			userId: "user_local",
			stripeSubscriptionId: "sub_local",
			plan: "starter",
			status: "active",
			currentPeriodEnd: new Date(1_802_592_000_000),
		});
		expect(addCredits).toHaveBeenCalledWith(
			expect.anything(),
			"user_local",
			200,
			"subscription_grant",
			expect.any(String),
			undefined,
			"sub_checkout:cs_local",
		);
	});

	it("does not guess a plan or grant credits for an unmapped price", async () => {
		const { app, inserted } = createRouteFixture();
		vi.stubGlobal(
			"fetch",
			vi.fn(async () =>
				Response.json({
					id: "sub_local",
					object: "subscription",
					status: "active",
					items: {
						data: [
							{
								price: { id: "price_unknown" },
								current_period_start: 1_800_000_000,
								current_period_end: 1_802_592_000,
							},
						],
					},
				}),
			),
		);
		await deliver(app, "checkout.session.completed", {
			id: "cs_unknown",
			metadata: { userId: "user_local" },
			mode: "subscription",
			subscription: "sub_local",
			customer: "cus_local",
		});
		expect(
			inserted.find((write) => write.table === subscriptions)?.values,
		).toMatchObject({ plan: "free", stripePriceId: "price_unknown" });
		expect(addCredits).not.toHaveBeenCalled();
	});

	it("grants purchased credits for one-time payment checkouts", async () => {
		const { app } = createRouteFixture();
		await deliver(app, "checkout.session.completed", {
			id: "cs_pack_1",
			mode: "payment",
			payment_intent: "pi_pack_1",
			metadata: {
				userId: "user_local",
				kind: "credits",
				packageName: "Growth Pack",
				credits: "500",
			},
		});
		expect(addCredits).toHaveBeenCalledWith(
			expect.anything(),
			"user_local",
			500,
			"purchase",
			"Growth Pack (500 credits)",
			"pi_pack_1",
			"credit_checkout:cs_pack_1",
		);
	});

	it("updates plan, price, and trialing/past_due status even without subscription.metadata.userId", async () => {
		const { app, updated } = createRouteFixture();
		await deliver(app, "customer.subscription.updated", {
			id: "sub_local",
			customer: "cus_local",
			metadata: {},
			status: "trialing",
			cancel_at_period_end: false,
			items: {
				data: [
					{
						price: { id: "price_pro" },
						current_period_end: 1_802_592_000,
					},
				],
			},
		});
		const subUpdate = updated.find((u) => u.table === subscriptions);
		expect(subUpdate?.values).toMatchObject({
			status: "trialing",
			plan: "professional",
			stripePriceId: "price_pro",
			currentPeriodEnd: new Date(1_802_592_000_000),
		});
	});

	it("ignores stale out-of-order customer.subscription.updated events", async () => {
		const { app, updated } = createRouteFixture({
			subscriptionRow: {
				userId: "user_local",
				stripeCustomerId: "cus_local",
				stripeSubscriptionId: "sub_local",
				plan: "free",
				status: "canceled",
				lastStripeEventCreated: 1_900_000_000,
			},
		});
		await deliver(
			app,
			"customer.subscription.updated",
			{
				id: "sub_local",
				status: "active",
				cancel_at_period_end: false,
				items: { data: [{ current_period_end: 1_802_592_000 }] },
			},
			{ created: 1_800_000_000 },
		);
		expect(updated.some((u) => u.table === subscriptions)).toBe(false);
	});

	it("downgrades a deleted subscription without relying on metadata.userId", async () => {
		const { app, updated } = createRouteFixture();
		await deliver(app, "customer.subscription.deleted", {
			id: "sub_local",
			customer: "cus_local",
			metadata: {},
		});
		const subUpdate = updated.find((u) => u.table === subscriptions);
		expect(subUpdate?.values).toMatchObject({
			plan: "free",
			status: "canceled",
			stripeSubscriptionId: null,
		});
	});

	it("marks subscription past_due and emails user on invoice.payment_failed", async () => {
		const { app, updated } = createRouteFixture();
		await deliver(app, "invoice.payment_failed", {
			id: "in_fail_1",
			customer: "cus_local",
			parent: {
				type: "subscription_details",
				subscription_details: { subscription: "sub_local" },
			},
		});
		const subUpdate = updated.find((u) => u.table === subscriptions);
		expect(subUpdate?.values).toMatchObject({ status: "past_due" });
		expect(sendPaymentFailedEmail).toHaveBeenCalledTimes(1);
	});

	it("ignores a stale invoice.payment_failed and does not email", async () => {
		const { app, updated } = createRouteFixture({
			subscriptionUpdateMatches: false,
		});
		await deliver(app, "invoice.payment_failed", {
			id: "in_fail_stale",
			customer: "cus_local",
			parent: {
				type: "subscription_details",
				subscription_details: { subscription: "sub_local" },
			},
		});
		const subUpdate = updated.find((u) => u.table === subscriptions);
		expect(subUpdate?.values).toMatchObject({
			status: "past_due",
			lastStripeEventCreated: 1_800_000_000,
		});
		expect(sendPaymentFailedEmail).not.toHaveBeenCalled();
	});

	it("emails a reminder for an abandoned subscription checkout", async () => {
		const { app } = createRouteFixture({ subscriptionRow: null });
		await deliver(app, "checkout.session.expired", {
			id: "cs_expired",
			mode: "subscription",
			metadata: { userId: "user_local", plan: "professional" },
		});
		expect(sendCheckoutAbandonedEmail).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			expect.objectContaining({ email: "owner@example.com" }),
			"professional",
			expect.anything(),
		);
	});

	it("skips the reminder when the user subscribed anyway", async () => {
		const { app } = createRouteFixture();
		await deliver(app, "checkout.session.expired", {
			id: "cs_expired_2",
			mode: "subscription",
			metadata: { userId: "user_local" },
		});
		expect(sendCheckoutAbandonedEmail).not.toHaveBeenCalled();
	});

	it("claws back refunded credit pack and sends refund confirmation email", async () => {
		const { app } = createRouteFixture({
			creditPurchaseRow: {
				id: "tx_1",
				userId: "user_local",
				amount: 500,
				description: "Growth Pack",
			},
		});
		await deliver(app, "charge.refunded", {
			id: "ch_pack_1",
			amount: 1000,
			amount_refunded: 1000,
			currency: "usd",
			payment_intent: "pi_pack_1",
			customer: "cus_local",
		});
		expect(clawbackCredits).toHaveBeenCalledWith(
			expect.anything(),
			"user_local",
			500,
			"Refund of Growth Pack",
			{
				stripePaymentIntentId: "pi_pack_1",
				idempotencyKey: "refund_pack:ch_pack_1",
			},
		);
		expect(sendRefundConfirmationEmail).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			expect.objectContaining({ email: "owner@example.com" }),
			expect.objectContaining({ amountCents: 1000, kind: "credit_pack" }),
		);
	});

	it("maps renewal invoice line pricing and grants idempotent renewal credits", async () => {
		const { app } = createRouteFixture({
			subscriptionRow: {
				userId: "user_local",
				stripeCustomerId: "cus_local",
				stripeSubscriptionId: null,
				plan: "starter",
				status: "active",
				lastStripeEventCreated: 0,
			},
		});
		await deliver(app, "invoice.payment_succeeded", {
			id: "in_local",
			customer: "cus_local",
			billing_reason: "subscription_cycle",
			amount_paid: 499,
			subtotal: 450,
			total: 499,
			total_excluding_tax: 450,
			currency: "brl",
			lines: {
				data: [
					{
						description: "Starter",
						quantity: 1,
						amount: 450,
						pricing: { unit_amount_decimal: "450" },
					},
				],
			},
		});
		expect(addCredits).toHaveBeenCalledWith(
			expect.anything(),
			"user_local",
			200,
			"subscription_grant",
			expect.any(String),
			undefined,
			"invoice_renewal:in_local",
		);
		expect(createInvoiceFromStripe).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				stripeInvoiceId: "in_local",
				amountTax: 49,
				amountTotal: 499,
				lines: [
					{ description: "Starter", quantity: 1, unitAmount: 450, total: 450 },
				],
			}),
		);
	});
});
