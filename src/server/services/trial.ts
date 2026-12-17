import { and, eq, isNull, lt } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getPlan, TRIAL } from "../../shared/plans";
import { isLiveSubscriptionStatus } from "../../shared/subscription-status";
import type { DBInstance } from "../db";
import * as authSchema from "../db/schema/auth";
import * as billingSchema from "../db/schema/billing";
import { addCredits } from "./credits";

export type TrialIneligibleReason =
	| "disabled"
	| "email_not_verified"
	| "already_used"
	| "has_subscription";

export async function getTrialEligibility(
	db: DBInstance,
	userId: string,
): Promise<
	{ eligible: true } | { eligible: false; reason: TrialIneligibleReason }
> {
	if (!TRIAL.enabled) return { eligible: false, reason: "disabled" };
	const [user, sub] = await Promise.all([
		db
			.select({ emailVerified: authSchema.user.emailVerified })
			.from(authSchema.user)
			.where(eq(authSchema.user.id, userId))
			.get(),
		db
			.select()
			.from(billingSchema.subscriptions)
			.where(eq(billingSchema.subscriptions.userId, userId))
			.get(),
	]);
	if (!user?.emailVerified)
		return { eligible: false, reason: "email_not_verified" };
	if (sub?.trialStartedAt) return { eligible: false, reason: "already_used" };
	if (sub?.stripeSubscriptionId && isLiveSubscriptionStatus(sub.status)) {
		return { eligible: false, reason: "has_subscription" };
	}
	return { eligible: true };
}

/**
 * Start the no-card trial: the trial plan with "trialing" status and the
 * plan's monthly credits (granted once per account).
 */
export async function startTrial(db: DBInstance, userId: string) {
	const eligibility = await getTrialEligibility(db, userId);
	if (!eligibility.eligible) return eligibility;

	const plan = getPlan(TRIAL.plan);
	const now = new Date();
	const endsAt = new Date(now.getTime() + TRIAL.days * 86_400_000);
	const started = await db
		.insert(billingSchema.subscriptions)
		.values({
			id: nanoid(),
			userId,
			stripeCustomerId: "",
			plan: plan.id,
			status: "trialing",
			trialStartedAt: now,
			trialEndsAt: endsAt,
			currentPeriodStart: now,
			currentPeriodEnd: endsAt,
		})
		.onConflictDoUpdate({
			target: billingSchema.subscriptions.userId,
			set: {
				plan: plan.id,
				status: "trialing",
				trialStartedAt: now,
				trialEndsAt: endsAt,
				currentPeriodStart: now,
				currentPeriodEnd: endsAt,
				updatedAt: now,
			},
			// Re-check atomically so two concurrent starts can't both win.
			setWhere: isNull(billingSchema.subscriptions.trialStartedAt),
		})
		.returning({ id: billingSchema.subscriptions.id });
	if (started.length === 0) {
		return { eligible: false as const, reason: "already_used" as const };
	}

	await addCredits(
		db,
		userId,
		plan.creditsPerMonth,
		"subscription_grant",
		`${plan.name} trial credits`,
		undefined,
		`trial:${userId}`,
	);
	return { eligible: true as const, plan: plan.id, endsAt };
}

/** Move expired app-managed trials back to the free plan. */
export async function expireTrials(db: DBInstance, now = new Date()) {
	const expired = await db
		.update(billingSchema.subscriptions)
		.set({ plan: "free", status: "inactive", updatedAt: now })
		.where(
			and(
				eq(billingSchema.subscriptions.status, "trialing"),
				isNull(billingSchema.subscriptions.stripeSubscriptionId),
				lt(billingSchema.subscriptions.trialEndsAt, now),
			),
		)
		.returning({ userId: billingSchema.subscriptions.userId });
	if (expired.length > 0) {
		console.info(`[trial] expired ${expired.length} trial(s)`);
	}
	return expired.length;
}
