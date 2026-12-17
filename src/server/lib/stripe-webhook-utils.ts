import type Stripe from "stripe";

/**
 * Billing period of a subscription. Since the Basil API, periods live on each
 * subscription item rather than the subscription, so take the earliest start
 * and latest end across items (falling back to legacy top-level fields).
 * Returns `null` for a missing bound instead of epoch 0 (which would be
 * persisted as 1970-01-01).
 */
export function getSubscriptionPeriod(subscription: Stripe.Subscription): {
	start: Date | null;
	end: Date | null;
} {
	const legacy = subscription as unknown as {
		current_period_start?: number | null;
		current_period_end?: number | null;
	};
	const starts: number[] = [];
	const ends: number[] = [];
	for (const item of subscription.items?.data ?? []) {
		if (item.current_period_start) starts.push(item.current_period_start);
		if (item.current_period_end) ends.push(item.current_period_end);
	}
	if (starts.length === 0 && legacy.current_period_start) {
		starts.push(legacy.current_period_start);
	}
	if (ends.length === 0 && legacy.current_period_end) {
		ends.push(legacy.current_period_end);
	}
	return {
		start: starts.length ? new Date(Math.min(...starts) * 1000) : null,
		end: ends.length ? new Date(Math.max(...ends) * 1000) : null,
	};
}

/**
 * When Stripe marked the invoice paid, falling back to "now" only when the
 * transition timestamp is absent (e.g. trimmed webhook payloads).
 */
export function getInvoicePaidAt(invoice: Stripe.Invoice): Date {
	const paidAt = invoice.status_transitions?.paid_at;
	return paidAt ? new Date(paidAt * 1000) : new Date();
}
