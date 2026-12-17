import { applyD1Migrations, env } from "cloudflare:test";
import { initDb } from "@server/db";
import * as userSchema from "@server/db/schema/auth";
import * as billingSchema from "@server/db/schema/billing";
import { getBillingService } from "@server/services/billing";
import {
	applyPlanChange,
	PlanChangeError,
	previewPlanChange,
} from "@server/services/plan-change";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const bindings = env as unknown as {
	AUTH_TEST_DB: D1Database;
	AUTH_TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = initDb({ DB: bindings.AUTH_TEST_DB } as never);
const priceEnv = {
	STRIPE_PRICE_STARTER: "price_starter_m",
	STRIPE_PRICE_PROFESSIONAL: "price_pro_m",
	STRIPE_PRICE_PROFESSIONAL_ANNUAL: "price_pro_y",
};

const PERIOD_START = 1_800_000_000;
const PERIOD_END = 1_802_592_000;

function stripeSubscription(priceId: string, extra: object = {}) {
	return {
		id: "sub_1",
		object: "subscription",
		customer: "cus_1",
		status: "active",
		cancel_at_period_end: false,
		schedule: null,
		items: {
			data: [
				{
					id: "si_1",
					quantity: 1,
					price: { id: priceId, currency: "usd" },
					current_period_start: PERIOD_START,
					current_period_end: PERIOD_END,
				},
			],
		},
		...extra,
	};
}

/** Route Stripe API calls by method + path; records request bodies. */
function mockStripe(
	routes: Record<string, (body: URLSearchParams) => unknown>,
) {
	const calls: Array<{ key: string; body: URLSearchParams }> = [];
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
			const path = new URL(String(url)).pathname;
			const key = `${init?.method ?? "GET"} ${path}`;
			const body = new URLSearchParams(String(init?.body ?? ""));
			calls.push({ key, body });
			const handler = routes[key];
			if (!handler) throw new Error(`Unexpected Stripe call: ${key}`);
			return Response.json(handler(body));
		}),
	);
	return calls;
}

async function seedSubscriber(userId: string, priceId: string) {
	const now = new Date();
	await db.insert(userSchema.user).values({
		id: userId,
		name: userId,
		email: `${userId}@example.com`,
		emailVerified: true,
		createdAt: now,
		updatedAt: now,
	} as typeof userSchema.user.$inferInsert);
	await db.insert(billingSchema.subscriptions).values({
		id: `s_${userId}`,
		userId,
		stripeCustomerId: "cus_1",
		stripeSubscriptionId: "sub_1",
		stripePriceId: priceId,
		plan: "starter",
		status: "active",
	});
	return db
		.select()
		.from(billingSchema.subscriptions)
		.where(eq(billingSchema.subscriptions.userId, userId))
		.get();
}

beforeAll(() =>
	applyD1Migrations(bindings.AUTH_TEST_DB, bindings.AUTH_TEST_MIGRATIONS),
);
afterEach(() => vi.unstubAllGlobals());

describe("plan change service", () => {
	it("charges upgrades now with pending_if_incomplete", async () => {
		const sub = await seedSubscriber("u_up", "price_starter_m");
		const calls = mockStripe({
			"GET /v1/subscriptions/sub_1": () =>
				stripeSubscription("price_starter_m"),
			"POST /v1/subscriptions/sub_1": () =>
				stripeSubscription("price_pro_m", { pending_update: null }),
		});
		const result = await applyPlanChange({
			db,
			env: priceEnv,
			billing: getBillingService("local-fixture-key"),
			// biome-ignore lint/style/noNonNullAssertion: seeded above
			sub: sub!,
			target: { plan: "professional", billingCycle: "monthly" },
		});
		expect(result).toMatchObject({ kind: "upgrade", status: "applied" });
		const update = calls.find((c) => c.key === "POST /v1/subscriptions/sub_1");
		expect(update?.body.get("items[0][price]")).toBe("price_pro_m");
		expect(update?.body.get("proration_behavior")).toBe("always_invoice");
		expect(update?.body.get("payment_behavior")).toBe("pending_if_incomplete");
	});

	it("previews the prorated amount for an upgrade", async () => {
		const sub = await seedSubscriber("u_preview", "price_starter_m");
		mockStripe({
			"GET /v1/subscriptions/sub_1": () =>
				stripeSubscription("price_starter_m"),
			"POST /v1/invoices/create_preview": () => ({
				object: "invoice",
				amount_due: 812,
				currency: "usd",
			}),
		});
		const preview = await previewPlanChange({
			db,
			env: priceEnv,
			billing: getBillingService("local-fixture-key"),
			// biome-ignore lint/style/noNonNullAssertion: seeded above
			sub: sub!,
			target: { plan: "professional", billingCycle: "annual" },
		});
		expect(preview).toMatchObject({
			kind: "upgrade",
			amountDueNow: 812,
			currency: "usd",
		});
	});

	it("schedules downgrades for the period end and records them", async () => {
		const sub = await seedSubscriber("u_down", "price_pro_m");
		const calls = mockStripe({
			"GET /v1/subscriptions/sub_1": () => stripeSubscription("price_pro_m"),
			"POST /v1/subscription_schedules": () => ({
				id: "sub_sched_1",
				object: "subscription_schedule",
			}),
			"GET /v1/subscription_schedules/sub_sched_1": () => ({
				id: "sub_sched_1",
				object: "subscription_schedule",
				phases: [{ start_date: PERIOD_START, end_date: PERIOD_END }],
			}),
			"POST /v1/subscription_schedules/sub_sched_1": () => ({
				id: "sub_sched_1",
				object: "subscription_schedule",
			}),
		});
		const result = await applyPlanChange({
			db,
			env: priceEnv,
			billing: getBillingService("local-fixture-key"),
			// biome-ignore lint/style/noNonNullAssertion: seeded above
			sub: sub!,
			target: { plan: "starter", billingCycle: "monthly" },
		});
		expect(result.status).toBe("scheduled");
		expect(result.effectiveAt?.getTime()).toBe(PERIOD_END * 1000);

		const update = calls.find(
			(c) => c.key === "POST /v1/subscription_schedules/sub_sched_1",
		);
		expect(update?.body.get("phases[0][items][0][price]")).toBe("price_pro_m");
		expect(update?.body.get("phases[1][items][0][price]")).toBe(
			"price_starter_m",
		);
		expect(update?.body.get("end_behavior")).toBe("release");

		const row = await db
			.select()
			.from(billingSchema.subscriptions)
			.where(eq(billingSchema.subscriptions.userId, "u_down"))
			.get();
		expect(row).toMatchObject({
			scheduledPlan: "starter",
			scheduledBillingCycle: "monthly",
			stripeScheduleId: "sub_sched_1",
		});
	});

	it("rejects plans without a configured price", async () => {
		const sub = await seedSubscriber("u_unavail", "price_starter_m");
		await expect(
			applyPlanChange({
				db,
				env: priceEnv,
				billing: getBillingService("local-fixture-key"),
				// biome-ignore lint/style/noNonNullAssertion: seeded above
				sub: sub!,
				target: { plan: "agency", billingCycle: "monthly" },
			}),
		).rejects.toBeInstanceOf(PlanChangeError);
	});
});
