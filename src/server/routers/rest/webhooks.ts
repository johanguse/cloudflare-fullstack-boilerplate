import * as Sentry from "@sentry/cloudflare";
import { and, eq, lte, ne, sql } from "drizzle-orm";
import type { Context, Hono } from "hono";
import { nanoid } from "nanoid";
import type Stripe from "stripe";
import { type DBInstance, initDb } from "../../db";
import * as authSchema from "../../db/schema/auth";
import * as billingSchema from "../../db/schema/billing";
import { plans } from "../../db/schema/billing";
import * as invoiceSchema from "../../db/schema/invoices";
import * as nfseSchema from "../../db/schema/nfse";
import { getEmailT } from "../../emails/i18n";
import type { RefundEmailKind } from "../../emails/refund-confirmation";
import { createAppConfig } from "../../lib/config";
import {
	getInvoicePaidAt,
	getSubscriptionPeriod,
} from "../../lib/stripe-webhook-utils";
import type {
	AppBindings,
	AppEnv,
	StripeWebhookMessage,
} from "../../lib/types";
import {
	getBillingService,
	isLiveSubscriptionStatus,
	mapStripeSubscriptionStatus,
	resolvePlanByPriceId,
} from "../../services/billing";
import { applyCompletedCheckoutSession } from "../../services/billing-fulfillment";
import { addCredits, clawbackCredits } from "../../services/credits";
import { resolveForeignCurrencyAmount } from "../../services/currency-conversion";
import {
	sendCheckoutAbandonedEmail,
	sendInvoiceNotificationEmail,
	sendPaymentFailedEmail,
	sendPaymentReceiptEmail,
	sendRefundConfirmationEmail,
	sendSubscriptionChangedEmail,
} from "../../services/email";
import { createInvoiceFromStripe } from "../../services/invoices";
import { getNotificationPrefs } from "../../services/notification-prefs";
import { getUserLocale } from "../../services/user-locale";

export const STRIPE_QUEUE_MAX_RETRIES = 5;
export const STRIPE_RETRY_DELAY_SECONDS = 60;

const NO_SCHEDULED_CHANGE = {
	scheduledPlan: null,
	scheduledBillingCycle: null,
	scheduledChangeAt: null,
	stripeScheduleId: null,
} as const;

export type StripeEventLike = {
	id: string;
	type: string;
	created?: number;
	data: { object: Record<string, unknown> };
};

function stripeObjectId(value: unknown): string | null {
	if (typeof value === "string") return value;
	if (value && typeof value === "object" && "id" in value) {
		const id = (value as { id?: unknown }).id;
		return typeof id === "string" ? id : null;
	}
	return null;
}

/**
 * Resolve the subscription ID on an invoice across pre- and post-Basil shapes.
 */
function getInvoiceSubscriptionId(invoice: unknown): string | null {
	if (!invoice || typeof invoice !== "object") return null;
	const value = invoice as {
		subscription?: unknown;
		parent?: {
			type?: unknown;
			subscription_details?: { subscription?: unknown };
		} | null;
	};
	const legacy = stripeObjectId(value.subscription);
	if (legacy) return legacy;
	if (value.parent?.type !== "subscription_details") return null;
	return stripeObjectId(value.parent.subscription_details?.subscription);
}

/**
 * Resolve the local `subscriptions` row for a Stripe subscription event:
 * 1) `subscription.metadata?.userId`
 * 2) `stripeSubscriptionId`
 * 3) `stripeCustomerId`
 *
 * Relying on metadata alone silently drops Portal/API-created subscriptions and
 * checkouts where `subscription_data.metadata` was omitted.
 */
