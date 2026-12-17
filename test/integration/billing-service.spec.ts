import {
	getBillingService,
	getPlanPriceId,
	mapStripeSubscriptionStatus,
	resolvePriceSelection,
} from "@server/services/billing";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	STRIPE_API_VERSION,
	signStripePayload,
	WEBHOOK_SECRET,
} from "../fixtures/stripe";

function mockStripeResponse(body: unknown) {
	const fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
		Response.json(body, { headers: { "request-id": "req_local_fixture" } }),
	);
	vi.stubGlobal("fetch", fetch);
	return fetch;
}

afterEach(() => vi.unstubAllGlobals());

describe("Stripe v23 billing requests", () => {
	it("creates hosted subscription checkout using the Endive API and dynamic payment methods", async () => {
		const fetch = mockStripeResponse({
			id: "cs_local",
			object: "checkout.session",
			url: "https://checkout.example.com/cs_local",
		});
		const billing = getBillingService("local-fixture-key");
		const checkout = await billing.createCheckoutSession({
			customerId: "cus_local",
			priceId: "price_local",
			mode: "subscription",
			successUrl: "https://example.com/billing?success=1",
			cancelUrl: "https://example.com/billing?canceled=1",
			metadata: { userId: "user_local" },
		});
		expect(checkout.url).toBe("https://checkout.example.com/cs_local");
		expect(fetch).toHaveBeenCalledTimes(1);
		const [url, init] = fetch.mock.calls[0];
		expect(String(url)).toBe("https://api.stripe.com/v1/checkout/sessions");
		expect(init?.method).toBe("POST");
		expect(new Headers(init?.headers).get("stripe-version")).toBe(
			STRIPE_API_VERSION,
		);
		const params = new URLSearchParams(String(init?.body));
		expect(params.get("mode")).toBe("subscription");
		expect(params.get("customer")).toBe("cus_local");
		expect(params.get("line_items[0][price]")).toBe("price_local");
		expect(params.get("line_items[0][quantity]")).toBe("1");
		expect(params.get("metadata[userId]")).toBe("user_local");
		expect(params.get("subscription_data[metadata][userId]")).toBe(
			"user_local",
		);
		expect(
			[...params.keys()].some((key) => key.startsWith("payment_method_types")),
		).toBe(false);
	});

	it("omits subscription_data for one-time payment checkouts", async () => {
		const fetch = mockStripeResponse({
			id: "cs_pack",
			object: "checkout.session",
			url: "https://checkout.example.com/cs_pack",
		});
		await getBillingService("local-fixture-key").createCheckoutSession({
			customerId: "cus_local",
			priceId: "price_pack",
			mode: "payment",
			successUrl: "https://example.com/billing?success=1",
			cancelUrl: "https://example.com/billing?canceled=1",
			metadata: { userId: "user_local", kind: "credits" },
		});
		const params = new URLSearchParams(String(fetch.mock.calls[0][1]?.body));
		expect(params.get("mode")).toBe("payment");
		expect(params.get("subscription_data[metadata][userId]")).toBeNull();
	});

	it("maps all Stripe subscription statuses faithfully", () => {
		expect(mapStripeSubscriptionStatus("active")).toBe("active");
		expect(mapStripeSubscriptionStatus("trialing")).toBe("trialing");
		expect(mapStripeSubscriptionStatus("past_due")).toBe("past_due");
		expect(mapStripeSubscriptionStatus("unpaid")).toBe("past_due");
		expect(mapStripeSubscriptionStatus("incomplete")).toBe("past_due");
		expect(mapStripeSubscriptionStatus("canceled")).toBe("canceled");
		expect(mapStripeSubscriptionStatus("paused")).toBe("paused");
		expect(mapStripeSubscriptionStatus("incomplete_expired")).toBe("inactive");
	});

	it("cancels a subscription immediately without proration on refund", async () => {
		const fetch = mockStripeResponse({ id: "sub_local", status: "canceled" });
		await getBillingService("local-fixture-key").cancelSubscriptionImmediately(
			"sub_local",
		);
		const [url, init] = fetch.mock.calls[0];
		expect(init?.method).toBe("DELETE");
		const parsed = new URL(String(url));
		expect(parsed.pathname).toBe("/v1/subscriptions/sub_local");
		expect(parsed.searchParams.get("prorate")).toBe("false");
		expect(parsed.searchParams.get("invoice_now")).toBe("false");
	});

	it("creates a portal session with the customer's return URL", async () => {
		const fetch = mockStripeResponse({
			id: "bps_local",
			url: "https://billing.example.com",
		});
		await getBillingService("local-fixture-key").createPortalSession({
			customerId: "cus_local",
			returnUrl: "https://example.com/billing",
		});
		const [url, init] = fetch.mock.calls[0];
		expect(String(url)).toBe(
			"https://api.stripe.com/v1/billing_portal/sessions",
		);
		const params = new URLSearchParams(String(init?.body));
		expect(params.get("customer")).toBe("cus_local");
		expect(params.get("return_url")).toBe("https://example.com/billing");
	});

	it.each([true, false])(
		"serializes cancel_at_period_end=%s",
		async (cancel) => {
			const fetch = mockStripeResponse({
				id: "sub_local",
				cancel_at_period_end: cancel,
			});
			const billing = getBillingService("local-fixture-key");
			if (cancel) await billing.cancelSubscription("sub_local");
			else await billing.reactivateSubscription("sub_local");
			const [url, init] = fetch.mock.calls[0];
			expect(String(url)).toBe(
				"https://api.stripe.com/v1/subscriptions/sub_local",
			);
			expect(
				new URLSearchParams(String(init?.body)).get("cancel_at_period_end"),
			).toBe(String(cancel));
		},
	);

	it("lists invoices for the requested customer", async () => {
		const fetch = mockStripeResponse({
			object: "list",
			data: [],
			has_more: false,
		});
		await getBillingService("local-fixture-key").listInvoices("cus_local", 5);
		const url = new URL(String(fetch.mock.calls[0][0]));
		expect(url.pathname).toBe("/v1/invoices");
		expect(url.searchParams.get("customer")).toBe("cus_local");
		expect(url.searchParams.get("limit")).toBe("5");
	});
});

