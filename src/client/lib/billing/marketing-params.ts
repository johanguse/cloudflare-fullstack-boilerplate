import { type BillingCycle, isPlanId, type PaidPlanId } from "@shared/plans";

/**
 * Marketing links (`/register?plan=pro&billing=annual&promo=SAVE20`) must
 * survive sign-up, email verification and OAuth round-trips. Params are read
 * once at boot (also from a nested `?redirect=` URL) and kept in storage:
 * plan choice for the session (1h), promo codes for 7 days.
 */

export const PLAN_SELECTION_KEY = "app:plan-selection";
export const PROMO_CODE_KEY = "app:promo-code";
const PLAN_SELECTION_TTL_MS = 60 * 60 * 1000;
const PROMO_CODE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PROMO_PARAMS = ["promo", "coupon", "cupom"] as const;
const PROMO_CODE_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export interface PlanSelection {
	plan: PaidPlanId;
	billingCycle: BillingCycle;
}

/** The query params to inspect: the URL's own plus a nested `redirect`. */
function paramSources(search: string): URLSearchParams[] {
	const params = new URLSearchParams(search);
	const sources = [params];
	const redirect = params.get("redirect");
	if (redirect?.startsWith("/")) {
		const query = redirect.split("?")[1]?.split("#")[0];
		if (query) sources.push(new URLSearchParams(query));
	}
	return sources;
}

export function parsePlanSelection(search: string): PlanSelection | null {
	for (const params of paramSources(search)) {
		const plan = params.get("plan")?.toLowerCase();
		if (!isPlanId(plan) || plan === "free") continue;
		const billing = params.get("billing")?.toLowerCase();
		const billingCycle: BillingCycle =
			billing === "annual" || billing === "yearly" ? "annual" : "monthly";
		return { plan, billingCycle };
	}
	return null;
}

export function parsePromoCode(search: string): string | null {
	for (const params of paramSources(search)) {
		for (const name of PROMO_PARAMS) {
			const value = params.get(name)?.trim();
			if (value && PROMO_CODE_PATTERN.test(value)) return value.toUpperCase();
		}
	}
	return null;
}

interface Stored<T> {
	value: T;
	savedAt: number;
}

function read<T>(storage: Storage, key: string, ttlMs: number): T | null {
	try {
		const raw = storage.getItem(key);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as Stored<T>;
		if (Date.now() - parsed.savedAt > ttlMs) {
			storage.removeItem(key);
			return null;
		}
		return parsed.value;
	} catch {
		return null;
	}
}

function write<T>(storage: Storage, key: string, value: T) {
	try {
		storage.setItem(key, JSON.stringify({ value, savedAt: Date.now() }));
	} catch {
		// Storage unavailable (private mode, quota): the param is just lost.
	}
}

/** Read marketing params from the current URL into storage. Call at boot. */
export function captureMarketingParams(
	search: string = window.location.search,
	storage: { session: Storage; local: Storage } = {
		session: window.sessionStorage,
		local: window.localStorage,
	},
) {
	const selection = parsePlanSelection(search);
	if (selection) write(storage.session, PLAN_SELECTION_KEY, selection);
	const promo = parsePromoCode(search);
	if (promo) write(storage.local, PROMO_CODE_KEY, promo);
}

export function getStoredPlanSelection(
	storage: Storage = window.sessionStorage,
): PlanSelection | null {
	return read<PlanSelection>(
		storage,
		PLAN_SELECTION_KEY,
		PLAN_SELECTION_TTL_MS,
	);
}

export function clearStoredPlanSelection(
	storage: Storage = window.sessionStorage,
) {
	storage.removeItem(PLAN_SELECTION_KEY);
}

export function getStoredPromoCode(
	storage: Storage = window.localStorage,
): string | null {
	return read<string>(storage, PROMO_CODE_KEY, PROMO_CODE_TTL_MS);
}

export function clearStoredPromoCode(storage: Storage = window.localStorage) {
	storage.removeItem(PROMO_CODE_KEY);
}
