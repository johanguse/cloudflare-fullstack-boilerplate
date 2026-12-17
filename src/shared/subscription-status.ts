/**
 * Two different questions are asked about a subscription status:
 *
 * - **Live**: does a Stripe subscription still exist and (potentially) bill the
 *   customer? Used to block opening a second subscription and to cancel on full
 *   refund. Includes dunning (`past_due`) and `paused`, which resume billing.
 * - **Entitled**: should the user get paid-plan features right now?
 */
export const LIVE_SUBSCRIPTION_STATUSES = [
	"active",
	"trialing",
	"past_due",
	"paused",
] as const;

export const ENTITLED_SUBSCRIPTION_STATUSES = ["active", "trialing"] as const;

export function isLiveSubscriptionStatus(status?: string | null): boolean {
	return (LIVE_SUBSCRIPTION_STATUSES as readonly string[]).includes(
		status ?? "",
	);
}

export function isEntitledSubscriptionStatus(status?: string | null): boolean {
	return (ENTITLED_SUBSCRIPTION_STATUSES as readonly string[]).includes(
		status ?? "",
	);
}
