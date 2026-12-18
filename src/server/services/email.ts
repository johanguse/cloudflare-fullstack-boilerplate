import { renderChangeEmailConfirmation } from "../emails/change-email";
import { renderCheckoutAbandonedEmail } from "../emails/checkout-abandoned";
import { getEmailT } from "../emails/i18n";
import { renderInvoiceEmail } from "../emails/invoice";
import { renderLowBalanceAlertEmail } from "../emails/low-balance-alert";
import { renderNfseIssuedEmail } from "../emails/nfse-issued";
import { renderPaymentFailedEmail } from "../emails/payment-failed";
import { renderPaymentReceiptEmail } from "../emails/payment-receipt";
import {
	type RefundEmailKind,
	renderRefundConfirmationEmail,
} from "../emails/refund-confirmation";
import { renderResetPasswordEmail } from "../emails/reset-password";
import { renderSubscriptionChangedEmail } from "../emails/subscription-changed";
import { renderVerifyEmail } from "../emails/verify-email";
import { renderWelcomeEmail } from "../emails/welcome";
import type { AppConfig } from "../lib/config";
import type { AppEnv } from "../lib/types";

export interface EmailContact {
	email: string;
	name?: string | null;
}

export type EmailRecipient = string | EmailContact;

export interface SendEmailParams {
	to: EmailRecipient;
	fromName?: string;
	subject: string;
	html: string;
	text?: string;
}

export interface SendEmailResult {
	ok: boolean;
	messageId?: string;
	skipped?: boolean;
	error?: string;
	/** Cloudflare Email Service error code, e.g. `E_RATE_LIMIT_EXCEEDED`. */
	code?: string;
	/** Transient failure: the same send may succeed later. */
	retryable?: boolean;
}

/**
 * Binding errors that can succeed on retry (per the Email Service docs); all
 * other codes (validation, sender/recipient not allowed, suppressed, ...)
 * are permanent.
 */
const RETRYABLE_EMAIL_ERRORS = new Set([
	"E_EMAIL_SENDING_NOT_READY",
	"E_DELIVERY_FAILED",
	"E_RATE_LIMIT_EXCEEDED",
	"E_DAILY_LIMIT_EXCEEDED",
	"E_INTERNAL_SERVER_ERROR",
]);

function formatAddress(recipient: EmailRecipient): string | EmailAddress {
	if (typeof recipient === "string") return recipient;
	const name = recipient.name?.trim();
	return name ? { email: recipient.email, name } : recipient.email;
}

function formatAddressForLog(recipient: EmailRecipient): string {
	if (typeof recipient === "string") return recipient;
	const name = recipient.name?.trim();
	return name ? `${name} <${recipient.email}>` : recipient.email;
}

export function canSendWithCloudflareEmail(env: AppEnv): boolean {
	return Boolean(env.EMAIL);
}

/**
 * Sends mail via the Cloudflare `send_email` binding.
 * In development or when the binding is missing, logs and returns without throwing.
 */
export async function sendEmail(
	env: AppEnv,
	config: AppConfig,
	params: SendEmailParams,
): Promise<SendEmailResult> {
	const { to, fromName, subject, html, text } = params;
	const toLabel = formatAddressForLog(to);

	if (config.isDevelopment) {
		console.info(`[email][dev] to=${toLabel} subject=${subject}`);
		return { ok: true, skipped: true };
	}

	if (!env.EMAIL) {
		console.warn(
			`[email] No EMAIL binding — skipped send to ${toLabel} (${subject})`,
		);
		return { ok: false, skipped: true };
	}

	const senderName = (fromName ?? config.appName).trim();
	const from: string | EmailAddress = senderName
		? { email: config.fromEmail, name: senderName }
		: config.fromEmail;

	try {
		const response = await env.EMAIL.send({
			from,
			to: formatAddress(to),
			subject,
			html,
			text: text ?? stripHtml(html),
		});
		return { ok: true, messageId: response?.messageId };
	} catch (e) {
		const message = e instanceof Error ? e.message : String(e);
		const code = (e as { code?: unknown } | null)?.code;
		const errorCode = typeof code === "string" ? code : undefined;
		const retryable = errorCode ? RETRYABLE_EMAIL_ERRORS.has(errorCode) : false;
		console.error(
			`[email] send failed${errorCode ? ` (${errorCode})` : ""} to=${toLabel} subject=${subject}: ${message}`,
		);
		return { ok: false, error: message, code: errorCode, retryable };
	}
}

