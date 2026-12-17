import { applyD1Migrations, env } from "cloudflare:test";
import { initDb } from "@server/db";
import * as userSchema from "@server/db/schema/auth";
import * as billingSchema from "@server/db/schema/billing";
import {
	addCredits,
	clawbackCredits,
	deductCredits,
	getBalance,
} from "@server/services/credits";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

// Runs against a real miniflare D1 (not a mock) so it catches D1-specific
// behavior such as the lack of interactive `BEGIN` transactions.
const bindings = env as unknown as {
	AUTH_TEST_DB: D1Database;
	AUTH_TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = initDb({ DB: bindings.AUTH_TEST_DB } as never);

async function createUser(id: string) {
	const now = new Date();
	await db.insert(userSchema.user).values({
		id,
		name: id,
		email: `${id}@example.com`,
		emailVerified: true,
		createdAt: now,
		updatedAt: now,
	} as typeof userSchema.user.$inferInsert);
}

async function ledger(userId: string) {
	return db
		.select()
		.from(billingSchema.creditTransactions)
		.where(eq(billingSchema.creditTransactions.userId, userId))
		.all();
}

beforeAll(() =>
	applyD1Migrations(bindings.AUTH_TEST_DB, bindings.AUTH_TEST_MIGRATIONS),
);

describe("credits service on D1", () => {
	it("creates the subscription row on first grant and records the ledger", async () => {
		await createUser("u_grant");
		const res = await addCredits(db, "u_grant", 50, "purchase", "pack");
		expect(res).toEqual({ applied: true, balanceAfter: 50 });

		const second = await addCredits(db, "u_grant", 25, "purchase", "pack");
		expect(second.balanceAfter).toBe(75);
		expect(await getBalance(db, "u_grant")).toBe(75);

		const rows = await ledger("u_grant");
		expect(rows.map((r) => r.balanceAfter).sort()).toEqual([50, 75]);
	});

	it("is idempotent per idempotency key", async () => {
		await createUser("u_idem");
		const key = "credit_checkout:cs_test_1";
		const first = await addCredits(
			db,
			"u_idem",
			100,
			"purchase",
			"pack",
			undefined,
			key,
		);
		const replay = await addCredits(
			db,
			"u_idem",
			100,
			"purchase",
			"pack",
			undefined,
			key,
		);
		expect(first.applied).toBe(true);
		expect(replay).toEqual({ applied: false, balanceAfter: 100 });
		expect(await getBalance(db, "u_idem")).toBe(100);
		expect(await ledger("u_idem")).toHaveLength(1);
	});

	it("rolls back the balance when concurrent grants share a key", async () => {
		await createUser("u_race");
		const key = "sub_checkout:cs_race";
		const results = await Promise.all([
			addCredits(db, "u_race", 30, "purchase", "a", undefined, key),
			addCredits(db, "u_race", 30, "purchase", "b", undefined, key),
		]);
		expect(results.filter((r) => r.applied)).toHaveLength(1);
		expect(await getBalance(db, "u_race")).toBe(30);
		expect(await ledger("u_race")).toHaveLength(1);
	});

	it("debits only when the balance covers the amount", async () => {
		await createUser("u_debit");
		await addCredits(db, "u_debit", 10, "purchase", "pack");

		const ok = await deductCredits(db, "u_debit", 7, "usage");
		expect(ok).toEqual({ success: true, balanceAfter: 3 });

		const denied = await deductCredits(db, "u_debit", 5, "usage");
		expect(denied).toEqual({ success: false, balanceAfter: 3 });
		expect(await getBalance(db, "u_debit")).toBe(3);
		expect(await ledger("u_debit")).toHaveLength(2);
	});

	it("does not debit users without a subscription row", async () => {
		await createUser("u_nosub");
		const res = await deductCredits(db, "u_nosub", 1, "usage");
		expect(res.success).toBe(false);
		expect(await ledger("u_nosub")).toHaveLength(0);
	});

	it("claws back without going negative and is idempotent", async () => {
		await createUser("u_clawback");
		await addCredits(db, "u_clawback", 40, "purchase", "pack");
		await deductCredits(db, "u_clawback", 30, "usage");

		const key = "refund_pack:ch_1";
		const res = await clawbackCredits(db, "u_clawback", 40, "refund", {
			idempotencyKey: key,
		});
		expect(res).toEqual({ applied: true, removed: 10, balanceAfter: 0 });

		const replay = await clawbackCredits(db, "u_clawback", 40, "refund", {
			idempotencyKey: key,
		});
		expect(replay).toEqual({ applied: false, removed: 10, balanceAfter: 0 });
		expect(await getBalance(db, "u_clawback")).toBe(0);
	});

	it("skips clawback when the user has no subscription row", async () => {
		await createUser("u_clawback_none");
		const res = await clawbackCredits(db, "u_clawback_none", 5, "refund");
		expect(res).toEqual({ applied: false, removed: 0, balanceAfter: 0 });
	});
});
