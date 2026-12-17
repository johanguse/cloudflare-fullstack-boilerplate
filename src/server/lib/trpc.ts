import { initTRPC, TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import type { BillingLimit } from "../../shared/billing-limits";
import * as authSchema from "../db/schema/auth";
import type { tRPCContext } from "./types";

export const t = initTRPC.context<tRPCContext>().create({
	// Billing refusals carry a structured reason (see lib/usage-limits.ts) so
	// the client can offer "upgrade" or "buy credits".
	errorFormatter({ shape, error }) {
		const limit = (error.cause as { limit?: BillingLimit } | undefined)?.limit;
		return {
			...shape,
			data: { ...shape.data, billing: limit ?? null },
		};
	},
});

export const router = t.router;
export const publicProcedure = t.procedure;

export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
	if (!ctx.session) {
		throw new TRPCError({
			code: "UNAUTHORIZED",
			message: "Authentication required",
		});
	}
	return next({
		ctx: {
			...ctx,
			session: ctx.session,
		},
	});
});

export const adminProcedure = protectedProcedure.use(async ({ ctx, next }) => {
	const dbUser = await ctx.db
		.select({ role: authSchema.user.role })
		.from(authSchema.user)
		.where(eq(authSchema.user.id, ctx.session.userId))
		.get();

	if (dbUser?.role !== "admin") {
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Admin access required",
		});
	}
	return next({ ctx });
});
