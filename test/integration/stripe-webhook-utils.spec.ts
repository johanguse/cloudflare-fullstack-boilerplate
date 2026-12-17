import {
	getInvoicePaidAt,
	getSubscriptionPeriod,
} from "@server/lib/stripe-webhook-utils";
import type Stripe from "stripe";
import { describe, expect, it } from "vitest";

const sub = (value: object) => value as unknown as Stripe.Subscription;

describe("getSubscriptionPeriod", () => {
	it("spans the earliest start and latest end across items", () => {
		const period = getSubscriptionPeriod(
			sub({
				items: {
					data: [
						{ current_period_start: 200, current_period_end: 900 },
						{ current_period_start: 100, current_period_end: 1000 },
					],
				},
			}),
		);
		expect(period.start?.getTime()).toBe(100_000);
		expect(period.end?.getTime()).toBe(1_000_000);
	});

	it("falls back to legacy top-level fields", () => {
		const period = getSubscriptionPeriod(
			sub({
				items: { data: [{}] },
				current_period_start: 5,
				current_period_end: 6,
			}),
		);
		expect(period.start?.getTime()).toBe(5000);
		expect(period.end?.getTime()).toBe(6000);
	});

	it("returns null instead of epoch 0 when periods are missing", () => {
		expect(getSubscriptionPeriod(sub({ items: { data: [] } }))).toEqual({
			start: null,
			end: null,
		});
	});
});

describe("getInvoicePaidAt", () => {
	it("uses status_transitions.paid_at", () => {
		const invoice = {
			status_transitions: { paid_at: 1_800_000_000 },
		} as unknown as Stripe.Invoice;
		expect(getInvoicePaidAt(invoice).getTime()).toBe(1_800_000_000_000);
	});

	it("falls back to now when paid_at is missing", () => {
		const before = Date.now();
		const paidAt = getInvoicePaidAt({} as Stripe.Invoice).getTime();
		expect(paidAt).toBeGreaterThanOrEqual(before);
	});
});
