import {
	getPlan,
	isPlanId,
	maxYearlySavingPercent,
	planRank,
	yearlySavingPercent,
} from "@shared/plans";
import { describe, expect, it } from "vitest";

describe("plan catalog", () => {
	it("computes the annual saving percent", () => {
		expect(yearlySavingPercent(1299, 999)).toBe(23);
		expect(yearlySavingPercent(1000, 1000)).toBe(0);
		expect(yearlySavingPercent(0, 0)).toBe(0);
		expect(yearlySavingPercent(1000, 1200)).toBe(0);
	});

	it("reports the best annual saving across plans", () => {
		expect(maxYearlySavingPercent()).toBe(23);
	});

	it("orders plans and falls back to free", () => {
		expect(planRank("free")).toBeLessThan(planRank("starter"));
		expect(planRank("business")).toBeLessThan(planRank("agency"));
		expect(getPlan("nope").id).toBe("free");
		expect(isPlanId("professional")).toBe(true);
		expect(isPlanId("enterprise")).toBe(false);
	});
});
