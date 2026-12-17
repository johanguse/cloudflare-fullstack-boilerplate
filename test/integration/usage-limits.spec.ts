import { applyD1Migrations, env } from "cloudflare:test";
import { initDb } from "@server/db";
import * as userSchema from "@server/db/schema/auth";
import * as billingSchema from "@server/db/schema/billing";
import { protectedProcedure, router } from "@server/lib/trpc";
import { chargeCredits, requirePlan } from "@server/lib/usage-limits";
import { getBalance } from "@server/services/credits";
import { getBillingLimit } from "@shared/billing-limits";
import { TRPCError } from "@trpc/server";
import { beforeAll, describe, expect, it } from "vitest";

const bindings = env as unknown as {
	AUTH_TEST_DB: D1Database;
	AUTH_TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = initDb({ DB: bindings.AUTH_TEST_DB } as never);

const testRouter = router({
	proFeature: protectedProcedure
		.use(requirePlan("professional"))
		.query(() => "ok"),
	export: protectedProcedure
		.use(chargeCredits(5, "Export"))
		.mutation(() => "done"),
	failingExport: protectedProcedure
		.use(chargeCredits(5, "Failing export"))
		.mutation(() => {
			throw new Error("boom");
		}),
});

async function seed(
	userId: string,
	plan: string,
	status: string,
	credits: number,
) {
	const now = new Date();
	await db.insert(userSchema.user).values({
		id: userId,
		name: userId,
		email: `${userId}@example.com`,
		emailVerified: true,
		createdAt: now,
		updatedAt: now,
	} as typeof userSchema.user.$inferInsert);
	await db.insert(billingSchema.subscriptions).values({
		id: `s_${userId}`,
		userId,
		stripeCustomerId: "cus",
		plan: plan as "free",
		status: status as "active",
		creditBalance: credits,
	});
}

function caller(userId: string) {
	return testRouter.createCaller({
		db,
		env: { ENVIRONMENT: "test" } as never,
		session: { userId } as never,
		headers: new Headers(),
	});
}

/** Run through the router's error formatter like an HTTP call would. */
async function errorShapeOf(promise: Promise<unknown>) {
	try {
		await promise;
	} catch (error) {
		if (!(error instanceof TRPCError)) throw error;
		const config = testRouter._def._config;
		return config.errorFormatter({
			error,
			type: "query",
			path: "x",
			input: undefined,
			ctx: undefined,
			shape: config.getErrorShape?.({ error } as never) ?? {
				message: error.message,
				code: -1,
				data: { code: error.code, httpStatus: 0 },
			},
		} as never);
	}
	throw new Error("expected an error");
}

beforeAll(() =>
	applyD1Migrations(bindings.AUTH_TEST_DB, bindings.AUTH_TEST_MIGRATIONS),
);

describe("usage limits", () => {
	it("requirePlan allows the plan or higher, refuses lower or non-entitled", async () => {
		await seed("u_pro", "business", "active", 0);
		await seed("u_low", "starter", "active", 0);
		await seed("u_pastdue", "agency", "past_due", 0);
		expect(await caller("u_pro").proFeature()).toBe("ok");
		for (const user of ["u_low", "u_pastdue"]) {
			const shape = await errorShapeOf(caller(user).proFeature());
			expect(getBillingLimit(shape)).toEqual({
				reason: "plan_required",
				requiredPlan: "professional",
			});
		}
	});

	it("chargeCredits debits, refuses when short, refunds on failure", async () => {
		await seed("u_credits", "starter", "active", 7);
		expect(await caller("u_credits").export()).toBe("done");
		expect(await getBalance(db, "u_credits")).toBe(2);

		const shape = await errorShapeOf(caller("u_credits").export());
		expect(getBillingLimit(shape)).toEqual({
			reason: "insufficient_credits",
			required: 5,
			balance: 2,
		});

		await seed("u_refund", "starter", "active", 5);
		await expect(caller("u_refund").failingExport()).rejects.toThrow("boom");
		expect(await getBalance(db, "u_refund")).toBe(5);
	});
});
