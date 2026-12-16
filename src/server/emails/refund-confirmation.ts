import { escapeHtml, wrapEmailBody } from "./html-utils";
import { getEmailT, resolveLocale } from "./i18n";

export type RefundEmailKind =
	| "full_subscription"
	| "partial_subscription"
	| "credit_pack";

export interface RefundConfirmationEmailData {
	appName: string;
	amountLabel: string;
	kind: RefundEmailKind;
	dashboardUrl: string;
	locale?: string;
}

export function renderRefundConfirmationEmail(
	data: RefundConfirmationEmailData,
): string {
	const t = getEmailT(data.locale);
	const lang = resolveLocale(data.locale);
	const detail =
		data.kind === "full_subscription"
			? t.refundConfirmation.fullSubscription
			: data.kind === "partial_subscription"
				? t.refundConfirmation.partialSubscription
				: t.refundConfirmation.creditPack;
	const inner = `
<p style="margin:0 0 12px;"><strong>${escapeHtml(t.refundConfirmation.amount)}:</strong> ${escapeHtml(data.amountLabel)}</p>
<p style="margin:0 0 16px;">${escapeHtml(detail)}</p>
<p style="margin:0;"><a href="${escapeHtml(data.dashboardUrl)}" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600;">${t.refundConfirmation.cta}</a></p>`;
	return wrapEmailBody(
		data.appName,
		t.refundConfirmation.title,
		inner,
		undefined,
		lang,
	);
}
