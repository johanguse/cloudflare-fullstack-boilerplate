import { escapeHtml, wrapEmailBody } from "./html-utils";
import { getEmailT, resolveLocale } from "./i18n";

export interface PaymentFailedEmailData {
	appName: string;
	dashboardUrl: string;
	locale?: string;
}

export function renderPaymentFailedEmail(data: PaymentFailedEmailData): string {
	const t = getEmailT(data.locale);
	const lang = resolveLocale(data.locale);
	const inner = `
<p style="margin:0 0 16px;">${escapeHtml(t.paymentFailed.body)}</p>
<p style="margin:0;"><a href="${escapeHtml(data.dashboardUrl)}" style="display:inline-block;background:#dc2626;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600;">${t.paymentFailed.cta}</a></p>`;
	return wrapEmailBody(
		data.appName,
		t.paymentFailed.title,
		inner,
		undefined,
		lang,
	);
}
