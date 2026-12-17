import { changesNow, classifyPlanChange } from "@shared/plan-change";
import { describe, expect, it } from "vitest";

describe("classifyPlanChange", () => {
	it.each([
		[["starter", "monthly"], ["professional", "monthly"], "upgrade"],
		[["starter", "annual"], ["professional", "monthly"], "upgrade"],
		[["business", "monthly"], ["starter", "monthly"], "downgrade"],
		[["business", "monthly"], ["starter", "annual"], "downgrade"],
		[["starter", "monthly"], ["starter", "annual"], "interval_up"],
		[["starter", "annual"], ["starter", "monthly"], "downgrade"],
		[["starter", "monthly"], ["starter", "monthly"], "same"],
	] as const)("%j -> %j is %s", (from, to, kind) => {
		expect(
			classifyPlanChange(
				{ plan: from[0], billingCycle: from[1] },
				{ plan: to[0], billingCycle: to[1] },
			),
		).toBe(kind);
	});

	it("bills only upgrades and monthly -> annual immediately", () => {
		expect(changesNow("upgrade")).toBe(true);
		expect(changesNow("interval_up")).toBe(true);
		expect(changesNow("downgrade")).toBe(false);
		expect(changesNow("same")).toBe(false);
	});
});
