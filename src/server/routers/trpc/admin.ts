import { TRPCError } from "@trpc/server";
import {
	and,
	asc,
	count,
	desc,
	eq,
	inArray,
	isNull,
	or,
	sql,
} from "drizzle-orm";
import { z } from "zod";
import * as authSchema from "../../db/schema/auth";
import * as billingSchema from "../../db/schema/billing";
import * as invoicesSchema from "../../db/schema/invoices";
import * as settingsSchema from "../../db/schema/settings";
import { adminProcedure, router } from "../../lib/trpc";

export const adminRouter = router({
	getStats: adminProcedure.query(async ({ ctx }) => {
		const [userCount, invoiceStats, paidUserCount] = await Promise.all([
			ctx.db.select({ count: count() }).from(authSchema.user).get(),
			ctx.db
				.select({
					total: count(),
					totalRevenue: sql<number>`sum(${invoicesSchema.invoices.amountTotal})`,
				})
				.from(invoicesSchema.invoices)
				.where(eq(invoicesSchema.invoices.status, "paid"))
				.get(),
			ctx.db
				.select({ count: count() })
				.from(billingSchema.subscriptions)
				.where(eq(billingSchema.subscriptions.status, "active"))
				.get(),
		]);

		return {
			totalUsers: userCount?.count ?? 0,
			totalInvoices: invoiceStats?.total ?? 0,
			totalRevenue: Number(invoiceStats?.totalRevenue ?? 0),
			paidUsers: paidUserCount?.count ?? 0,
		};
	}),

	listUsers: adminProcedure
		.input(
			z
				.object({
					limit: z.number().int().min(1).max(100).default(25),
					offset: z.number().int().min(0).default(0),
					search: z.string().trim().max(200).optional(),
					sort: z.enum(["newest", "oldest", "name", "email"]).default("newest"),
					status: z.enum(["all", "active", "banned"]).default("all"),
				})
				.optional(),
		)
		.query(async ({ ctx, input }) => {
			const { limit, offset, search, sort, status } = {
				limit: 25,
				offset: 0,
				sort: "newest" as const,
				status: "all" as const,
				...input,
			};
			const pattern = search ? `%${search.replace(/[%_\\]/g, "\\$&")}%` : null;
			const where = and(
				pattern
					? or(
							sql`${authSchema.user.email} LIKE ${pattern} ESCAPE '\\'`,
							sql`${authSchema.user.name} LIKE ${pattern} ESCAPE '\\'`,
						)
					: undefined,
				status === "banned"
					? eq(authSchema.user.banned, true)
					: status === "active"
						? or(
								eq(authSchema.user.banned, false),
								isNull(authSchema.user.banned),
							)
						: undefined,
			);
			const orderBy = {
				newest: desc(authSchema.user.createdAt),
				oldest: asc(authSchema.user.createdAt),
				name: asc(authSchema.user.name),
				email: asc(authSchema.user.email),
			}[sort];

			const [users, totalRow] = await Promise.all([
				ctx.db
					.select({
						id: authSchema.user.id,
						name: authSchema.user.name,
						email: authSchema.user.email,
						emailVerified: authSchema.user.emailVerified,
						role: authSchema.user.role,
						banned: authSchema.user.banned,
						banReason: authSchema.user.banReason,
						banExpires: authSchema.user.banExpires,
						createdAt: authSchema.user.createdAt,
					})
					.from(authSchema.user)
					.where(where)
					.orderBy(orderBy)
					.limit(limit)
					.offset(offset),
				ctx.db
					.select({ total: count() })
					.from(authSchema.user)
					.where(where)
					.get(),
			]);

			const subs =
				users.length === 0
					? []
					: await ctx.db
							.select({
								userId: billingSchema.subscriptions.userId,
								plan: billingSchema.subscriptions.plan,
								status: billingSchema.subscriptions.status,
								creditBalance: billingSchema.subscriptions.creditBalance,
							})
							.from(billingSchema.subscriptions)
							.where(
								inArray(
									billingSchema.subscriptions.userId,
									users.map((u) => u.id),
								),
							);
			const subMap = new Map(subs.map((s) => [s.userId, s]));

			return {
				total: totalRow?.total ?? 0,
				users: users.map((u) => ({
					...u,
					banned: Boolean(u.banned),
					plan: subMap.get(u.id)?.plan ?? "free",
					subscriptionStatus: subMap.get(u.id)?.status ?? "inactive",
					creditBalance: subMap.get(u.id)?.creditBalance ?? 0,
				})),
			};
		}),

	getActivity: adminProcedure.query(async ({ ctx }) => {
		const [recentSessions, recentInvoices, recentApiKeys] = await Promise.all([
			ctx.db
				.select({
					id: authSchema.session.id,
					userId: authSchema.session.userId,
					createdAt: authSchema.session.createdAt,
					ipAddress: authSchema.session.ipAddress,
				})
				.from(authSchema.session)
				.orderBy(desc(authSchema.session.createdAt))
				.limit(30),
			ctx.db
				.select({
					id: invoicesSchema.invoices.id,
					userId: invoicesSchema.invoices.userId,
					amountTotal: invoicesSchema.invoices.amountTotal,
					status: invoicesSchema.invoices.status,
					createdAt: invoicesSchema.invoices.createdAt,
				})
				.from(invoicesSchema.invoices)
				.orderBy(desc(invoicesSchema.invoices.createdAt))
				.limit(30),
			ctx.db
				.select({
					id: settingsSchema.apiKeys.id,
					userId: settingsSchema.apiKeys.userId,
					name: settingsSchema.apiKeys.name,
					keyPrefix: settingsSchema.apiKeys.keyPrefix,
					createdAt: settingsSchema.apiKeys.createdAt,
					lastUsedAt: settingsSchema.apiKeys.lastUsedAt,
				})
				.from(settingsSchema.apiKeys)
				.orderBy(desc(settingsSchema.apiKeys.createdAt))
				.limit(30),
		]);

		const allUserIds = [
			...new Set([
				...recentSessions.map((s) => s.userId),
				...(recentInvoices.map((i) => i.userId).filter(Boolean) as string[]),
				...recentApiKeys.map((k) => k.userId),
			]),
		];

		const users =
			allUserIds.length > 0
				? await ctx.db
						.select({
							id: authSchema.user.id,
							name: authSchema.user.name,
							email: authSchema.user.email,
						})
						.from(authSchema.user)
						.where(inArray(authSchema.user.id, allUserIds))
				: [];

		const userMap = new Map(users.map((u) => [u.id, u]));

		const signIns = recentSessions.map((s) => ({
			id: `session-${s.id}`,
			type: "sign_in" as const,
			eventType: "Sign in",
			action: "Session created",
			severity: "low" as const,
			sourceIp: s.ipAddress ?? "Unknown",
			destinationIp: "Dashboard",
			userId: s.userId,
			userName: userMap.get(s.userId)?.name ?? "Unknown",
			userEmail: userMap.get(s.userId)?.email ?? "",
			detail: s.ipAddress ? `from ${s.ipAddress}` : "new session",
			createdAt: s.createdAt,
		}));

		const payments = recentInvoices
			.filter((i) => i.status === "paid")
			.map((i) => ({
				id: `invoice-${i.id}`,
				type: "payment" as const,
				eventType: "Payment",
				action: "Invoice paid",
				severity: "medium" as const,
				sourceIp: "Stripe",
				destinationIp: "Billing webhook",
				userId: i.userId ?? "",
				userName: i.userId
					? (userMap.get(i.userId)?.name ?? "Unknown")
					: "Unknown",
				userEmail: i.userId ? (userMap.get(i.userId)?.email ?? "") : "",
				detail: `$${(i.amountTotal / 100).toFixed(2)}`,
				createdAt: i.createdAt,
			}));

		const apiKeys = recentApiKeys.map((k) => ({
			id: `api-key-${k.id}`,
			type: "api_key_created" as const,
			eventType: "API key",
			action: `Created ${k.name}`,
			severity: "medium" as const,
			sourceIp: "Dashboard",
			destinationIp: "API access",
			userId: k.userId,
			userName: userMap.get(k.userId)?.name ?? "Unknown",
			userEmail: userMap.get(k.userId)?.email ?? "",
			detail: `${k.keyPrefix}...`,
			createdAt: k.createdAt,
		}));

		return [...signIns, ...payments, ...apiKeys]
			.sort((a, b) => {
				const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
				const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
				return tb - ta;
			})
			.slice(0, 50);
	}),

	updateUserRole: adminProcedure
		.input(z.object({ userId: z.string(), role: z.enum(["user", "admin"]) }))
		.mutation(async ({ ctx, input }) => {
			// Don't allow demoting the last remaining admin — that would lock
			// everyone out of the admin surface.
			if (input.role === "user") {
				const target = await ctx.db
					.select({ role: authSchema.user.role })
					.from(authSchema.user)
					.where(eq(authSchema.user.id, input.userId))
					.get();

				if (target?.role === "admin") {
					const adminCount = await ctx.db
						.select({ count: count() })
						.from(authSchema.user)
						.where(eq(authSchema.user.role, "admin"))
						.get();

					if ((adminCount?.count ?? 0) <= 1) {
						throw new TRPCError({
							code: "BAD_REQUEST",
							message: "Cannot demote the last remaining admin",
						});
					}
				}
			}

			await ctx.db
				.update(authSchema.user)
				.set({ role: input.role, updatedAt: new Date() })
				.where(eq(authSchema.user.id, input.userId));
			return { success: true };
		}),
});
