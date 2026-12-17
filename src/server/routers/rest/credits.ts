import { desc, eq } from "drizzle-orm";
import type { Hono } from "hono";
import * as billingSchema from "../../db/schema/billing";
import type { AppBindings } from "../../lib/types";
import { csvCell } from "../../services/invoices";

const EXPORT_LIMIT = 10_000;

export function registerCreditRoutes(app: Hono<AppBindings>) {
	// GET /api/v1/credits/transactions.csv — the signed-in user's credit ledger
	app.get("/credits/transactions.csv", async (c) => {
		const session = c.get("session" as never) as
			| { userId: string }
			| null
			| undefined;
		if (!session?.userId) return c.text("Unauthorized", 401);

		const rows = await c
			.get("db")
			.select()
			.from(billingSchema.creditTransactions)
			.where(eq(billingSchema.creditTransactions.userId, session.userId))
			.orderBy(desc(billingSchema.creditTransactions.createdAt))
			.limit(EXPORT_LIMIT)
			.all();

		const header = "Date,Type,Description,Amount,BalanceAfter\n";
		const body = rows
			.map((r) =>
				[
					r.createdAt ? new Date(r.createdAt).toISOString() : "",
					r.type,
					r.description,
					r.amount,
					r.balanceAfter,
				]
					.map(csvCell)
					.join(","),
			)
			.join("\n");

		return new Response(header + body, {
			headers: {
				"Content-Type": "text/csv; charset=utf-8",
				"Content-Disposition": 'attachment; filename="credit-transactions.csv"',
				"Cache-Control": "private, no-store",
			},
		});
	});
}
