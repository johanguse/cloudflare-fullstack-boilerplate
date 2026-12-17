import { env } from "cloudflare:test";
import { runCronJobs } from "@server/lib/cron";
import { restApiRouter } from "@server/routers/rest";
import { describe, expect, it, vi } from "vitest";

const db = (env as unknown as { AUTH_TEST_DB: D1Database }).AUTH_TEST_DB;

describe("health checks", () => {
	it("reports the database check", async () => {
		const res = await restApiRouter.request("/health", {}, {
			DB: db,
			ENVIRONMENT: "test",
		} as never);
		expect(res.status).toBe(200);
		const body = (await res.json()) as {
			status: string;
			checks: { database: { ok: boolean; latencyMs: number } };
		};
		expect(body.status).toBe("ok");
		expect(body.checks.database.ok).toBe(true);
	});

	it("returns 503 when the database is down", async () => {
		const broken = {
			prepare: () => ({
				first: async () => {
					throw new Error("D1 down");
				},
			}),
		};
		const res = await restApiRouter.request("/health", {}, {
			DB: broken,
			ENVIRONMENT: "test",
		} as never);
		expect(res.status).toBe(503);
		expect(((await res.json()) as { status: string }).status).toBe("unhealthy");
	});

	it("has a dependency-free liveness probe", async () => {
		const res = await restApiRouter.request("/health/live");
		expect(res.status).toBe(200);
	});
});

describe("runCronJobs", () => {
	it("runs every job for the schedule and isolates failures", async () => {
		const ok = vi.fn(async () => {});
		const result = await runCronJobs("* * * * *", {} as never, {
			"* * * * *": [
				{
					name: "broken",
					run: async () => {
						throw new Error("boom");
					},
				},
				{ name: "ok", run: ok },
			],
		});
		expect(result).toEqual({ ran: ["ok"], failed: ["broken"] });
		expect(ok).toHaveBeenCalledTimes(1);
	});

	it("ignores schedules without jobs", async () => {
		expect(await runCronJobs("0 0 1 1 *", {} as never, {})).toEqual({
			ran: [],
			failed: [],
		});
	});
});
