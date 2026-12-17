import { escapeHtml, wrapEmailBody } from "./html-utils";
import { getEmailT, resolveLocale } from "./i18n";

export interface ChangeEmailData {
	appName: string;
	newEmail: string;
	confirmUrl: string;
	locale?: string;
}

export function renderChangeEmailConfirmation(data: ChangeEmailData): string {
	const t = getEmailT(data.locale);
	const lang = resolveLocale(data.locale);
	const inner = `
<p style="margin:0 0 16px;">${escapeHtml(t.changeEmail.body(data.newEmail))}</p>
<p style="margin:0;"><a href="${escapeHtml(data.confirmUrl)}" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600;">${t.changeEmail.cta}</a></p>`;
	return wrapEmailBody(
		data.appName,
		t.changeEmail.title,
		inner,
		t.changeEmail.footer,
		lang,
	);
}