describe("Stripe v23 webhook verification in Workers", () => {
	it.each(["2026-08-26.dahlia", STRIPE_API_VERSION])(
		"verifies signed %s snapshot events",
		async (apiVersion) => {
			const payload = JSON.stringify({
				id: "evt_local",
				object: "event",
				api_version: apiVersion,
				type: "customer.subscription.deleted",
				data: {
					object: { id: "sub_local", metadata: { userId: "user_local" } },
				},
			});
			const signature = await signStripePayload(payload);
			const event = await getBillingService(
				"local-fixture-key",
			).constructWebhookEvent(payload, signature, WEBHOOK_SECRET);
			expect(event.api_version).toBe(apiVersion);
			expect(event.type).toBe("customer.subscription.deleted");
			expect(event.data.object.id).toBe("sub_local");
		},
	);

	it("rejects modified payloads and expired signatures", async () => {
		const payload = JSON.stringify({
			id: "evt_local",
			type: "invoice.payment_succeeded",
		});
		const billing = getBillingService("local-fixture-key");
		const signature = await signStripePayload(payload);
		await expect(
			billing.constructWebhookEvent(`${payload} `, signature, WEBHOOK_SECRET),
		).rejects.toThrow();
		const expired = await signStripePayload(
			payload,
			Math.floor(Date.now() / 1000) - 600,
		);
		await expect(
			billing.constructWebhookEvent(payload, expired, WEBHOOK_SECRET),
		).rejects.toThrow();
	});
});

describe("plan price resolution and checkout discounts", () => {
	const env = {
		STRIPE_PRICE_STARTER: "price_starter_m",
		STRIPE_PRICE_STARTER_ANNUAL: " price_starter_y ",
		STRIPE_PRICE_PROFESSIONAL: "",
	};

	it("resolves plan + cycle to a configured price and back", () => {
		expect(getPlanPriceId(env, "starter", "monthly")).toBe("price_starter_m");
		expect(getPlanPriceId(env, "starter", "annual")).toBe("price_starter_y");
		expect(getPlanPriceId(env, "professional", "monthly")).toBeUndefined();
		expect(resolvePriceSelection(env, "price_starter_m")).toEqual({
			planId: "starter",
			billingCycle: "monthly",
		});
		expect(resolvePriceSelection(env, "price_unknown")).toBeUndefined();
	});

	it("prefers an active promotion code, then a coupon, else null", async () => {
		// The Stripe client binds fetch at construction: stub first.
		const billing = () => getBillingService("local-fixture-key");
		vi.stubGlobal(
			"fetch",
			vi.fn(async (url: RequestInfo | URL) =>
				String(url).includes("/v1/promotion_codes")
					? Response.json({ object: "list", data: [{ id: "promo_1" }] })
					: Response.json({}),
			),
		);
		expect(await billing().resolveCheckoutDiscount(" SAVE20 ")).toEqual({
			promotion_code: "promo_1",
		});

		vi.stubGlobal(
			"fetch",
			vi.fn(async (url: RequestInfo | URL) =>
				String(url).includes("/v1/promotion_codes")
					? Response.json({ object: "list", data: [] })
					: Response.json({ id: "COUPON1", object: "coupon", valid: true }),
			),
		);
		expect(await billing().resolveCheckoutDiscount("COUPON1")).toEqual({
			coupon: "COUPON1",
		});

		vi.stubGlobal(
			"fetch",
			vi.fn(async (url: RequestInfo | URL) =>
				String(url).includes("/v1/promotion_codes")
					? Response.json({ object: "list", data: [] })
					: Response.json(
							{
								error: {
									type: "invalid_request_error",
									code: "resource_missing",
								},
							},
							{ status: 404 },
						),
			),
		);
		expect(await billing().resolveCheckoutDiscount("NOPE")).toBeNull();
		expect(await billing().resolveCheckoutDiscount("  ")).toBeNull();
	});

	it("sends discounts instead of allow_promotion_codes when pre-applied", async () => {
		const fetch = mockStripeResponse({
			id: "cs_disc",
			object: "checkout.session",
			url: "https://checkout.example.com/cs_disc",
		});
		await getBillingService("local-fixture-key").createCheckoutSession({
			customerId: "cus_local",
			priceId: "price_local",
			mode: "subscription",
			successUrl: "https://example.com/billing?success=1",
			cancelUrl: "https://example.com/billing?canceled=1",
			discount: { promotion_code: "promo_1" },
		});
		const params = new URLSearchParams(String(fetch.mock.calls[0][1]?.body));
		expect(params.get("discounts[0][promotion_code]")).toBe("promo_1");
		expect(params.get("allow_promotion_codes")).toBeNull();
	});
});
