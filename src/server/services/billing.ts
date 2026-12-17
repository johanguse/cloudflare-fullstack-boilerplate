import Stripe from "stripe";
import type { BillingCycle, PaidPlanId } from "../../shared/plans";
import { type PlanId, plans, type Subscription } from "../db/schema/billing";

export interface StripePriceEnv {
	STRIPE_PRICE_STARTER?: string;
	STRIPE_PRICE_STARTER_ANNUAL?: string;
	STRIPE_PRICE_PROFESSIONAL?: string;
	STRIPE_PRICE_PROFESSIONAL_ANNUAL?: string;
	STRIPE_PRICE_BUSINESS?: string;
	STRIPE_PRICE_BUSINESS_ANNUAL?: string;
	STRIPE_PRICE_AGENCY?: string;
	STRIPE_PRICE_AGENCY_ANNUAL?: string;
}

export function getPlanPriceMap(
	env: StripePriceEnv,
): Record<Exclude<PlanId, "free">, Array<string | undefined>> {
	return {
		starter: [env.STRIPE_PRICE_STARTER, env.STRIPE_PRICE_STARTER_ANNUAL],
		professional: [
			env.STRIPE_PRICE_PROFESSIONAL,
			env.STRIPE_PRICE_PROFESSIONAL_ANNUAL,
		],
		business: [env.STRIPE_PRICE_BUSINESS, env.STRIPE_PRICE_BUSINESS_ANNUAL],
		agency: [env.STRIPE_PRICE_AGENCY, env.STRIPE_PRICE_AGENCY_ANNUAL],
	};
}

/** The Stripe price for a plan + cycle, or undefined if not configured. */
export function getPlanPriceId(
	env: StripePriceEnv,
	planId: PaidPlanId,
	billingCycle: BillingCycle,
): string | undefined {
	const [monthly, annual] = getPlanPriceMap(env)[planId];
	return (billingCycle === "annual" ? annual : monthly)?.trim() || undefined;
}

/** Plan + cycle for a configured Stripe price (inverse of getPlanPriceId). */
export function resolvePriceSelection(
	env: StripePriceEnv,
	priceId?: string | null,
): { planId: PaidPlanId; billingCycle: BillingCycle } | undefined {
	if (!priceId) return undefined;
	for (const [planId, [monthly, annual]] of Object.entries(
		getPlanPriceMap(env),
	) as Array<[PaidPlanId, Array<string | undefined>]>) {
		if (monthly === priceId) return { planId, billingCycle: "monthly" };
		if (annual === priceId) return { planId, billingCycle: "annual" };
	}
	return undefined;
}

export function getAllowedPriceIds(env: StripePriceEnv): Set<string> {
	const map = getPlanPriceMap(env);
	return new Set(
		Object.values(map)
			.flat()
			.filter((p): p is string => Boolean(p)),
	);
}

export function resolvePlanByPriceId(
	env: StripePriceEnv,
	priceId?: string | null,
) {
	if (!priceId) return undefined;
	const map = getPlanPriceMap(env);
	return plans.find((p) => p.id !== "free" && map[p.id]?.includes(priceId));
}

/**
 * Map a Stripe subscription status into our local D1 enum without losing
 * `trialing`, `past_due`, `canceled`, or `paused`.
 */
export function mapStripeSubscriptionStatus(
	stripeStatus?: string | null,
): Subscription["status"] {
	switch (stripeStatus) {
		case "active":
			return "active";
		case "trialing":
			return "trialing";
		case "past_due":
		case "unpaid":
		case "incomplete":
			return "past_due";
		case "canceled":
			return "canceled";
		case "paused":
			return "paused";
		default:
			return "inactive";
	}
}

export {
	isEntitledSubscriptionStatus,
	isLiveSubscriptionStatus,
} from "../../shared/subscription-status";

function createStripeClient(secretKey: string): Stripe {
	return new Stripe(secretKey, {
		// Tracks whatever version ships with the installed `stripe` package —
		// a hardcoded literal breaks the build every time that package bumps
		// its bundled API version (the type is pinned 1:1 to it).
		apiVersion: Stripe.API_VERSION,
		httpClient: Stripe.createFetchHttpClient(),
	});
}

