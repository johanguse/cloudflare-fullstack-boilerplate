import { applyD1Migrations, env } from "cloudflare:test";
import { initDb } from "@server/db";
import * as userSchema from "@server/db/schema/auth";
import * as invoiceSchema from "@server/db/schema/invoices";
import {
	INVOICE_EMAIL_LIMITS,
	invoicesRouter,
} from "@server/routers/trpc/invoices";
import { beforeAll, describe, expect, it, vi } from "vitest";

const bindings = env as unknown as {
	AUTH_TEST_DB: D1Database;
	AUTH_TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = initDb({ DB: bindings.AUTH_TEST_DB } as never);

async function seed(userId: string, invoiceId: string) {
	const now = new Date();
	await db.insert(userSchema.user).values({
		id: userId,
		name: userId,
		email: `${userId}@example.com`,
		emailVerified: true,
		createdAt: now,
		updatedAt: now,
	} as typeof userSchema.user.$inferInsert);
	await db.insert(invoiceSchema.invoices).values({
		id: invoiceId,
		userId,
		number: `INV-${invoiceId}`,
		status: "issued",
		currency: "BRL",
		amountSubtotal: 1000,
		amountTax: 0,
		amountTotal: 1000,
		customerName: "Customer",
		customerEmail: "customer@example.com",
	} as typeof invoiceSchema.invoices.$inferInsert);
}

function caller(userId: string, send: ReturnType<typeof vi.fn>) {
	return invoicesRouter.createCaller({
		db,
		env: {
			ENVIRONMENT: "production",
			DB: bindings.AUTH_TEST_DB,
			BETTER_AUTH_SECRET: "test-secret-with-enough-entropy-0123456789",
			FROM_EMAIL: "no-reply@notification.cfstack.fans",
			EMAIL: { send },
		} as never,
		session: { userId } as never,
		headers: new Headers(),
	});
}

beforeAll(() =>
	applyD1Migrations(bindings.AUTH_TEST_DB, bindings.AUTH_TEST_MIGRATIONS),
);

describe("invoices.resendEmail", () => {
	it("sends through the binding and returns the message id", async () => {
		await seed("u_resend_ok", "inv_ok");
		const send = vi.fn().mockResolvedValue({ messageId: "msg_1" });
		const result = await caller("u_resend_ok", send).resendEmail({
			id: "inv_ok",
		});
		expect(result).toEqual({ sent: true, messageId: "msg_1" });
		expect(send).toHaveBeenCalledWith(
			expect.objectContaining({
				to: { email: "customer@example.com", name: "Customer" },
			}),
		);
	});

	it("throttles repeated sends for the same invoice", async () => {
		await seed("u_resend_limit", "inv_limit");
		const send = vi.fn().mockResolvedValue({ messageId: "m" });
		const api = caller("u_resend_limit", send);
		for (let i = 0; i < INVOICE_EMAIL_LIMITS.perInvoice.max; i++) {
			await api.resendEmail({ id: "inv_limit" });
		}
		await expect(api.resendEmail({ id: "inv_limit" })).rejects.toMatchObject({
			code: "TOO_MANY_REQUESTS",
		});
		expect(send).toHaveBeenCalledTimes(INVOICE_EMAIL_LIMITS.perInvoice.max);
	});

	it("reports binding failures instead of claiming success", async () => {
		await seed("u_resend_fail", "inv_fail");
		const send = vi
			.fn()
			.mockRejectedValue(
				Object.assign(new Error("busy"), { code: "E_RATE_LIMIT_EXCEEDED" }),
			);
		await expect(
			caller("u_resend_fail", send).resendEmail({ id: "inv_fail" }),
		).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
	});

	it("returns NOT_FOUND for someone else's invoice", async () => {
		const send = vi.fn();
		await expect(
			caller("u_resend_other", send).resendEmail({ id: "inv_ok" }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
		expect(send).not.toHaveBeenCalled();
	});
});
