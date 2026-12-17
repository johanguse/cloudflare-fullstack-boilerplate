import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import {
	BILLING_CYCLES,
	type PaidPlanId,
	PLAN_CATALOG,
	PLAN_IDS,
} from "../../../shared/plans";
import { isEntitled } from "../../../shared/subscription-status";
import type { DBInstance } from "../../db";
import * as authSchema from "../../db/schema/auth";
import * as billingSchema from "../../db/schema/billing";
import { protectedProcedure, router } from "../../lib/trpc";
import type { AppEnv } from "../../lib/types";
import {
	getBillingService,
	getPlanPriceId,
	isLiveSubscriptionStatus,
	resolvePriceSelection,
} from "../../services/billing";
import { applyCompletedCheckoutSession } from "../../services/billing-fulfillment";
import { getBalance } from "../../services/credits";
import {
	applyPlanChange,
	cancelScheduledPlanChange,
	clearScheduledChange,
	PlanChangeError,
	previewPlanChange,
	releaseSchedule,
} from "../../services/plan-change";
import { getTrialEligibility, startTrial } from "../../services/trial";

const PAID_PLAN_IDS = PLAN_IDS.filter(
	(id): id is PaidPlanId => id !== "free",
) as [PaidPlanId, ...PaidPlanId[]];

const planSelectionInput = z.object({
	plan: z.enum(PAID_PLAN_IDS),
	billingCycle: z.enum(BILLING_CYCLES),
});

async function requireSubscription(ctx: {
	db: DBInstance;
	env: AppEnv;
	session: { userId: string };
}) {
	if (!ctx.env.STRIPE_API_KEY) {
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message: "Stripe is not configured",
		});
	}
	const sub = await ctx.db
		.select()
		.from(billingSchema.subscriptions)
		.where(eq(billingSchema.subscriptions.userId, ctx.session.userId))
		.get();
	if (!sub?.stripeSubscriptionId || !isLiveSubscriptionStatus(sub.status)) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: "No active subscription found",
		});
	}
	return {
		billing: getBillingService(ctx.env.STRIPE_API_KEY),
		sub: { ...sub, stripeSubscriptionId: sub.stripeSubscriptionId },
	};
}

async function withPlanChangeErrors<T>(run: () => Promise<T>): Promise<T> {
	try {
		return await run();
	} catch (err) {
		if (err instanceof PlanChangeError) {
			throw new TRPCError({
				code:
					err.code === "PLAN_UNAVAILABLE" ? "PRECONDITION_FAILED" : "CONFLICT",
				message: err.message,
			});
		}
		throw err;
	}
}

