import { escapeHtml, wrapEmailBody } from "./html-utils";
import { getEmailT, resolveLocale } from "./i18n";

export function renderCheckoutAbandonedEmail(data: {
	appName: string;
	upgradeUrl: string;
	locale?: string;
}): string {
	const t = getEmailT(data.locale);
	const inner = `
<p style="margin:0 0 16px;">${t.checkoutAbandoned.body}</p>
<p style="margin:0;"><a href="${escapeHtml(data.upgradeUrl)}" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600;">${t.checkoutAbandoned.cta}</a></p>`;
	return wrapEmailBody(
		data.appName,
		t.checkoutAbandoned.title,
		inner,
		t.checkoutAbandoned.footer,
		resolveLocale(data.locale),
	);
}
