import * as Sentry from "@sentry/cloudflare";
import { initDb } from "../db";
import { runScheduledCleanup } from "../services/cron-cleanup";
import { expireTrials } from "../services/trial";
import type { AppBindings } from "./types";

type CronJob = {
	name: string;
	run: (env: AppBindings["Bindings"]) => Promise<void>;
};

/**
 * Jobs per cron expression (must match `triggers.crons` in wrangler.jsonc).
 * Each job runs independently: one failure is reported to Sentry and logged
 * without skipping the others.
 */
export const CRON_JOBS: Record<string, CronJob[]> = {
	"0 6 * * *": [
		{
			name: "auth-cleanup",
			run: (env) => runScheduledCleanup(initDb(env)),
		},
		{
			name: "expire-trials",
			run: async (env) => {
				await expireTrials(initDb(env));
			},
		},
	],
};

export async function runCronJobs(
	cron: string,
	env: AppBindings["Bindings"],
	jobs: Record<string, CronJob[]> = CRON_JOBS,
): Promise<{ ran: string[]; failed: string[] }> {
	const scheduled = jobs[cron];
	if (!scheduled) {
		console.warn(`[CRON] no jobs registered for "${cron}"`);
		return { ran: [], failed: [] };
	}
	const ran: string[] = [];
	const failed: string[] = [];
	for (const job of scheduled) {
		try {
			await job.run(env);
			ran.push(job.name);
		} catch (error) {
			failed.push(job.name);
			console.error(`[CRON] ${job.name} failed:`, error);
			Sentry.withScope((scope) => {
				scope.setTag("cron.job", job.name);
				scope.setTag("cron.schedule", cron);
				Sentry.captureException(error);
			});
		}
	}
	return { ran, failed };
}
