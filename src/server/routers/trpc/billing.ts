import { TRPCError } from "@trpc/server";
import { and, desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import * as authSchema from "../../db/schema/auth";
import * as billingSchema from "../../db/schema/billing";
import { protectedProcedure, router } from "../../lib/trpc";
import {
	getAllowedPriceIds,
	getBillingService,
	isEntitledSubscriptionStatus,
	isLiveSubscriptionStatus,
} from "../../services/billing";
import { applyCompletedCheckoutSession } from "../../services/billing-fulfillment";
import { getBalance } from "../../services/credits";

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
			entitled: isEntitledSubscriptionStatus(sub?.status),
			creditBalance: balance,
			currentPeriodEnd: sub?.currentPeriodEnd ?? null,
			cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
			stripeSubscriptionId: sub?.stripeSubscriptionId ?? null,
		};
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

	createCheckoutSession: protectedProcedure
		.input(z.object({ priceId: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			if (!ctx.env.STRIPE_API_KEY) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "Stripe is not configured",
				});
			}

			// Only allow prices we actually sell. Without this, a caller could pass
			// any Stripe price id (hidden/test/discounted) and the webhook would
			// happily activate a plan for it.
			const allowedPriceIds = getAllowedPriceIds(ctx.env);
			if (!allowedPriceIds.has(input.priceId)) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Unknown plan price",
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
						"You already have an active subscription. Use the billing portal to change plans.",
				});
			}

			const customerId = await getOrCreateStripeCustomer(
				ctx,
				sub?.stripeCustomerId,
			);
			const billing = getBillingService(ctx.env.STRIPE_API_KEY);
			const origin = ctx.env.APP_URL ?? "http://localhost:5173";
			const session = await billing.createCheckoutSession({
				customerId,
				priceId: input.priceId,
				mode: "subscription",
				successUrl: `${origin}/dashboard/billing?success=1&session_id={CHECKOUT_SESSION_ID}`,
				cancelUrl: `${origin}/dashboard/billing?canceled=1`,
				metadata: { userId: ctx.session.userId, kind: "subscription" },
			});

			return { url: session.url };
		}),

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

		await billing.cancelSubscription(sub.stripeSubscriptionId);
		await ctx.db
			.update(billingSchema.subscriptions)
			.set({ cancelAtPeriodEnd: true, updatedAt: new Date() })
			.where(eq(billingSchema.subscriptions.userId, ctx.session.userId));

		return { success: true };
	}),
});
