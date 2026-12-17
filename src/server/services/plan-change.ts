import { eq } from "drizzle-orm";
import type Stripe from "stripe";
import {
	changesNow,
	classifyPlanChange,
	type PlanChangeKind,
	type PlanSelection,
} from "../../shared/plan-change";
import type { BillingCycle, PaidPlanId } from "../../shared/plans";
import type { DBInstance } from "../db";
import * as billingSchema from "../db/schema/billing";
import { getSubscriptionPeriod } from "../lib/stripe-webhook-utils";
import {
	type BillingService,
	getPlanPriceId,
	resolvePriceSelection,
	type StripePriceEnv,
} from "./billing";

export class PlanChangeError extends Error {
	constructor(
		readonly code:
			| "NO_SUBSCRIPTION"
			| "PLAN_UNAVAILABLE"
			| "UNKNOWN_CURRENT_PRICE",
		message: string,
	) {
		super(message);
	}
}

type SubscriptionRow = typeof billingSchema.subscriptions.$inferSelect;

interface PlanChangeContext {
	db: DBInstance;
	env: StripePriceEnv;
	billing: BillingService;
	sub: SubscriptionRow;
	target: { plan: PaidPlanId; billingCycle: BillingCycle };
}

async function loadContext({ env, billing, sub, target }: PlanChangeContext) {
	if (!sub.stripeSubscriptionId) {
		throw new PlanChangeError("NO_SUBSCRIPTION", "No subscription to change");
	}
	const targetPriceId = getPlanPriceId(env, target.plan, target.billingCycle);
	if (!targetPriceId) {
		throw new PlanChangeError(
			"PLAN_UNAVAILABLE",
			"This plan is not available for purchase",
		);
	}
	const subscription = await billing.getSubscription(sub.stripeSubscriptionId);
	const item = subscription.items.data[0];
	const current = resolvePriceSelection(env, item?.price.id);
	if (!item || !current) {
		throw new PlanChangeError(
			"UNKNOWN_CURRENT_PRICE",
			"Your current subscription price isn't one of the configured plans",
		);
	}
	const currentSelection: PlanSelection = {
		plan: current.planId,
		billingCycle: current.billingCycle,
	};
	const kind = classifyPlanChange(currentSelection, target);
	return { subscription, item, targetPriceId, kind, currentSelection };
}

/** What the customer will pay now (or when the change applies). */
export async function previewPlanChange(ctx: PlanChangeContext): Promise<{
	kind: PlanChangeKind;
	amountDueNow: number;
	currency: string;
	effectiveAt: Date | null;
}> {
	const { subscription, item, targetPriceId, kind } = await loadContext(ctx);
	const period = getSubscriptionPeriod(subscription);
	if (!changesNow(kind)) {
		return {
			kind,
			amountDueNow: 0,
			currency: item.price.currency,
			effectiveAt: kind === "same" ? null : period.end,
		};
	}
	const preview = await ctx.billing.stripe.invoices.createPreview({
		customer:
			typeof subscription.customer === "string"
				? subscription.customer
				: subscription.customer.id,
		subscription: subscription.id,
		subscription_details: {
			items: [{ id: item.id, price: targetPriceId }],
			proration_behavior: "always_invoice",
		},
	});
	return {
		kind,
		amountDueNow: preview.amount_due,
		currency: preview.currency,
		effectiveAt: new Date(),
	};
}

async function releaseSchedule(
	billing: BillingService,
	scheduleId: string | null | undefined,
) {
	if (!scheduleId) return;
	try {
		await billing.stripe.subscriptionSchedules.release(scheduleId);
	} catch (err) {
		// Already released/completed/canceled is fine.
		if ((err as { code?: string })?.code !== "resource_missing") {
			const status = (err as { raw?: { message?: string } })?.raw?.message;
			if (!status?.includes("released") && !status?.includes("canceled")) {
				throw err;
			}
		}
	}
}

async function clearScheduledChange(db: DBInstance, userId: string) {
	await db
		.update(billingSchema.subscriptions)
		.set({
			scheduledPlan: null,
			scheduledBillingCycle: null,
			scheduledChangeAt: null,
			stripeScheduleId: null,
			updatedAt: new Date(),
		})
		.where(eq(billingSchema.subscriptions.userId, userId));
}