function stripHtml(html: string): string {
	return html
		.replace(/<[^>]+>/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 4000);
}

// --- High-level transactional sends ---

export async function sendWelcomeEmail(
	env: AppEnv,
	config: AppConfig,
	to: string,
	name: string,
	locale?: string,
) {
	const t = getEmailT(locale);
	const displayName = name.trim();
	const html = renderWelcomeEmail({
		appName: config.appName,
		name: displayName || "there",
		loginUrl: `${config.frontendUrl}/login`,
		locale,
	});
	return sendEmail(env, config, {
		to: displayName ? { email: to, name: displayName } : to,
		subject: t.welcome.subject(config.appName),
		html,
	});
}

export async function sendVerifyEmailLink(
	env: AppEnv,
	config: AppConfig,
	to: EmailRecipient,
	verifyUrl: string,
	locale?: string,
) {
	const t = getEmailT(locale);
	const html = renderVerifyEmail({
		appName: config.appName,
		verifyUrl,
		locale,
	});
	return sendEmail(env, config, {
		to,
		subject: t.verifyEmail.subject(config.appName),
		html,
	});
}

/** Sent to the *current* address before an email change goes ahead. */
export async function sendEmailChangeConfirmation(
	env: AppEnv,
	config: AppConfig,
	to: EmailRecipient,
	newEmail: string,
	confirmUrl: string,
	locale?: string,
) {
	const t = getEmailT(locale);
	const html = renderChangeEmailConfirmation({
		appName: config.appName,
		newEmail,
		confirmUrl,
		locale,
	});
	return sendEmail(env, config, {
		to,
		subject: t.changeEmail.subject(config.appName),
		html,
	});
}

export async function sendPasswordResetEmail(
	env: AppEnv,
	config: AppConfig,
	to: EmailRecipient,
	resetUrl: string,
	locale?: string,
) {
	const t = getEmailT(locale);
	const html = renderResetPasswordEmail({
		appName: config.appName,
		resetUrl,
		locale,
	});
	return sendEmail(env, config, {
		to,
		subject: t.resetPassword.subject(config.appName),
		html,
	});
}

export async function sendOtpEmail(
	env: AppEnv,
	config: AppConfig,
	to: EmailRecipient,
	otp: string,
	kind: string,
	locale?: string,
) {
	const t = getEmailT(locale);
	const html = `<!DOCTYPE html><html lang="${locale ?? "en"}"><body style="font-family:sans-serif;"><p>${t.otp.body(kind, config.appName)}</p><p style="font-size:28px;font-weight:700;letter-spacing:4px;">${otp}</p><p style="color:#666;font-size:13px;">${t.otp.footer}</p></body></html>`;
	return sendEmail(env, config, {
		to,
		subject: t.otp.subject(config.appName),
		html,
		text: `Your code: ${otp}`,
	});
}

export async function sendPaymentReceiptEmail(
	env: AppEnv,
	config: AppConfig,
	to: EmailRecipient,
	amountCents: number,
	currency: string,
	planName?: string,
	locale?: string,
) {
	const t = getEmailT(locale);
	const amountLabel = new Intl.NumberFormat(locale ?? "en", {
		style: "currency",
		currency: currency.toUpperCase(),
	}).format(amountCents / 100);
	const html = renderPaymentReceiptEmail({
		appName: config.appName,
		amountLabel,
		planName,
		dashboardUrl: `${config.frontendUrl}/dashboard/billing`,
		locale,
	});
	return sendEmail(env, config, {
		to,
		subject: t.paymentReceipt.subject(config.appName),
		html,
	});
}

export async function sendInvoiceNotificationEmail(
	env: AppEnv,
	config: AppConfig,
	to: EmailRecipient,
	args: {
		invoiceNumber: string;
		amountCents: number;
		currency: string;
		invoiceId: string;
		nfsePdfUrl?: string | null;
		locale?: string;
	},
) {
	const locale = args.locale;
	const t = getEmailT(locale);
	const amountLabel = new Intl.NumberFormat(locale ?? "en", {
		style: "currency",
		currency: args.currency.toUpperCase(),
	}).format(args.amountCents / 100);
	const base = config.frontendUrl.replace(/\/$/, "");
	const invoiceUrl = `${base}/dashboard/invoices/${args.invoiceId}`;

	const html = renderInvoiceEmail({
		appName: config.appName,
		invoiceNumber: args.invoiceNumber,
		amountLabel,
		invoiceUrl,
		nfseUrl: args.nfsePdfUrl ?? undefined,
		locale,
	});
	return sendEmail(env, config, {
		to,
		subject: t.invoice.subject(args.invoiceNumber, config.appName),
		html,
	});
}