export function getBillingService(secretKey: string) {
	const stripe = createStripeClient(secretKey);

	return {
		stripe,

		async createCustomer(params: {
			email: string;
			name: string;
			userId: string;
		}) {
			return stripe.customers.create({
				email: params.email,
				name: params.name,
				metadata: { userId: params.userId },
			});
		},

		async createCheckoutSession(params: {
			customerId: string;
			priceId?: string;
			priceData?: Stripe.Checkout.SessionCreateParams.LineItem.PriceData;
			successUrl: string;
			cancelUrl: string;
			mode: "subscription" | "payment";
			metadata?: Record<string, string>;
			/** Pre-applied discount; otherwise the customer may enter a code. */
			discount?: Stripe.Checkout.SessionCreateParams.Discount | null;
		}) {
			const lineItem: Stripe.Checkout.SessionCreateParams.LineItem =
				params.priceId
					? { price: params.priceId, quantity: 1 }
					: { price_data: params.priceData, quantity: 1 };

			return stripe.checkout.sessions.create({
				customer: params.customerId,
				line_items: [lineItem],
				mode: params.mode,
				success_url: params.successUrl,
				cancel_url: params.cancelUrl,
				metadata: params.metadata,
				// Stripe does NOT automatically copy Checkout Session metadata onto
				// the created Subscription — pass it through `subscription_data` so
				// `customer.subscription.updated` / `deleted` carry `userId`.
				...(params.mode === "subscription" && params.metadata
					? { subscription_data: { metadata: params.metadata } }
					: {}),
				// Stripe rejects `discounts` together with `allow_promotion_codes`.
				...(params.discount
					? { discounts: [params.discount] }
					: { allow_promotion_codes: true }),
			});
		},

		/**
		 * Resolve a customer-facing code to a checkout discount: an active
		 * promotion code first, then a valid coupon id. Unknown codes resolve to
		 * null so checkout still works (the customer can enter a code there).
		 */
		async resolveCheckoutDiscount(
			code: string | null | undefined,
		): Promise<Stripe.Checkout.SessionCreateParams.Discount | null> {
			const trimmed = code?.trim();
			if (!trimmed) return null;
			try {
				const promos = await stripe.promotionCodes.list({
					code: trimmed,
					active: true,
					limit: 1,
				});
				const promo = promos.data[0];
				if (promo) return { promotion_code: promo.id };
			} catch (err) {
				console.warn("[billing] promotion code lookup failed", err);
			}
			try {
				const coupon = await stripe.coupons.retrieve(trimmed);
				if (coupon.valid) return { coupon: coupon.id };
			} catch {
				// Not a coupon id either.
			}
			return null;
		},

		async getCheckoutSession(sessionId: string) {
			return stripe.checkout.sessions.retrieve(sessionId);
		},

		async createPortalSession(params: {
			customerId: string;
			returnUrl: string;
		}) {
			return stripe.billingPortal.sessions.create({
				customer: params.customerId,
				return_url: params.returnUrl,
			});
		},

		async getSubscription(subscriptionId: string) {
			return stripe.subscriptions.retrieve(subscriptionId);
		},

		async cancelSubscription(subscriptionId: string) {
			return stripe.subscriptions.update(subscriptionId, {
				cancel_at_period_end: true,
			});
		},

		async cancelSubscriptionImmediately(subscriptionId: string) {
			return stripe.subscriptions.cancel(subscriptionId, {
				prorate: false,
				invoice_now: false,
			});
		},

		async reactivateSubscription(subscriptionId: string) {
			return stripe.subscriptions.update(subscriptionId, {
				cancel_at_period_end: false,
			});
		},

		async listInvoices(customerId: string, limit = 10) {
			return stripe.invoices.list({ customer: customerId, limit });
		},

		async constructWebhookEvent(
			payload: string,
			signature: string,
			webhookSecret: string,
		): Promise<Stripe.Event> {
			return stripe.webhooks.constructEventAsync(
				payload,
				signature,
				webhookSecret,
			);
		},
	};
}

export type BillingService = ReturnType<typeof getBillingService>;
