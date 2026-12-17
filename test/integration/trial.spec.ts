import { applyD1Migrations, env } from "cloudflare:test";
import { initDb } from "@server/db";
import * as userSchema from "@server/db/schema/auth";
import * as billingSchema from "@server/db/schema/billing";
import { getBalance } from "@server/services/credits";
import {
	expireTrials,
	getTrialEligibility,
	startTrial,
} from "@server/services/trial";
import { getPlan, TRIAL } from "@shared/plans";
import { isEntitled } from "@shared/subscription-status";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

const bindings = env as unknown as {
	AUTH_TEST_DB: D1Database;
	AUTH_TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = initDb({ DB: bindings.AUTH_TEST_DB } as never);

async function createUser(id: string, emailVerified = true) {
	const now = new Date();
	await db.insert(userSchema.user).values({
		id,
		name: id,
		email: `${id}@example.com`,
		emailVerified,
		createdAt: now,
		updatedAt: now,
	} as typeof userSchema.user.$inferInsert);
}

const subOf = (userId: string) =>
	db
		.select()
		.from(billingSchema.subscriptions)
		.where(eq(billingSchema.subscriptions.userId, userId))
		.get();

beforeAll(() =>
	applyD1Migrations(bindings.AUTH_TEST_DB, bindings.AUTH_TEST_MIGRATIONS),
);

describe("no-card trial", () => {
	it("starts once per verified account and grants plan credits", async () => {
		await createUser("u_trial");
		const result = await startTrial(db, "u_trial");
		expect(result.eligible).toBe(true);
		const sub = await subOf("u_trial");
		expect(sub).toMatchObject({ plan: TRIAL.plan, status: "trialing" });
		expect(await getBalance(db, "u_trial")).toBe(
			getPlan(TRIAL.plan).creditsPerMonth,
		);
		expect(sub && isEntitled(sub)).toBe(true);

		expect(await startTrial(db, "u_trial")).toEqual({
			eligible: false,
			reason: "already_used",
		});
		expect(await getBalance(db, "u_trial")).toBe(
			getPlan(TRIAL.plan).creditsPerMonth,
		);
	});

	it("requires a verified email", async () => {
		await createUser("u_unverified", false);
		expect(await getTrialEligibility(db, "u_unverified")).toEqual({
			eligible: false,
			reason: "email_not_verified",
		});
	});

	it("only lets one of two concurrent starts win", async () => {
		await createUser("u_race_trial");
		const results = await Promise.all([
			startTrial(db, "u_race_trial"),
			startTrial(db, "u_race_trial"),
		]);
		expect(results.filter((r) => r.eligible)).toHaveLength(1);
	});

	it("stops entitlement at expiry and the job moves it to free", async () => {
		await createUser("u_expired");
		await startTrial(db, "u_expired");
		const past = new Date(Date.now() - 1000);
		await db
			.update(billingSchema.subscriptions)
			.set({ trialEndsAt: past })
			.where(eq(billingSchema.subscriptions.userId, "u_expired"));
		const before = await subOf("u_expired");
		expect(before && isEntitled(before)).toBe(false);

		expect(await expireTrials(db)).toBeGreaterThanOrEqual(1);
		expect(await subOf("u_expired")).toMatchObject({
			plan: "free",
			status: "inactive",
		});
		// Still can't trial again.
		expect((await getTrialEligibility(db, "u_expired")).eligible).toBe(false);
	});
});
