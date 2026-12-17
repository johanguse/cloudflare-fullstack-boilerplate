import { useSession } from "@client/lib/auth-client";
import type { LanguageCode } from "@client/lib/languages";
import { trpc } from "@client/lib/trpc-client";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

/**
 * Switch the UI language and, when signed in, persist it so server-sent
 * emails (receipts, invoices, alerts) use the same language.
 */
export function useChangeLanguage() {
	const { i18n } = useTranslation();
	const { data: session } = useSession();
	const updateLocale = trpc.user.updateLocale.useMutation({
		// Failing to persist is non-fatal: the UI language already changed.
		onError: () => {},
	});
	const signedIn = Boolean(session?.user);

	return useCallback(
		(code: LanguageCode) => {
			void i18n.changeLanguage(code);
			if (signedIn) updateLocale.mutate({ locale: code });
		},
		[i18n, signedIn, updateLocale.mutate],
	);
}