/**
 * Apply a plan change:
 * - upgrades / monthly -> annual: charged now with proration. With
 *   `pending_if_incomplete`, Stripe only switches the plan once payment
 *   succeeds; the `customer.subscription.updated` webhook records it.
 * - downgrades / annual -> monthly: a two-phase Subscription Schedule switches
 *   at the period end, without proration.
 * - same plan: undoes a pending downgrade or cancellation.
 */
export async function applyPlanChange(ctx: PlanChangeContext): Promise<{
	kind: PlanChangeKind;
	status: "applied" | "pending_payment" | "scheduled" | "unchanged";
	effectiveAt: Date | null;
}> {
	const { db, billing, sub } = ctx;
	const { subscription, item, targetPriceId, kind } = await loadContext(ctx);

	if (kind === "same") {
		await releaseSchedule(billing, sub.stripeScheduleId);
		if (subscription.cancel_at_period_end) {
			await billing.reactivateSubscription(subscription.id);
			await db
				.update(billingSchema.subscriptions)
				.set({ cancelAtPeriodEnd: false, updatedAt: new Date() })
				.where(eq(billingSchema.subscriptions.userId, sub.userId));
		}
		await clearScheduledChange(db, sub.userId);
		return { kind, status: "unchanged", effectiveAt: null };
	}

	if (changesNow(kind)) {
		// A schedule would otherwise re-apply the old downgrade later.
		await releaseSchedule(billing, sub.stripeScheduleId);
		await clearScheduledChange(db, sub.userId);
		if (subscription.cancel_at_period_end) {
			// `pending_if_incomplete` can't be combined with this flag.
			await billing.reactivateSubscription(subscription.id);
		}
		const updated = await billing.stripe.subscriptions.update(subscription.id, {
			items: [{ id: item.id, price: targetPriceId }],
			proration_behavior: "always_invoice",
			payment_behavior: "pending_if_incomplete",
		});
		return {
			kind,
			status: updated.pending_update ? "pending_payment" : "applied",
			effectiveAt: new Date(),
		};
	}

	// Downgrade at period end via a schedule.
	const period = getSubscriptionPeriod(subscription);
	const scheduleId =
		(typeof subscription.schedule === "string"
			? subscription.schedule
			: subscription.schedule?.id) ??
		(
			await billing.stripe.subscriptionSchedules.create({
				from_subscription: subscription.id,
			})
		).id;
	const schedule =
		await billing.stripe.subscriptionSchedules.retrieve(scheduleId);
	const currentPhase = schedule.phases[0];
	await billing.stripe.subscriptionSchedules.update(scheduleId, {
		end_behavior: "release",
		phases: [
			{
				items: [{ price: item.price.id, quantity: item.quantity ?? 1 }],
				start_date: currentPhase?.start_date,
				end_date: currentPhase?.end_date,
				proration_behavior: "none",
			},
			{
				items: [{ price: targetPriceId, quantity: item.quantity ?? 1 }],
				proration_behavior: "none",
			},
		] as Stripe.SubscriptionScheduleUpdateParams.Phase[],
	});
	const effectiveAt = currentPhase?.end_date
		? new Date(currentPhase.end_date * 1000)
		: period.end;
	await db
		.update(billingSchema.subscriptions)
		.set({
			scheduledPlan: ctx.target.plan,
			scheduledBillingCycle: ctx.target.billingCycle,
			scheduledChangeAt: effectiveAt,
			stripeScheduleId: scheduleId,
			updatedAt: new Date(),
		})
		.where(eq(billingSchema.subscriptions.userId, sub.userId));
	return { kind, status: "scheduled", effectiveAt };
}

/** Undo a scheduled downgrade, keeping the current plan. */
export async function cancelScheduledPlanChange(params: {
	db: DBInstance;
	billing: BillingService;
	sub: SubscriptionRow;
}) {
	await releaseSchedule(params.billing, params.sub.stripeScheduleId);
	await clearScheduledChange(params.db, params.sub.userId);
}

export { clearScheduledChange, releaseSchedule };
