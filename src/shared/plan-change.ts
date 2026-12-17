import { type BillingCycle, type PlanId, planRank } from "./plans";

export interface PlanSelection {
	plan: PlanId;
	billingCycle: BillingCycle;
}

/**
 * - `same`: nothing to change (re-selecting the current plan also undoes a
 *   pending downgrade or cancellation)
 * - `upgrade`: higher tier; charged now with proration
 * - `interval_up`: same tier, monthly -> annual; charged now
 * - `downgrade`: lower tier, or annual -> monthly; applies at period end so
 *   the customer keeps what they already paid for
 */
export type PlanChangeKind = "same" | "upgrade" | "interval_up" | "downgrade";

export function classifyPlanChange(
	current: PlanSelection,
	target: PlanSelection,
): PlanChangeKind {
	const from = planRank(current.plan);
	const to = planRank(target.plan);
	if (to > from) return "upgrade";
	if (to < from) return "downgrade";
	if (current.billingCycle === target.billingCycle) return "same";
	return target.billingCycle === "annual" ? "interval_up" : "downgrade";
}

/** Whether the change is billed and applied immediately. */
export function changesNow(kind: PlanChangeKind): boolean {
	return kind === "upgrade" || kind === "interval_up";
}
