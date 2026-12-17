import type { PlanId } from "./plans";

/**
 * Structured reason attached to tRPC errors (as `error.data.billing`) when a
 * call is refused for billing reasons, so the client can offer the right fix
 * (upgrade vs. buy credits) instead of a bare message.
 */
export type BillingLimit =
	| { reason: "plan_required"; requiredPlan: PlanId }
	| { reason: "insufficient_credits"; required: number; balance: number };

export function getBillingLimit(error: unknown): BillingLimit | null {
	const billing = (error as { data?: { billing?: BillingLimit | null } } | null)
		?.data?.billing;
	return billing?.reason ? billing : null;
}