async function resolveSubscriptionUser(
	db: DBInstance,
	subscription: Stripe.Subscription,
): Promise<{
	userId: string;
	lastStripeEventCreated: number;
	status: billingSchema.Subscription["status"];
	plan: billingSchema.PlanId;
} | null> {
	const metaUserId = subscription.metadata?.userId;
	if (metaUserId) {
		const existing = await db
			.select({
				userId: billingSchema.subscriptions.userId,
				lastStripeEventCreated:
					billingSchema.subscriptions.lastStripeEventCreated,
				status: billingSchema.subscriptions.status,
				plan: billingSchema.subscriptions.plan,
			})
			.from(billingSchema.subscriptions)
			.where(eq(billingSchema.subscriptions.userId, metaUserId))
			.get();
		if (existing) return existing;
		return {
			userId: metaUserId,
			lastStripeEventCreated: 0,
			status: "inactive",
			plan: "free",
		};
	}

	if (subscription.id) {
		const bySub = await db
			.select({
				userId: billingSchema.subscriptions.userId,
				lastStripeEventCreated:
					billingSchema.subscriptions.lastStripeEventCreated,
				status: billingSchema.subscriptions.status,
				plan: billingSchema.subscriptions.plan,
			})
			.from(billingSchema.subscriptions)
			.where(
				eq(billingSchema.subscriptions.stripeSubscriptionId, subscription.id),
			)
			.get();
		if (bySub) return bySub;
	}

	const customerId = stripeObjectId(subscription.customer);
	if (customerId) {
		const byCustomer = await db
			.select({
				userId: billingSchema.subscriptions.userId,
				lastStripeEventCreated:
					billingSchema.subscriptions.lastStripeEventCreated,
				status: billingSchema.subscriptions.status,
				plan: billingSchema.subscriptions.plan,
			})
			.from(billingSchema.subscriptions)
			.where(eq(billingSchema.subscriptions.stripeCustomerId, customerId))
			.get();
		if (byCustomer) return byCustomer;
	}

	return null;
}

function scheduleBackground(
	task: Promise<unknown>,
	waitUntil?: (promise: Promise<unknown>) => void,
) {
	if (waitUntil) {
		try {
			waitUntil(task);
			return;
		} catch {
			// No execution context (tests).
		}
	}
	void task;
}

/**
 * Process one verified Stripe event with `webhook_events` state tracking:
 * - transitions to `processing` only when `status != 'processed'`
 * - marks `processed` ONLY after domain mutations finish
 * - marks `queued` (when queue retry follows) or `failed` on error so Stripe
 *   or queue retries are never silently swallowed as duplicates.
 */
