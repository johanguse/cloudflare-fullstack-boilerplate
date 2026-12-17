import {
	captureMarketingParams,
	clearStoredPromoCode,
	getStoredPlanSelection,
	getStoredPromoCode,
	PROMO_CODE_KEY,
	parsePlanSelection,
	parsePromoCode,
} from "@client/lib/billing/marketing-params";
import { describe, expect, it } from "vitest";

class MemoryStorage implements Storage {
	private map = new Map<string, string>();
	get length() {
		return this.map.size;
	}
	clear() {
		this.map.clear();
	}
	getItem(key: string) {
		return this.map.get(key) ?? null;
	}
	key(index: number) {
		return [...this.map.keys()][index] ?? null;
	}
	removeItem(key: string) {
		this.map.delete(key);
	}
	setItem(key: string, value: string) {
		this.map.set(key, value);
	}
}

describe("marketing params", () => {
	it("parses plan + cycle, ignoring free and unknown plans", () => {
		expect(parsePlanSelection("?plan=professional&billing=yearly")).toEqual({
			plan: "professional",
			billingCycle: "annual",
		});
		expect(parsePlanSelection("?plan=Starter")).toEqual({
			plan: "starter",
			billingCycle: "monthly",
		});
		expect(parsePlanSelection("?plan=free")).toBeNull();
		expect(parsePlanSelection("?plan=enterprise")).toBeNull();
	});

	it("reads params nested in ?redirect=", () => {
		const search = `?redirect=${encodeURIComponent(
			"/dashboard/billing/upgrade?plan=business&promo=save20",
		)}`;
		expect(parsePlanSelection(search)?.plan).toBe("business");
		expect(parsePromoCode(search)).toBe("SAVE20");
	});

	it("accepts promo, coupon and cupom; rejects unsafe codes", () => {
		expect(parsePromoCode("?coupon=launch")).toBe("LAUNCH");
		expect(parsePromoCode("?cupom=BR10")).toBe("BR10");
		expect(parsePromoCode("?promo=<script>")).toBeNull();
		expect(parsePromoCode("?promo=")).toBeNull();
	});

	it("stores and expires captured values", () => {
		const session = new MemoryStorage();
		const local = new MemoryStorage();
		captureMarketingParams("?plan=starter&billing=annual&promo=x1", {
			session,
			local,
		});
		expect(getStoredPlanSelection(session)).toEqual({
			plan: "starter",
			billingCycle: "annual",
		});
		expect(getStoredPromoCode(local)).toBe("X1");

		local.setItem(
			PROMO_CODE_KEY,
			JSON.stringify({ value: "OLD", savedAt: Date.now() - 8 * 86_400_000 }),
		);
		expect(getStoredPromoCode(local)).toBeNull();
		clearStoredPromoCode(local);
		expect(local.length).toBe(0);
	});
});
