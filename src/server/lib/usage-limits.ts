import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import type { BillingLimit } from "../../shared/billing-limits";
import { getPlan, type PlanId, planRank } from "../../shared/plans";
import { isEntitled } from "../../shared/subscription-status";
import * as billingSchema from "../db/schema/billing";
import { addCredits, deductCredits } from "../services/credits";
import { createAppConfig } from "./config";
import { t } from "./trpc";

/** Carries a BillingLimit to the error formatter (see lib/trpc.ts). */
export class BillingLimitError extends Error {
	constructor(readonly limit: BillingLimit) {
		super(limit.reason);
	}
}

function refuse(limit: BillingLimit, message: string): never {
	throw new TRPCError({
		code: limit.reason === "plan_required" ? "FORBIDDEN" : "PAYMENT_REQUIRED",
		message,
		cause: new BillingLimitError(limit),
	});
}

/**
 * Only users on `minPlan` or higher (with an entitled status) may call the
 * procedure. Usage: `protectedProcedure.use(requirePlan("professional"))`.
 */
export function requirePlan(minPlan: PlanId) {
	return t.middleware(async ({ ctx, next }) => {
		const userId = ctx.session?.userId;
		if (!userId) throw new TRPCError({ code: "UNAUTHORIZED" });
		const sub = await ctx.db
			.select({
				plan: billingSchema.subscriptions.plan,
				status: billingSchema.subscriptions.status,
				stripeSubscriptionId: billingSchema.subscriptions.stripeSubscriptionId,
				trialEndsAt: billingSchema.subscriptions.trialEndsAt,
			})
			.from(billingSchema.subscriptions)
			.where(eq(billingSchema.subscriptions.userId, userId))
			.get();
		const plan: PlanId = sub && isEntitled(sub) ? sub.plan : "free";
		if (planRank(plan) < planRank(minPlan)) {
			refuse(
				{ reason: "plan_required", requiredPlan: minPlan },
				`This feature requires the ${getPlan(minPlan).name} plan or higher.`,
			);
		}
		return next();
	});
}

/**
 * Charge `cost` credits before running the procedure; refund them if it
 * fails, so users only pay for work that completed.
 * Usage: `protectedProcedure.use(chargeCredits(5, "Report export"))`.
 */
export function chargeCredits(cost: number, description: string) {
	return t.middleware(async ({ ctx, next }) => {
		const userId = ctx.session?.userId;
		if (!userId) throw new TRPCError({ code: "UNAUTHORIZED" });
		const debit = await deductCredits(ctx.db, userId, cost, description, {
			env: ctx.env,
			config: createAppConfig(ctx.env),
		});
		if (!debit.success) {
			refuse(
				{
					reason: "insufficient_credits",
					required: cost,
					balance: debit.balanceAfter,
				},
				`This action needs ${cost} credits; you have ${debit.balanceAfter}.`,
			);
		}
		const result = await next();
		if (!result.ok) {
			await addCredits(
				ctx.db,
				userId,
				cost,
				"adjustment",
				`Refund: ${description}`,
			);
		}
		return result;
	});
}