export async function processStripeWebhookEvent(params: {
	db: DBInstance;
	env: AppEnv;
	event: StripeEventLike;
	waitUntil?: (promise: Promise<unknown>) => void;
	willRetry?: boolean;
}): Promise<"processed" | "duplicate"> {
	const { db, env, event, waitUntil, willRetry = false } = params;
	const eventCreated = event.created ?? Math.floor(Date.now() / 1000);

	await db
		.insert(billingSchema.webhookEvents)
		.values({
			id: event.id,
			type: event.type,
			stripeCreatedAt: new Date(eventCreated * 1000),
			status: "received",
		})
		.onConflictDoNothing();

	const claimed = await db
		.update(billingSchema.webhookEvents)
		.set({
			status: "processing",
			attempts: sql`${billingSchema.webhookEvents.attempts} + 1`,
			lastError: null,
		})
		.where(
			and(
				eq(billingSchema.webhookEvents.id, event.id),
				ne(billingSchema.webhookEvents.status, "processed"),
			),
		)
		.returning({ id: billingSchema.webhookEvents.id });

	if (claimed.length === 0) {
		return "duplicate";
	}

	const billing = getBillingService(env.STRIPE_API_KEY);

	try {
		switch (event.type) {
			case "checkout.session.completed": {
				const session = event.data.object as unknown as Stripe.Checkout.Session;
				await applyCompletedCheckoutSession({
					db,
					env,
					billing,
					session,
					eventCreated,
					waitUntil,
				});
				break;
			}

			case "checkout.session.expired": {
				const session = event.data.object as unknown as Stripe.Checkout.Session;
				const userId = session.metadata?.userId;
				if (!userId) break;

				if (session.mode === "subscription") {
					const sub = await db
						.select({ status: billingSchema.subscriptions.status })
						.from(billingSchema.subscriptions)
						.where(eq(billingSchema.subscriptions.userId, userId))
						.get();
					if (sub && isLiveSubscriptionStatus(sub.status)) {
						// User completed a subscription in another tab before expiry.
						break;
					}
				}
				console.info(
					`[stripe] Checkout session expired (${session.mode}) for user ${userId}: ${session.id}`,
				);
				// Nudge abandoned subscription checkouts once (event dedup makes
				// redeliveries no-ops). Respects the subscription email preference.
				if (session.mode === "subscription") {
					const abandonedPlan = session.metadata?.plan;
					scheduleBackground(
						(async () => {
							try {
								const [prefs, owner, locale] = await Promise.all([
									getNotificationPrefs(db, userId),
									db
										.select({
											email: authSchema.user.email,
											name: authSchema.user.name,
										})
										.from(authSchema.user)
										.where(eq(authSchema.user.id, userId))
										.get(),
									getUserLocale(db, userId),
								]);
								if (!prefs.notifySubscriptionChanged || !owner?.email) return;
								await sendCheckoutAbandonedEmail(
									env,
									createAppConfig(env),
									{ email: owner.email, name: owner.name },
									abandonedPlan,
									locale,
								);
							} catch (err) {
								console.error("[email] checkout.session.expired", err);
							}
						})(),
					);
				}
				break;
			}

			case "customer.subscription.updated": {
				const subscription = event.data
					.object as unknown as Stripe.Subscription;
				const resolved = await resolveSubscriptionUser(db, subscription);
				if (!resolved) break;

				// Stale/out-of-order guard: never let an older event overwrite a newer
				// state or revive a subscription that was already canceled.
				if (
					resolved.lastStripeEventCreated > eventCreated ||
					(resolved.status === "canceled" &&
						subscription.status !== "canceled" &&
						resolved.lastStripeEventCreated >= eventCreated)
				) {
					console.warn(
						`[stripe] Ignoring stale subscription.updated (${event.id}) for user ${resolved.userId}`,
					);
					break;
				}

				const firstItem = subscription.items?.data?.[0];
				const priceId = firstItem?.price?.id;
				const matchedPlan = resolvePlanByPriceId(env, priceId);
				const mappedStatus = mapStripeSubscriptionStatus(subscription.status);
				const period = getSubscriptionPeriod(subscription);

				await db
					.update(billingSchema.subscriptions)
					.set({
						status: mappedStatus,
						...(matchedPlan ? { plan: matchedPlan.id } : {}),
						...(priceId ? { stripePriceId: priceId } : {}),
						cancelAtPeriodEnd: subscription.cancel_at_period_end ?? false,
						// No schedule on the Stripe side means a scheduled downgrade
						// was applied (schedule released) or undone elsewhere.
						...(subscription.schedule ? {} : NO_SCHEDULED_CHANGE),
						...(period.start ? { currentPeriodStart: period.start } : {}),
						...(period.end ? { currentPeriodEnd: period.end } : {}),
						lastStripeEventCreated: eventCreated,
						updatedAt: new Date(),
					})
					.where(
						and(
							eq(billingSchema.subscriptions.userId, resolved.userId),
							lte(
								billingSchema.subscriptions.lastStripeEventCreated,
								eventCreated,
							),
						),
					);

				scheduleBackground(
					(async () => {
						try {
							const appCfg = createAppConfig(env);
							const [prefs, owner, locale] = await Promise.all([
								getNotificationPrefs(db, resolved.userId),
								db
									.select({
										email: authSchema.user.email,
										name: authSchema.user.name,
									})
									.from(authSchema.user)
									.where(eq(authSchema.user.id, resolved.userId))
									.get(),
								getUserLocale(db, resolved.userId),
							]);
							if (owner?.email && prefs.notifySubscriptionChanged) {
								const t = getEmailT(locale);
								const msg = subscription.cancel_at_period_end
									? t.subscriptionChanged.cancelAtPeriodEnd
									: t.subscriptionChanged.statusChanged(subscription.status);
								await sendSubscriptionChangedEmail(
									env,
									appCfg,
									{ email: owner.email, name: owner.name },
									msg,
									locale,
								);
							}
						} catch (e) {
							console.error("[email] subscription.updated", e);
						}
					})(),
					waitUntil,
				);
				break;
			}

			case "customer.subscription.deleted": {
				const subscription = event.data
					.object as unknown as Stripe.Subscription;
				const resolved = await resolveSubscriptionUser(db, subscription);
				if (!resolved) break;

				await db
					.update(billingSchema.subscriptions)
					.set({
						plan: "free",
						status: "canceled",
						stripeSubscriptionId: null,
						stripePriceId: null,
						cancelAtPeriodEnd: false,
						...NO_SCHEDULED_CHANGE,
						lastStripeEventCreated: eventCreated,
						updatedAt: new Date(),
					})
					.where(
						and(
							eq(billingSchema.subscriptions.userId, resolved.userId),
							lte(
								billingSchema.subscriptions.lastStripeEventCreated,
								eventCreated,
							),
						),
					);

				scheduleBackground(
					(async () => {
						try {
							const appCfg = createAppConfig(env);
							const [prefs, owner, locale] = await Promise.all([
								getNotificationPrefs(db, resolved.userId),
								db
									.select({
										email: authSchema.user.email,
										name: authSchema.user.name,
									})
									.from(authSchema.user)
									.where(eq(authSchema.user.id, resolved.userId))
									.get(),
								getUserLocale(db, resolved.userId),
							]);
							if (owner?.email && prefs.notifySubscriptionChanged) {
								const t = getEmailT(locale);
								await sendSubscriptionChangedEmail(
									env,
									appCfg,
									{ email: owner.email, name: owner.name },
									t.subscriptionChanged.deleted,
									locale,
								);
							}
						} catch (e) {
							console.error("[email] subscription.deleted", e);
						}
					})(),
					waitUntil,
				);
				break;
			}

			case "invoice.payment_succeeded": {
				const stripeInvoice = event.data.object as unknown as Stripe.Invoice;
				const customerId = stripeObjectId(stripeInvoice.customer);
				if (!customerId) break;

				const sub = await db
					.select()
					.from(billingSchema.subscriptions)
					.where(eq(billingSchema.subscriptions.stripeCustomerId, customerId))
					.get();

				if (sub) {
					// Grant renewal credits for subscription cycles (idempotent per invoice)
					if (stripeInvoice.billing_reason === "subscription_cycle") {
						const plan = plans.find((p) => p.id === sub.plan);
						if (plan) {
							await addCredits(
								db,
								sub.userId,
								plan.creditsPerMonth,
								"subscription_grant",
								`${plan.name} plan renewal credits`,
								undefined,
								`invoice_renewal:${stripeInvoice.id}`,
							);
						}
					}

					// Resolve foreign currency data via adaptive pricing presentment details
					let foreignCurrencyCode: string | null = null;
					let foreignCurrencyAmount: number | null = null;
					let customerCountryIso2: string | null = null;
					if (sub.stripeSubscriptionId) {
						const stripeSub = await billing.stripe.subscriptions.retrieve(
							sub.stripeSubscriptionId,
						);
						const presentmentCurrency =
							stripeSub.presentment_details?.presentment_currency;
						if (presentmentCurrency && presentmentCurrency !== "brl") {
							const result = await resolveForeignCurrencyAmount({
								presentmentCurrency,
								amountBrl: stripeInvoice.amount_paid,
								stripeInvoiceId: stripeInvoice.id,
								stripe: billing.stripe,
							});
							foreignCurrencyCode = result.foreignCurrencyCode;
							foreignCurrencyAmount = result.foreignCurrencyAmount;
							customerCountryIso2 = result.customerCountryIso2;
						}
					}

					const stripeInvoiceId = stripeInvoice.id;
					if (stripeInvoiceId) {
						const lines: Array<{
							description: string;
							quantity: number;
							unitAmount: number;
							total: number;
						}> = [];

						for (const line of stripeInvoice.lines?.data ?? []) {
							lines.push({
								description: line.description ?? "Service",
								quantity: line.quantity ?? 1,
								unitAmount: Number(line.pricing?.unit_amount_decimal) || 0,
								total: line.amount,
							});
						}

						const amountTax =
							stripeInvoice.total_excluding_tax != null
								? stripeInvoice.total - stripeInvoice.total_excluding_tax
								: 0;

						const invoice = await createInvoiceFromStripe(db, {
							stripeInvoiceId,
							userId: sub.userId,
							amountSubtotal: stripeInvoice.subtotal,
							amountTax,
							amountTotal: stripeInvoice.amount_paid,
							currency: stripeInvoice.currency,
							customerName: stripeInvoice.customer_name,
							customerEmail: stripeInvoice.customer_email,
							description: stripeInvoice.description,
							foreignCurrencyCode,
							foreignCurrencyAmount,
							customerCountryIso2,
							lines,
							paidAt: getInvoicePaidAt(stripeInvoice),
						});

						const nfseRecordId = nanoid();
						scheduleBackground(
							(async () => {
								try {
									const appCfg = createAppConfig(env);
									const planMeta = plans.find((p) => p.id === sub.plan);
									const [prefs, owner, locale] = await Promise.all([
										getNotificationPrefs(db, sub.userId),
										db
											.select({
												email: authSchema.user.email,
												name: authSchema.user.name,
											})
											.from(authSchema.user)
											.where(eq(authSchema.user.id, sub.userId))
											.get(),
										getUserLocale(db, sub.userId),
									]);

									if (owner?.email && prefs.notifyPaymentReceipt) {
										await sendPaymentReceiptEmail(
											env,
											appCfg,
											{ email: owner.email, name: owner.name },
											invoice.amountTotal,
											invoice.currency,
											planMeta?.name,
											locale,
										);
									}
									if (invoice.customerEmail && prefs.notifyInvoice) {
										await sendInvoiceNotificationEmail(
											env,
											appCfg,
											{
												email: invoice.customerEmail,
												name: invoice.customerName,
											},
											{
												invoiceNumber: invoice.number,
												amountCents: invoice.amountTotal,
												currency: invoice.currency,
												invoiceId: invoice.id,
												locale,
											},
										);
									}
								} catch (err) {
									console.error("[email] invoice.payment_succeeded", err);
								}

								try {
									if (!env.FISCAL_NACIONAL_API_KEY) return;

									const existingNfse = await db
										.select({ id: nfseSchema.nfseRecords.id })
										.from(nfseSchema.nfseRecords)
										.where(eq(nfseSchema.nfseRecords.invoiceId, invoice.id))
										.get();

									if (!existingNfse) {
										await db.insert(nfseSchema.nfseRecords).values({
											id: nfseRecordId,
											invoiceId: invoice.id,
											userId: sub.userId,
											status: "pending",
										});

										await env.NFSE_WORKFLOW.create({
											id: nfseRecordId,
											params: { invoiceId: invoice.id, nfseRecordId },
										});
									}
								} catch (err) {
									console.error("[nfse] Failed to queue NFSe task:", err);
								}
							})(),
							waitUntil,
						);
					}
				}
				break;
			}

			case "invoice.payment_failed": {
				const stripeInvoice = event.data.object as unknown as Stripe.Invoice;
				const subId = getInvoiceSubscriptionId(stripeInvoice);
				const customerId = stripeObjectId(stripeInvoice.customer);

				let sub:
					| { userId: string; status: billingSchema.Subscription["status"] }
					| undefined;
				if (subId) {
					sub = await db
						.select({
							userId: billingSchema.subscriptions.userId,
							status: billingSchema.subscriptions.status,
						})
						.from(billingSchema.subscriptions)
						.where(eq(billingSchema.subscriptions.stripeSubscriptionId, subId))
						.get();
				}
				if (!sub && customerId) {
					sub = await db
						.select({
							userId: billingSchema.subscriptions.userId,
							status: billingSchema.subscriptions.status,
						})
						.from(billingSchema.subscriptions)
						.where(eq(billingSchema.subscriptions.stripeCustomerId, customerId))
						.get();
				}
				if (!sub) break;

				// Same stale-event guard as subscription.updated: a late or redelivered
				// payment_failed must not flip a recovered (or canceled) subscription
				// back to past_due, nor email the user about a failure already fixed.
				const flagged = await db
					.update(billingSchema.subscriptions)
					.set({
						status: "past_due",
						lastStripeEventCreated: eventCreated,
						updatedAt: new Date(),
					})
					.where(
						and(
							eq(billingSchema.subscriptions.userId, sub.userId),
							lte(
								billingSchema.subscriptions.lastStripeEventCreated,
								eventCreated,
							),
							ne(billingSchema.subscriptions.status, "canceled"),
						),
					)
					.returning({ userId: billingSchema.subscriptions.userId });
				if (flagged.length === 0) {
					console.warn(
						`[stripe] Ignoring stale invoice.payment_failed (${event.id}) for user ${sub.userId}`,
					);
					break;
				}

				const failedUserId = sub.userId;
				scheduleBackground(
					(async () => {
						try {
							const appCfg = createAppConfig(env);
							const [owner, locale] = await Promise.all([
								db
									.select({
										email: authSchema.user.email,
										name: authSchema.user.name,
									})
									.from(authSchema.user)
									.where(eq(authSchema.user.id, failedUserId))
									.get(),
								getUserLocale(db, failedUserId),
							]);
							if (owner?.email) {
								await sendPaymentFailedEmail(
									env,
									appCfg,
									{ email: owner.email, name: owner.name },
									locale,
								);
							}
						} catch (err) {
							console.error("[email] invoice.payment_failed", err);
						}
					})(),
					waitUntil,
				);
				break;
			}

			case "charge.refunded": {
				const charge = event.data.object as unknown as Stripe.Charge;
				const paymentIntentId = stripeObjectId(charge.payment_intent);
				const customerId = stripeObjectId(charge.customer);
				const totalCents = charge.amount ?? 0;
				const refundedCents = charge.amount_refunded ?? totalCents;
				const isFullRefund = totalCents > 0 && refundedCents >= totalCents;

				let recipientUserId: string | null = null;
				let refundKind: RefundEmailKind = "partial_subscription";

				// 1. Check if this charge was a credit pack purchase.
				const creditPurchase = paymentIntentId
					? await db
							.select()
							.from(billingSchema.creditTransactions)
							.where(
								and(
									eq(billingSchema.creditTransactions.type, "purchase"),
									eq(
										billingSchema.creditTransactions.stripePaymentIntentId,
										paymentIntentId,
									),
								),
							)
							.get()
					: undefined;

				if (creditPurchase) {
					recipientUserId = creditPurchase.userId;
					refundKind = "credit_pack";
					if (isFullRefund) {
						await clawbackCredits(
							db,
							creditPurchase.userId,
							creditPurchase.amount,
							`Refund of ${creditPurchase.description}`,
							{
								stripePaymentIntentId: paymentIntentId,
								idempotencyKey: `refund_pack:${charge.id}`,
							},
						);
					}
				} else if (customerId) {
					// 2. Otherwise match the customer's subscription.
					const sub = await db
						.select()
						.from(billingSchema.subscriptions)
						.where(eq(billingSchema.subscriptions.stripeCustomerId, customerId))
						.get();
					if (sub) {
						recipientUserId = sub.userId;
						if (isFullRefund) {
							refundKind = "full_subscription";
							if (
								sub.stripeSubscriptionId &&
								isLiveSubscriptionStatus(sub.status)
							) {
								try {
									await billing.cancelSubscriptionImmediately(
										sub.stripeSubscriptionId,
									);
								} catch (err) {
									if ((err as { code?: string })?.code !== "resource_missing") {
										throw err;
									}
								}
							}
							await db
								.update(billingSchema.subscriptions)
								.set({
									plan: "free",
									status: "canceled",
									stripeSubscriptionId: null,
									stripePriceId: null,
									cancelAtPeriodEnd: false,
									lastStripeEventCreated: eventCreated,
									updatedAt: new Date(),
								})
								.where(eq(billingSchema.subscriptions.userId, sub.userId));
						} else {
							refundKind = "partial_subscription";
						}
					}
				}

				if (recipientUserId) {
					const userIdForEmail = recipientUserId;
					const kindForEmail = refundKind;
					scheduleBackground(
						(async () => {
							try {
								const appCfg = createAppConfig(env);
								const [owner, locale] = await Promise.all([
									db
										.select({
											email: authSchema.user.email,
											name: authSchema.user.name,
										})
										.from(authSchema.user)
										.where(eq(authSchema.user.id, userIdForEmail))
										.get(),
									getUserLocale(db, userIdForEmail),
								]);
								const emailTo =
									charge.billing_details?.email?.trim() || owner?.email;
								if (emailTo) {
									await sendRefundConfirmationEmail(
										env,
										appCfg,
										{
											email: emailTo,
											name: charge.billing_details?.name ?? owner?.name,
										},
										{
											amountCents: refundedCents,
											currency: charge.currency ?? "usd",
											kind: kindForEmail,
											locale,
										},
									);
								}
							} catch (err) {
								console.error("[email] charge.refunded", err);
							}
						})(),
						waitUntil,
					);
				}
				break;
			}

			case "charge.dispute.created":
			case "charge.dispute.funds_withdrawn": {
				const dispute = event.data.object as unknown as Stripe.Dispute;
				const chargeId = stripeObjectId(dispute.charge);
				let stripeInvoiceId: string | null = null;
				const paymentIntentId = stripeObjectId(dispute.payment_intent);
				if (paymentIntentId) {
					try {
						const payments = await billing.stripe.invoicePayments.list({
							payment: {
								type: "payment_intent",
								payment_intent: paymentIntentId,
							},
							limit: 1,
						});
						stripeInvoiceId = stripeObjectId(payments.data[0]?.invoice);
					} catch (err) {
						console.warn(
							`[stripe] Could not resolve invoice for dispute ${dispute.id}:`,
							err,
						);
					}
				}

				if (stripeInvoiceId) {
					const inv = await db
						.select({ id: invoiceSchema.invoices.id })
						.from(invoiceSchema.invoices)
						.where(eq(invoiceSchema.invoices.stripeInvoiceId, stripeInvoiceId))
						.get();
					if (inv) {
						if (event.type === "charge.dispute.funds_withdrawn") {
							await db
								.update(invoiceSchema.invoices)
								.set({
									status: "cancelled",
									cancelledAt: new Date(),
									updatedAt: new Date(),
								})
								.where(eq(invoiceSchema.invoices.id, inv.id));
							await db
								.update(nfseSchema.nfseRecords)
								.set({
									status: "cancelled",
									cancelledAt: new Date(),
									errorMessage: `Chargeback funds withdrawn (${dispute.id})`,
									updatedAt: new Date(),
								})
								.where(eq(nfseSchema.nfseRecords.invoiceId, inv.id));
						} else {
							await db
								.update(nfseSchema.nfseRecords)
								.set({
									status: "error",
									errorMessage: `Stripe dispute created (${dispute.id})`,
									updatedAt: new Date(),
								})
								.where(eq(nfseSchema.nfseRecords.invoiceId, inv.id));
						}
					}
				}
				console.warn(
					`[stripe] ${event.type}: dispute=${dispute.id} charge=${chargeId ?? "unknown"}`,
				);
				break;
			}

			default:
				break;
		}

		await db
			.update(billingSchema.webhookEvents)
			.set({
				status: "processed",
				processedAt: new Date(),
				lastError: null,
			})
			.where(eq(billingSchema.webhookEvents.id, event.id));

		return "processed";
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		await db
			.update(billingSchema.webhookEvents)
			.set({
				status: willRetry ? "queued" : "failed",
				lastError: message.slice(0, 1000),
			})
			.where(eq(billingSchema.webhookEvents.id, event.id));
		throw error;
	}
}

