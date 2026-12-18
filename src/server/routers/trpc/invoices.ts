import { TRPCError } from "@trpc/server";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { detectTaxId, onlyDigits } from "../../../shared/brazil";
import * as invoiceSchema from "../../db/schema/invoices";
import { createAuthRateLimiter } from "../../lib/auth-security";
import { createAppConfig } from "../../lib/config";
import { protectedProcedure, router } from "../../lib/trpc";

/** Resend budget: a few per invoice per hour, a daily cap per user. */
export const INVOICE_EMAIL_LIMITS = {
	perInvoice: { window: 60 * 60, max: 3 },
	perUser: { window: 24 * 60 * 60, max: 30 },
} as const;

import { sendInvoiceNotificationEmail } from "../../services/email";
import {
	createManualInvoice,
	generateInvoiceHtml,
	listInvoices,
	storeInvoicePdf,
} from "../../services/invoices";
import { getNotificationPrefs } from "../../services/notification-prefs";
import { getUserLocale } from "../../services/user-locale";

const invoiceStatusEnum = z.enum([
	"draft",
	"issued",
	"paid",
	"cancelled",
	"overdue",
]);

export const invoicesRouter = router({
	// -------------------------------------------------------------------------
	// CF-102: paginated list with optional status filter
	// -------------------------------------------------------------------------
	list: protectedProcedure
		.input(
			z.object({
				limit: z.number().min(1).max(100).default(20),
				offset: z.number().min(0).default(0),
				status: invoiceStatusEnum.optional(),
			}),
		)
		.query(async ({ ctx, input }) => {
			const rows = await listInvoices(ctx.db, ctx.session.userId, {
				limit: input.limit,
				offset: input.offset,
				status: input.status,
			});

			const conditions = [
				eq(invoiceSchema.invoices.userId, ctx.session.userId),
			];
			if (input.status) {
				conditions.push(eq(invoiceSchema.invoices.status, input.status));
			}
			const totalResult = await ctx.db
				.select({ total: count() })
				.from(invoiceSchema.invoices)
				.where(and(...conditions))
				.get();

			return { rows, total: totalResult?.total ?? 0 };
		}),

	// -------------------------------------------------------------------------
	// CF-103: get single invoice with its items
	// -------------------------------------------------------------------------
	getById: protectedProcedure
		.input(z.object({ id: z.string() }))
		.query(async ({ ctx, input }) => {
			const invoice = await ctx.db
				.select()
				.from(invoiceSchema.invoices)
				.where(
					and(
						eq(invoiceSchema.invoices.id, input.id),
						eq(invoiceSchema.invoices.userId, ctx.session.userId),
					),
				)
				.get();

			if (!invoice) return null;

			const items = await ctx.db
				.select()
				.from(invoiceSchema.invoiceItems)
				.where(eq(invoiceSchema.invoiceItems.invoiceId, invoice.id))
				.orderBy(invoiceSchema.invoiceItems.createdAt)
				.all();

			return { ...invoice, items };
		}),

	// -------------------------------------------------------------------------
	// CF-104: downloadPdf — generate HTML, store in R2, return a serve URL
	// -------------------------------------------------------------------------
	downloadPdf: protectedProcedure
		.input(z.object({ id: z.string() }))
		.mutation(async ({ ctx, input }) => {
			const invoice = await ctx.db
				.select()
				.from(invoiceSchema.invoices)
				.where(
					and(
						eq(invoiceSchema.invoices.id, input.id),
						eq(invoiceSchema.invoices.userId, ctx.session.userId),
					),
				)
				.get();

			if (!invoice) throw new Error("Invoice not found");

			const items = await ctx.db
				.select()
				.from(invoiceSchema.invoiceItems)
				.where(eq(invoiceSchema.invoiceItems.invoiceId, invoice.id))
				.all();

			const html = generateInvoiceHtml(invoice, items);
			const r2Key = await storeInvoicePdf(ctx.env.STORAGE, invoice.id, html);

			// Persist the R2 key if not set yet
			if (!invoice.pdfR2Key) {
				await ctx.db
					.update(invoiceSchema.invoices)
					.set({ pdfR2Key: r2Key, updatedAt: new Date() })
					.where(eq(invoiceSchema.invoices.id, invoice.id));
			}

			return { downloadUrl: `/api/v1/invoices/${invoice.id}/download` };
		}),

	// -------------------------------------------------------------------------
	// resendEmail — sends to a customer address the user typed, so it is
	// throttled per invoice and per user to keep it from becoming a spam relay
	// that burns the sender domain's reputation.
	// -------------------------------------------------------------------------
	resendEmail: protectedProcedure
		.input(z.object({ id: z.string() }))
		.mutation(async ({ ctx, input }) => {
			const invoice = await ctx.db
				.select()
				.from(invoiceSchema.invoices)
				.where(
					and(
						eq(invoiceSchema.invoices.id, input.id),
						eq(invoiceSchema.invoices.userId, ctx.session.userId),
					),
				)
				.get();

			if (!invoice) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Invoice not found",
				});
			}
			if (!invoice.customerEmail) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "Invoice has no customer email",
				});
			}

			const prefs = await getNotificationPrefs(ctx.db, ctx.session.userId);
			if (!prefs.notifyInvoice) {
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Invoice emails are disabled in Settings → Notifications.",
				});
			}

			const limiter = createAuthRateLimiter(
				ctx.env.DB,
				ctx.env.BETTER_AUTH_SECRET,
			);
			for (const [key, rule] of [
				[`invoice-email:${invoice.id}`, INVOICE_EMAIL_LIMITS.perInvoice],
				[
					`invoice-email-user:${ctx.session.userId}`,
					INVOICE_EMAIL_LIMITS.perUser,
				],
			] as const) {
				const result = await limiter.consume(key, rule);
				if (!result.allowed) {
					throw new TRPCError({
						code: "TOO_MANY_REQUESTS",
						message: `Too many invoice emails. Try again in ${Math.ceil((result.retryAfter ?? 60) / 60)} min.`,
					});
				}
			}

			const config = createAppConfig(ctx.env);
			const locale = await getUserLocale(ctx.db, ctx.session.userId);
			const sent = await sendInvoiceNotificationEmail(
				ctx.env,
				config,
				{ email: invoice.customerEmail, name: invoice.customerName },
				{
					invoiceNumber: invoice.number,
					amountCents: invoice.amountTotal,
					currency: invoice.currency,
					invoiceId: invoice.id,
					locale,
				},
			);

			if (!sent.ok && !sent.skipped) {
				throw new TRPCError({
					code: sent.retryable ? "SERVICE_UNAVAILABLE" : "BAD_REQUEST",
					message: sent.retryable
						? "Email service is busy. Please try again shortly."
						: "The email could not be sent to this address.",
				});
			}
			if (!sent.ok) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "Email sending is not configured.",
				});
			}
			return { sent: true, messageId: sent.messageId ?? null };
		}),

	// -------------------------------------------------------------------------
	// CF-106: manual invoice creation
	// -------------------------------------------------------------------------
	create: protectedProcedure
		.input(
			z.object({
				customerName: z.string().min(1),
				customerEmail: z.string().email(),
				// CPF or CNPJ; stored as digits only.
				customerDocument: z
					.string()
					.trim()
					.optional()
					.refine((v) => !v || detectTaxId(v) !== null, {
						message: "Invalid CPF/CNPJ",
					})
					.transform((v) => (v ? onlyDigits(v) : undefined)),
				description: z.string().optional(),
				currency: z.string().length(3).default("BRL"),
				dueDate: z.string().optional(),
				items: z
					.array(
						z.object({
							description: z.string().min(1),
							quantity: z.number().int().positive(),
							unitAmount: z.number().int().positive(),
						}),
					)
					.min(1),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const invoice = await createManualInvoice(ctx.db, {
				userId: ctx.session.userId,
				customerName: input.customerName,
				customerEmail: input.customerEmail,
				customerDocument: input.customerDocument,
				description: input.description,
				currency: input.currency,
				dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
				items: input.items,
			});
			return invoice;
		}),

	// -------------------------------------------------------------------------
	// Issue a draft invoice
	// -------------------------------------------------------------------------
	issue: protectedProcedure
		.input(z.object({ id: z.string() }))
		.mutation(async ({ ctx, input }) => {
			await ctx.db
				.update(invoiceSchema.invoices)
				.set({ status: "issued", issuedAt: new Date(), updatedAt: new Date() })
				.where(
					and(
						eq(invoiceSchema.invoices.id, input.id),
						eq(invoiceSchema.invoices.userId, ctx.session.userId),
						eq(invoiceSchema.invoices.status, "draft"),
					),
				);
			return { success: true };
		}),

	// -------------------------------------------------------------------------
	// Cancel an invoice
	// -------------------------------------------------------------------------
	cancel: protectedProcedure
		.input(z.object({ id: z.string() }))
		.mutation(async ({ ctx, input }) => {
			await ctx.db
				.update(invoiceSchema.invoices)
				.set({
					status: "cancelled",
					cancelledAt: new Date(),
					updatedAt: new Date(),
				})
				.where(
					and(
						eq(invoiceSchema.invoices.id, input.id),
						eq(invoiceSchema.invoices.userId, ctx.session.userId),
					),
				);
			return { success: true };
		}),
});