/** Only in-app dashboard paths; anything else returns to billing. */
function safeReturnPath(value: string | undefined): string {
	const fallback = "/dashboard/billing";
	if (!value?.startsWith("/dashboard") || value.includes("//")) {
		return fallback;
	}
	if (value.includes("\\") || /[?#\s]/.test(value)) return fallback;
	return value;
}

async function getOrCreateStripeCustomer(
	ctx: {
		db: typeof import("../../db").initDb extends (...args: never[]) => infer R
			? R
			: never;
		env: { STRIPE_API_KEY: string };
		session: { userId: string };
	},
	existingCustomerId?: string | null,
) {
	if (existingCustomerId) return existingCustomerId;
	const billing = getBillingService(ctx.env.STRIPE_API_KEY);
	const userRow = await ctx.db
		.select({ email: authSchema.user.email, name: authSchema.user.name })
		.from(authSchema.user)
		.where(eq(authSchema.user.id, ctx.session.userId))
		.get();

	const customer = await billing.createCustomer({
		email: userRow?.email ?? "",
		name: userRow?.name ?? "",
		userId: ctx.session.userId,
	});

	await ctx.db
		.insert(billingSchema.subscriptions)
		.values({
			id: nanoid(),
			userId: ctx.session.userId,
			stripeCustomerId: customer.id,
		})
		.onConflictDoUpdate({
			target: billingSchema.subscriptions.userId,
			set: { stripeCustomerId: customer.id, updatedAt: new Date() },
		});

	return customer.id;
}

export const billingRouter = router({
	getSubscription: protectedProcedure.query(async ({ ctx }) => {
		const [sub, balance] = await Promise.all([
			ctx.db
				.select()
				.from(billingSchema.subscriptions)
				.where(eq(billingSchema.subscriptions.userId, ctx.session.userId))
				.get(),
			getBalance(ctx.db, ctx.session.userId),
		]);

		return {
			plan: sub?.plan ?? "free",
			status: sub?.status ?? "inactive",
			entitled: sub ? isEntitled(sub) : false,
			// App-managed trial (no Stripe subscription behind it).
			isTrial: Boolean(sub?.status === "trialing" && !sub.stripeSubscriptionId),
			trialEndsAt: sub?.trialEndsAt ?? null,
			creditBalance: balance,
			currentPeriodEnd: sub?.currentPeriodEnd ?? null,
			cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
			stripeSubscriptionId: sub?.stripeSubscriptionId ?? null,
			billingCycle:
				resolvePriceSelection(ctx.env, sub?.stripePriceId)?.billingCycle ??
				null,
			scheduledPlan: sub?.scheduledPlan ?? null,
			scheduledBillingCycle: sub?.scheduledBillingCycle ?? null,
			scheduledChangeAt: sub?.scheduledChangeAt ?? null,
		};
	}),

	trialEligibility: protectedProcedure.query(({ ctx }) =>
		getTrialEligibility(ctx.db, ctx.session.userId),
	),

	startTrial: protectedProcedure.mutation(async ({ ctx }) => {
		const result = await startTrial(ctx.db, ctx.session.userId);
		if (!result.eligible) {
			throw new TRPCError({
				code: "PRECONDITION_FAILED",
				message:
					result.reason === "already_used"
						? "You've already used your free trial."
						: result.reason === "email_not_verified"
							? "Verify your email to start a trial."
							: "A free trial isn't available for this account.",
			});
		}
		return result;
	}),

	getBalance: protectedProcedure.query(async ({ ctx }) => {
		const balance = await getBalance(ctx.db, ctx.session.userId);
		return { balance };
	}),

	getHistory: protectedProcedure
		.input(
			z.object({
				limit: z.number().min(1).max(100).default(20),
				offset: z.number().min(0).default(0),
			}),
		)
		.query(async ({ ctx, input }) => {
			const rows = await ctx.db
				.select()
				.from(billingSchema.creditTransactions)
				.where(eq(billingSchema.creditTransactions.userId, ctx.session.userId))
				.orderBy(desc(billingSchema.creditTransactions.createdAt))
				.limit(input.limit)
				.offset(input.offset)
				.all();
			return rows;
		}),

	/** Plan catalog plus which billing cycles have a Stripe price configured. */
	listPlans: protectedProcedure.query(({ ctx }) =>
		PLAN_CATALOG.map((plan) => ({
			...plan,
			available:
				plan.id === "free"
					? { monthly: true, annual: true }
					: {
							monthly: Boolean(getPlanPriceId(ctx.env, plan.id, "monthly")),
							annual: Boolean(getPlanPriceId(ctx.env, plan.id, "annual")),
						},
		})),
	),

	createCheckoutSession: protectedProcedure
		.input(
			z.object({
				plan: z.enum(PAID_PLAN_IDS),
				billingCycle: z.enum(BILLING_CYCLES),
				// Optional marketing code (?promo=) applied up front.
				promotionCode: z.string().trim().max(64).optional(),
				// In-app path to come back to after checkout.
				returnTo: z.string().max(200).optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			if (!ctx.env.STRIPE_API_KEY) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "Stripe is not configured",
				});
			}

			// The server owns plan -> price resolution, so callers can't pass an
			// arbitrary (hidden/test/discounted) Stripe price id.
			const priceId = getPlanPriceId(ctx.env, input.plan, input.billingCycle);
			if (!priceId) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "This plan is not available for purchase",
				});
			}

			const sub = await ctx.db
				.select()
				.from(billingSchema.subscriptions)
				.where(eq(billingSchema.subscriptions.userId, ctx.session.userId))
				.get();

			// Block creating a second concurrent Stripe subscription — otherwise the
			// first subscription keeps billing orphaned after we overwrite the ID.
			// "Live" includes past_due/paused: those subscriptions still bill.
			if (sub?.stripeSubscriptionId && isLiveSubscriptionStatus(sub.status)) {
				throw new TRPCError({
					code: "CONFLICT",
					message:
						"You already have a subscription. Change plans from the billing page instead.",
				});
			}

			const customerId = await getOrCreateStripeCustomer(
				ctx,
				sub?.stripeCustomerId,
			);
			const billing = getBillingService(ctx.env.STRIPE_API_KEY);
			const discount = await billing.resolveCheckoutDiscount(
				input.promotionCode,
			);
			const origin = ctx.env.APP_URL ?? "http://localhost:5173";
			const returnPath = safeReturnPath(input.returnTo);
			const session = await billing.createCheckoutSession({
				customerId,
				priceId,
				mode: "subscription",
				successUrl: `${origin}${returnPath}?success=1&session_id={CHECKOUT_SESSION_ID}`,
				cancelUrl: `${origin}${returnPath}?canceled=1`,
				metadata: {
					userId: ctx.session.userId,
					kind: "subscription",
					plan: input.plan,
					billingCycle: input.billingCycle,
				},
				discount,
			});

			return { url: session.url, discountApplied: discount !== null };
		}),

	listCreditPackages: protectedProcedure.query(({ ctx }) =>
		ctx.db
			.select({
				id: billingSchema.creditPackages.id,
				name: billingSchema.creditPackages.name,
				credits: billingSchema.creditPackages.credits,
				priceInCents: billingSchema.creditPackages.priceInCents,
			})
			.from(billingSchema.creditPackages)
			.where(eq(billingSchema.creditPackages.isActive, true))
			.orderBy(asc(billingSchema.creditPackages.displayOrder))
			.all(),
	),

	createCreditCheckoutSession: protectedProcedure
		.input(z.object({ packageId: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			if (!ctx.env.STRIPE_API_KEY) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "Stripe is not configured",
				});
			}

			const pkg = await ctx.db
				.select()
				.from(billingSchema.creditPackages)
				.where(
					and(
						eq(billingSchema.creditPackages.id, input.packageId),
						eq(billingSchema.creditPackages.isActive, true),
					),
				)
				.get();
			if (!pkg) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Credit package not found",
				});
			}

			const sub = await ctx.db
				.select({
					stripeCustomerId: billingSchema.subscriptions.stripeCustomerId,
				})
				.from(billingSchema.subscriptions)
				.where(eq(billingSchema.subscriptions.userId, ctx.session.userId))
				.get();
			const customerId = await getOrCreateStripeCustomer(
				ctx,
				sub?.stripeCustomerId,
			);

			const billing = getBillingService(ctx.env.STRIPE_API_KEY);
			const origin = ctx.env.APP_URL ?? "http://localhost:5173";
			const session = await billing.createCheckoutSession({
				customerId,
				...(pkg.stripePriceId
					? { priceId: pkg.stripePriceId }
					: {
							priceData: {
								currency: "usd",
								product_data: { name: pkg.name },
								unit_amount: pkg.priceInCents,
							},
						}),
				mode: "payment",
				successUrl: `${origin}/dashboard/billing?success=1&session_id={CHECKOUT_SESSION_ID}`,
				cancelUrl: `${origin}/dashboard/billing?canceled=1`,
				metadata: {
					userId: ctx.session.userId,
					kind: "credits",
					packageId: pkg.id,
					packageName: pkg.name,
					credits: String(pkg.credits),
				},
			});

			return { url: session.url };
		}),

	/**
	 * Claim a completed Checkout Session right after Stripe redirects back,
	 * closing the redirect/webhook race so the UI reflects the new plan/credits
	 * immediately. Safe to race with `checkout.session.completed`.
	 */
	verifyCheckoutSession: protectedProcedure
		.input(z.object({ sessionId: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			if (!ctx.env.STRIPE_API_KEY) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "Stripe is not configured",
				});
			}

			const billing = getBillingService(ctx.env.STRIPE_API_KEY);
			const session = await billing.getCheckoutSession(input.sessionId);

			if (session.metadata?.userId !== ctx.session.userId) {
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Checkout session does not belong to this account",
				});
			}

			if (
				session.status !== "complete" ||
				(session.mode === "payment" && session.payment_status !== "paid")
			) {
				throw new TRPCError({
					code: "CONFLICT",
					message: "Checkout session is not complete",
				});
			}

			const result = await applyCompletedCheckoutSession({
				db: ctx.db,
				env: ctx.env,
				billing,
				session,
			});
			if (!result) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Unsupported checkout session",
				});
			}

			return {
				ok: true,
				mode: result.mode,
				plan: result.plan ?? null,
				creditsGranted: result.creditsGranted,
			};
		}),

	getPortalUrl: protectedProcedure.mutation(async ({ ctx }) => {
		if (!ctx.env.STRIPE_API_KEY) {
			throw new TRPCError({
				code: "PRECONDITION_FAILED",
				message: "Stripe is not configured",
			});
		}

		const billing = getBillingService(ctx.env.STRIPE_API_KEY);
		const sub = await ctx.db
			.select()
			.from(billingSchema.subscriptions)
			.where(eq(billingSchema.subscriptions.userId, ctx.session.userId))
			.get();

		if (!sub?.stripeCustomerId) {
			throw new TRPCError({
				code: "NOT_FOUND",
				message: "No billing account found",
			});
		}

		const origin = ctx.env.APP_URL ?? "http://localhost:5173";
		const session = await billing.createPortalSession({
			customerId: sub.stripeCustomerId,
			returnUrl: `${origin}/dashboard/billing`,
		});

		return { url: session.url };
	}),

	cancelSubscription: protectedProcedure.mutation(async ({ ctx }) => {
		if (!ctx.env.STRIPE_API_KEY) {
			throw new TRPCError({
				code: "PRECONDITION_FAILED",
				message: "Stripe is not configured",
			});
		}

		const billing = getBillingService(ctx.env.STRIPE_API_KEY);
		const sub = await ctx.db
			.select()
			.from(billingSchema.subscriptions)
			.where(eq(billingSchema.subscriptions.userId, ctx.session.userId))
			.get();

		if (!sub?.stripeSubscriptionId) {
			throw new TRPCError({
				code: "NOT_FOUND",
				message: "No active subscription found",
			});
		}

		// A pending downgrade schedule would otherwise keep the subscription
		// alive past the cancellation.
		await releaseSchedule(billing, sub.stripeScheduleId);
		await clearScheduledChange(ctx.db, ctx.session.userId);
		await billing.cancelSubscription(sub.stripeSubscriptionId);
		await ctx.db
			.update(billingSchema.subscriptions)
			.set({ cancelAtPeriodEnd: true, updatedAt: new Date() })
			.where(eq(billingSchema.subscriptions.userId, ctx.session.userId));

		return { success: true };
	}),

	/** Undo a pending cancellation (cancel_at_period_end). */
	reactivateSubscription: protectedProcedure.mutation(async ({ ctx }) => {
		const { billing, sub } = await requireSubscription(ctx);
		await billing.reactivateSubscription(sub.stripeSubscriptionId);
		await ctx.db
			.update(billingSchema.subscriptions)
			.set({ cancelAtPeriodEnd: false, updatedAt: new Date() })
			.where(eq(billingSchema.subscriptions.userId, ctx.session.userId));
		return { success: true };
	}),

	previewPlanChange: protectedProcedure
		.input(planSelectionInput)
		.query(async ({ ctx, input }) => {
			const { billing, sub } = await requireSubscription(ctx);
			return withPlanChangeErrors(() =>
				previewPlanChange({
					db: ctx.db,
					env: ctx.env,
					billing,
					sub,
					target: { plan: input.plan, billingCycle: input.billingCycle },
				}),
			);
		}),

	changePlan: protectedProcedure
		.input(planSelectionInput)
		.mutation(async ({ ctx, input }) => {
			const { billing, sub } = await requireSubscription(ctx);
			return withPlanChangeErrors(() =>
				applyPlanChange({
					db: ctx.db,
					env: ctx.env,
					billing,
					sub,
					target: { plan: input.plan, billingCycle: input.billingCycle },
				}),
			);
		}),

	/** Keep the current plan instead of the scheduled downgrade. */
	cancelScheduledChange: protectedProcedure.mutation(async ({ ctx }) => {
		const { billing, sub } = await requireSubscription(ctx);
		await cancelScheduledPlanChange({ db: ctx.db, billing, sub });
		return { success: true };
	}),
});
