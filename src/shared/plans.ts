/**
 * The plan catalog shared by server (credit grants, price resolution) and
 * client (pricing page). Stripe price IDs are NOT here: they are per-mode
 * secrets/vars resolved on the server (STRIPE_PRICE_*), so the client only
 * ever sends a plan id + billing cycle.
 *
 * Edit this file to change plans; amounts are display prices in USD cents.
 */
export const PLAN_IDS = [
	"free",
	"starter",
	"professional",
	"business",
	"agency",
] as const;
export type PlanId = (typeof PLAN_IDS)[number];
export type PaidPlanId = Exclude<PlanId, "free">;

export const BILLING_CYCLES = ["monthly", "annual"] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export interface PlanDefinition {
	id: PlanId;
	name: string;
	description: string;
	creditsPerMonth: number;
	/** Price per month when billed monthly. */
	monthlyPriceInCents: number;
	/** Effective price per month when billed annually. */
	annualMonthlyPriceInCents: number;
	popular?: boolean;
	features: string[];
	limits: {
		websites: string;
		updateFrequency: string;
		support: string;
		apiAccess: boolean;
		teamManagement: boolean;
	};
}

export const PLAN_CATALOG: readonly PlanDefinition[] = [
	{
		id: "free",
		name: "Free",
		description: "Essential features to get started",
		creditsPerMonth: 50,
		monthlyPriceInCents: 0,
		annualMonthlyPriceInCents: 0,
		features: [
			"50 credits/month",
			"1 website",
			"Manual regeneration only",
			"Community support",
		],
		limits: {
			websites: "1",
			updateFrequency: "Manual only",
			support: "Community",
			apiAccess: false,
			teamManagement: false,
		},
	},
	{
		id: "starter",
		name: "Starter",
		description: "Simple tools for small projects",
		creditsPerMonth: 200,
		monthlyPriceInCents: 499,
		annualMonthlyPriceInCents: 399,
		features: [
			"200 credits/month",
			"3 websites",
			"Weekly auto-updates",
			"Email support",
		],
		limits: {
			websites: "3",
			updateFrequency: "Weekly",
			support: "Email",
			apiAccess: false,
			teamManagement: false,
		},
	},
	{
		id: "professional",
		name: "Professional",
		description: "Advanced tools for growing teams",
		creditsPerMonth: 600,
		monthlyPriceInCents: 1299,
		annualMonthlyPriceInCents: 999,
		popular: true,
		features: [
			"600 credits/month",
			"10 websites",
			"Daily auto-updates",
			"Priority support",
			"API access",
		],
		limits: {
			websites: "10",
			updateFrequency: "Daily",
			support: "Priority",
			apiAccess: true,
			teamManagement: false,
		},
	},
	{
		id: "business",
		name: "Business",
		description: "Higher limits for business operations",
		creditsPerMonth: 1500,
		monthlyPriceInCents: 2999,
		annualMonthlyPriceInCents: 2499,
		features: [
			"1,500 credits/month",
			"25 websites",
			"Hourly auto-updates",
			"Dedicated support",
			"Team management",
		],
		limits: {
			websites: "25",
			updateFrequency: "Hourly",
			support: "Dedicated",
			apiAccess: true,
			teamManagement: true,
		},
	},
	{
		id: "agency",
		name: "Agency",
		description: "Maximum scale for agencies and resellers",
		creditsPerMonth: 4000,
		monthlyPriceInCents: 6999,
		annualMonthlyPriceInCents: 5899,
		features: [
			"4,000 credits/month",
			"Unlimited websites",
			"Real-time auto-updates",
			"Dedicated support + SLA",
			"Team management",
		],
		limits: {
			websites: "Unlimited",
			updateFrequency: "Real-time",
			support: "Dedicated + SLA",
			apiAccess: true,
			teamManagement: true,
		},
	},
];

export function getPlan(id: string | null | undefined): PlanDefinition {
	return PLAN_CATALOG.find((p) => p.id === id) ?? PLAN_CATALOG[0];
}

export function isPlanId(value: unknown): value is PlanId {
	return (
		typeof value === "string" && (PLAN_IDS as readonly string[]).includes(value)
	);
}

/** Position in the upgrade ladder (free = 0). */
export function planRank(id: PlanId): number {
	return PLAN_IDS.indexOf(id);
}

/**
 * Whole-number percent saved by paying annually vs monthly, e.g. 23 for
 * $12.99/mo vs $9.99/mo. 0 when there is no saving.
 */
export function yearlySavingPercent(
	monthlyPriceInCents: number,
	annualMonthlyPriceInCents: number,
): number {
	if (monthlyPriceInCents <= 0) return 0;
	const saving = 1 - annualMonthlyPriceInCents / monthlyPriceInCents;
	return saving > 0 ? Math.round(saving * 100) : 0;
}

/** The largest annual saving across paid plans, for the billing toggle badge. */
export function maxYearlySavingPercent(): number {
	return Math.max(
		0,
		...PLAN_CATALOG.map((p) =>
			yearlySavingPercent(p.monthlyPriceInCents, p.annualMonthlyPriceInCents),
		),
	);
}

/**
 * No-card trial: one per verified account, of `plan` for `days`. Set
 * `enabled: false` to remove the offer everywhere (UI + server).
 */
export const TRIAL = {
	enabled: true,
	plan: "professional" as PaidPlanId,
	days: 14,
} as const;
