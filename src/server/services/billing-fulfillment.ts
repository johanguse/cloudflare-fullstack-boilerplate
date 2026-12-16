import { eq } from "drizzle-orm";
import type Stripe from "stripe";
import type { DBInstance } from "../db";
import * as billingSchema from "../db/schema/billing";
import type { AppEnv } from "../lib/types";
import {
	type BillingService,
	mapStripeSubscriptionStatus,
	resolvePlanByPriceId,
} from "./billing";
import { addCredits } from "./credits";
import { processReferralReward } from "./referral";

export interface CheckoutFulfillmentResult {
	mode: "subscription" | "payment";
	plan?: billingSchema.PlanId;
	creditsGranted: number;
}

/**
 * Shared idempotent fulfillment for a completed Stripe Checkout Session
 * (`checkout.session.completed` webhook AND `billing.verifyCheckoutSession`
 * return mutation). Both paths can race safely:
 * - subscription row uses `ON CONFLICT (user_id) DO UPDATE`
 * - credit grants carry a unique `idempotencyKey` per Checkout Session ID
 */
export async function applyCompletedCheckoutSession(params: {
	db: DBInstance;
	env: AppEnv;
	billing: BillingService;
	session: Stripe.Checkout.Session;
	eventCreated?: number;
	waitUntil?: (promise: Promise<unknown>) => void;
}): Promise<CheckoutFulfillmentResult | null> {
	const { db, env, billing, session, eventCreated, waitUntil } = params;
	const userId = session.metadata?.userId;
	if (!userId) return null;

	if (session.mode === "subscription" && session.subscription) {
		const subscriptionId =
			typeof session.subscription === "string"
				? session.subscription
				: session.subscription.id;
		const stripeSubscription = await billing.getSubscription(subscriptionId);
		const firstItem = stripeSubscription.items.data[0];
		const priceId = firstItem?.price?.id;
		const plan = resolvePlanByPriceId(env, priceId);
		const planId = plan?.id ?? "starter";
		const periodStart = firstItem?.current_period_start ?? 0;
		const periodEnd = firstItem?.current_period_end ?? 0;
		const customerId =
			typeof session.customer === "string"
				? session.customer
				: (session.customer?.id ?? "");
		const status = mapStripeSubscriptionStatus(stripeSubscription.status);
		const createdAt = eventCreated ?? Math.floor(Date.now() / 1000);

		await db
			.insert(billingSchema.subscriptions)
			.values({
				id: crypto.randomUUID(),
				userId,
				stripeCustomerId: customerId,
				stripeSubscriptionId: stripeSubscription.id,
				stripePriceId: priceId ?? null,
				plan: planId,
				status,
				currentPeriodStart: new Date(periodStart * 1000),
				currentPeriodEnd: new Date(periodEnd * 1000),
				cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end ?? false,
				lastStripeEventCreated: createdAt,
			})
			.onConflictDoUpdate({
				target: billingSchema.subscriptions.userId,
				set: {
					stripeCustomerId: customerId,
					stripeSubscriptionId: stripeSubscription.id,
					stripePriceId: priceId ?? null,
					plan: planId,
					status,
					currentPeriodStart: new Date(periodStart * 1000),
					currentPeriodEnd: new Date(periodEnd * 1000),
					cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end ?? false,
					lastStripeEventCreated: createdAt,
					updatedAt: new Date(),
				},
			});

		const creditsToGrant = plan?.creditsPerMonth ?? 200;
		await addCredits(
			db,
			userId,
			creditsToGrant,
			"subscription_grant",
			`${plan?.name ?? "Starter"} plan monthly credits`,
			undefined,
			`sub_checkout:${session.id}`,
		);

		const paymentIdentity = (
			session.customer_details?.email ??
			session.customer_email ??
			""
		)
			.trim()
			.toLowerCase();
		if (paymentIdentity) {
			const referralRun = processReferralReward(db, {
				referredUserId: userId,
				paymentIdentity,
				stripePaymentIntentId:
					typeof session.payment_intent === "string"
						? session.payment_intent
						: null,
			}).catch((err) =>
				console.error("[referral] reward processing failed", err),
			);
			if (waitUntil) {
				try {
					waitUntil(referralRun);
				} catch {
					// No execution context (tests).
				}
			}
		}

		return {
			mode: "subscription",
			plan: planId,
			creditsGranted: creditsToGrant,
		};
	}

	if (session.mode === "payment" && session.metadata?.kind === "credits") {
		let credits = Number(session.metadata?.credits);
		let packageName = session.metadata?.packageName ?? "Credit pack";

		if (
			(!Number.isInteger(credits) || credits <= 0) &&
			session.metadata?.packageId
		) {
			const pkg = await db
				.select()
				.from(billingSchema.creditPackages)
				.where(eq(billingSchema.creditPackages.id, session.metadata.packageId))
				.get();
			if (pkg) {
				credits = pkg.credits;
				packageName = pkg.name;
			}
		}

		if (!Number.isInteger(credits) || credits <= 0) return null;

		const paymentIntentId =
			typeof session.payment_intent === "string"
				? session.payment_intent
				: (session.payment_intent?.id ?? undefined);

		await addCredits(
			db,
			userId,
			credits,
			"purchase",
			`${packageName} (${credits} credits)`,
			paymentIntentId,
			`credit_checkout:${session.id}`,
		);

		return {
			mode: "payment",
			creditsGranted: credits,
		};
	}

	return null;
}
