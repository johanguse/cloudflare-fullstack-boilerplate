import {
	isEntitledSubscriptionStatus,
	isLiveSubscriptionStatus,
} from "@shared/subscription-status";
import { describe, expect, it } from "vitest";

describe("subscription status sets", () => {
	it("treats dunning and paused subscriptions as live but not entitled", () => {
		for (const status of ["past_due", "paused"]) {
			expect(isLiveSubscriptionStatus(status)).toBe(true);
			expect(isEntitledSubscriptionStatus(status)).toBe(false);
		}
	});

	it("treats active and trialing as both live and entitled", () => {
		for (const status of ["active", "trialing"]) {
			expect(isLiveSubscriptionStatus(status)).toBe(true);
			expect(isEntitledSubscriptionStatus(status)).toBe(true);
		}
	});

	it("treats ended or missing subscriptions as neither", () => {
		for (const status of ["canceled", "inactive", null, undefined]) {
			expect(isLiveSubscriptionStatus(status)).toBe(false);
			expect(isEntitledSubscriptionStatus(status)).toBe(false);
		}
	});
});
