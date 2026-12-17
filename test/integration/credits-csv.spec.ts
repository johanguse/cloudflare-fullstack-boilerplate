import { applyD1Migrations, env } from "cloudflare:test";
import { initDb } from "@server/db";
import * as userSchema from "@server/db/schema/auth";
import type { AppBindings } from "@server/lib/types";
import { registerCreditRoutes } from "@server/routers/rest/credits";
import { addCredits } from "@server/services/credits";
import { Hono } from "hono";
import { beforeAll, describe, expect, it } from "vitest";

const bindings = env as unknown as {
	AUTH_TEST_DB: D1Database;
	AUTH_TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = initDb({ DB: bindings.AUTH_TEST_DB } as never);

function app(userId: string | null) {
	const hono = new Hono<AppBindings>();
	hono.use("*", async (c, next) => {
		c.set("db", db as never);
		c.set("session" as never, (userId ? { userId } : null) as never);
		await next();
	});
	registerCreditRoutes(hono);
	return hono;
}

beforeAll(() =>
	applyD1Migrations(bindings.AUTH_TEST_DB, bindings.AUTH_TEST_MIGRATIONS),
);

describe("GET /credits/transactions.csv", () => {
	it("requires a session", async () => {
		const res = await app(null).request("/credits/transactions.csv");
		expect(res.status).toBe(401);
	});

	it("exports the user's ledger with formula-injection protection", async () => {
		const now = new Date();
		await db.insert(userSchema.user).values({
			id: "u_csv",
			name: "csv",
			email: "csv@example.com",
			emailVerified: true,
			createdAt: now,
			updatedAt: now,
		} as typeof userSchema.user.$inferInsert);
		await addCredits(db, "u_csv", 50, "purchase", "=HYPERLINK(evil)");

		const res = await app("u_csv").request("/credits/transactions.csv");
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toContain("text/csv");
		const csv = await res.text();
		const [header, row] = csv.split("\n");
		expect(header).toBe("Date,Type,Description,Amount,BalanceAfter");
		expect(row).toContain(`"'=HYPERLINK(evil)"`);
		expect(row).toContain(`"purchase"`);
		expect(row).toContain(`"50","50"`);
	});
});