export async function sendNfseIssuedEmail(
	env: AppEnv,
	config: AppConfig,
	to: EmailRecipient,
	args: {
		invoiceNumber: string;
		nfseNumber?: string | null;
		pdfUrl?: string | null;
		xmlUrl?: string | null;
		locale?: string;
	},
) {
	const locale = args.locale;
	const t = getEmailT(locale);
	const html = renderNfseIssuedEmail({
		appName: config.appName,
		invoiceNumber: args.invoiceNumber,
		nfseNumber: args.nfseNumber ?? undefined,
		pdfUrl: args.pdfUrl ?? undefined,
		xmlUrl: args.xmlUrl ?? undefined,
		locale,
	});
	return sendEmail(env, config, {
		to,
		subject: t.nfseIssued.subject(config.appName),
		html,
	});
}

export async function sendLowBalanceEmail(
	env: AppEnv,
	config: AppConfig,
	to: EmailRecipient,
	balance: number,
	threshold: number,
	locale?: string,
) {
	const t = getEmailT(locale);
	const html = renderLowBalanceAlertEmail({
		appName: config.appName,
		balance,
		threshold,
		billingUrl: `${config.frontendUrl}/dashboard/billing/upgrade`,
		locale,
	});
	return sendEmail(env, config, {
		to,
		subject: t.lowBalance.subject(config.appName),
		html,
	});
}

export async function sendCheckoutAbandonedEmail(
	env: AppEnv,
	config: AppConfig,
	to: EmailRecipient,
	plan: string | undefined,
	locale?: string,
) {
	const t = getEmailT(locale);
	const query = plan ? `?plan=${encodeURIComponent(plan)}` : "";
	const html = renderCheckoutAbandonedEmail({
		appName: config.appName,
		upgradeUrl: `${config.frontendUrl}/dashboard/billing/upgrade${query}`,
		locale,
	});
	return sendEmail(env, config, {
		to,
		subject: t.checkoutAbandoned.subject(config.appName),
		html,
	});
}

export async function sendSubscriptionChangedEmail(
	env: AppEnv,
	config: AppConfig,
	to: EmailRecipient,
	message: string,
	locale?: string,
) {
	const t = getEmailT(locale);
	const html = renderSubscriptionChangedEmail({
		appName: config.appName,
		message,
		dashboardUrl: `${config.frontendUrl}/dashboard/billing`,
		locale,
	});
	return sendEmail(env, config, {
		to,
		subject: t.subscriptionChanged.subject(config.appName),
		html,
	});
}

export async function sendPaymentFailedEmail(
	env: AppEnv,
	config: AppConfig,
	to: EmailRecipient,
	locale?: string,
) {
	const t = getEmailT(locale);
	const html = renderPaymentFailedEmail({
		appName: config.appName,
		dashboardUrl: `${config.frontendUrl}/dashboard/billing`,
		locale,
	});
	return sendEmail(env, config, {
		to,
		subject: t.paymentFailed.subject(config.appName),
		html,
	});
}

export async function sendRefundConfirmationEmail(
	env: AppEnv,
	config: AppConfig,
	to: EmailRecipient,
	args: {
		amountCents: number;
		currency: string;
		kind: RefundEmailKind;
		locale?: string;
	},
) {
	const locale = args.locale;
	const t = getEmailT(locale);
	const amountLabel = new Intl.NumberFormat(locale ?? "en", {
		style: "currency",
		currency: args.currency.toUpperCase(),
	}).format(args.amountCents / 100);
	const html = renderRefundConfirmationEmail({
		appName: config.appName,
		amountLabel,
		kind: args.kind,
		dashboardUrl: `${config.frontendUrl}/dashboard/billing`,
		locale,
	});
	return sendEmail(env, config, {
		to,
		subject: t.refundConfirmation.subject(config.appName),
		html,
	});
}