/**
 * Cloudflare Queue consumer for `STRIPE_WEBHOOK_QUEUE`.
 */
export async function processStripeWebhookBatch(
	batch: MessageBatch<StripeWebhookMessage>,
	env: AppEnv,
	opts: { db?: DBInstance; maxRetries?: number } = {},
): Promise<void> {
	const db = opts.db ?? initDb(env);
	const maxRetries = opts.maxRetries ?? STRIPE_QUEUE_MAX_RETRIES;

	for (const message of batch.messages) {
		const event = message.body?.event;
		if (!event?.id || !event?.type) {
			message.ack();
			continue;
		}
		if (!env.STRIPE_API_KEY) {
			console.error("[StripeWebhookQueue] STRIPE_API_KEY not configured");
			message.retry({ delaySeconds: STRIPE_RETRY_DELAY_SECONDS });
			continue;
		}

		const willRetry = message.attempts <= maxRetries;
		try {
			await processStripeWebhookEvent({ db, env, event, willRetry });
			message.ack();
		} catch (error) {
			console.error(
				`[StripeWebhookQueue] Error processing ${event.id} (${event.type}, attempt ${message.attempts}):`,
				error,
			);
			// Only report the final attempt (the message then moves to the DLQ),
			// so transient failures that recover on retry don't page anyone.
			if (!willRetry) {
				Sentry.withScope((scope) => {
					scope.setTag("stripe.event_type", event.type);
					scope.setContext("stripe_event", {
						id: event.id,
						attempts: message.attempts,
					});
					Sentry.captureException(error);
				});
			}
			message.retry({ delaySeconds: STRIPE_RETRY_DELAY_SECONDS });
		}
	}
}

async function handleStripeWebhookRequest(c: Context<AppBindings>) {
	if (!c.env.STRIPE_API_KEY) {
		return c.json({ error: "Stripe is not configured" }, 503);
	}
	if (!c.env.STRIPE_WEBHOOK_SECRET) {
		return c.json({ error: "Stripe webhook secret is not configured" }, 503);
	}

	const signature = c.req.header("stripe-signature");
	if (!signature) {
		return c.json({ error: "Missing stripe-signature header" }, 400);
	}

	const rawBody = await c.req.text();
	const billing = getBillingService(c.env.STRIPE_API_KEY);
	const db = c.get("db");

	let event: Stripe.Event;
	try {
		event = await billing.constructWebhookEvent(
			rawBody,
			signature,
			c.env.STRIPE_WEBHOOK_SECRET,
		);
	} catch (err) {
		const message =
			err instanceof Error
				? err.message
				: "Webhook signature verification failed";
		return c.json({ error: message }, 400);
	}

	// Idempotency guard: skip events already processed or currently queued/in-flight,
	// while allowing replays of previously `failed` events.
	const eventCreated = event.created ?? Math.floor(Date.now() / 1000);
	const inserted = await db
		.insert(billingSchema.webhookEvents)
		.values({
			id: event.id,
			type: event.type,
			stripeCreatedAt: new Date(eventCreated * 1000),
			status: "received",
		})
		.onConflictDoNothing()
		.returning({ id: billingSchema.webhookEvents.id });

	if (inserted.length === 0) {
		const existing = await db
			.select({ status: billingSchema.webhookEvents.status })
			.from(billingSchema.webhookEvents)
			.where(eq(billingSchema.webhookEvents.id, event.id))
			.get();
		if (existing && existing.status !== "failed") {
			return c.json({ received: true, duplicate: true });
		}
		await db
			.update(billingSchema.webhookEvents)
			.set({ status: "received", lastError: null })
			.where(eq(billingSchema.webhookEvents.id, event.id));
	}

	// Thin ingress path: offload heavy Stripe + PTAX + DB + email work to
	// Cloudflare Queues and acknowledge Stripe in milliseconds.
	if (c.env.STRIPE_WEBHOOK_QUEUE) {
		try {
			await c.env.STRIPE_WEBHOOK_QUEUE.send({
				event: {
					id: event.id,
					type: event.type,
					created: eventCreated,
					data: {
						object: event.data.object as unknown as Record<string, unknown>,
					},
				},
			});
			await db
				.update(billingSchema.webhookEvents)
				.set({ status: "queued" })
				.where(
					and(
						eq(billingSchema.webhookEvents.id, event.id),
						eq(billingSchema.webhookEvents.status, "received"),
					),
				);
			return c.json({ received: true, queued: true });
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			await db
				.update(billingSchema.webhookEvents)
				.set({ status: "failed", lastError: message.slice(0, 1000) })
				.where(eq(billingSchema.webhookEvents.id, event.id));
			return c.json({ error: "Failed to enqueue webhook event" }, 500);
		}
	}

	try {
		await processStripeWebhookEvent({
			db,
			env: c.env,
			event: {
				id: event.id,
				type: event.type,
				created: eventCreated,
				data: {
					object: event.data.object as unknown as Record<string, unknown>,
				},
			},
			waitUntil: (promise) => c.executionCtx.waitUntil(promise),
			willRetry: false,
		});
		return c.json({ received: true });
	} catch (error) {
		console.error(
			`[stripe] Webhook processing failed for ${event.type}:`,
			error,
		);
		return c.json({ error: "Webhook processing failed" }, 500);
	}
}

export function registerWebhookRoutes(app: Hono<AppBindings>) {
	// Mounted under `/api/v1` in production (`/api/v1/webhooks/stripe`) while
	// keeping `/api/webhooks/stripe` working for direct mounts and existing tests.
	app.post("/webhooks/stripe", handleStripeWebhookRequest);
	app.post("/api/webhooks/stripe", handleStripeWebhookRequest);
}
