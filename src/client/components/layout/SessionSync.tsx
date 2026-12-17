import { useSession } from "@client/lib/auth-client";
import i18n from "@client/lib/i18n";
import { resolveLanguage } from "@client/lib/languages";
import { queryClient, trpcClient } from "@client/lib/trpc-client";
import * as Sentry from "@sentry/react";
import posthog from "posthog-js";
import { useEffect, useRef } from "react";

/**
 * Keeps per-user client state in step with the Better Auth session:
 * - drops the React Query cache when a signed-in user goes away or changes,
 *   so the next account in this tab never sees the previous one's data
 * - attributes Sentry events and PostHog analytics to the signed-in user
 * - stores the UI language as the user's email locale
 */
/**
 * Emails are sent in the user's stored locale; align it with the language the
 * user is actually using in this browser.
 */
async function syncLocale() {
	try {
		const ui = resolveLanguage(i18n.language);
		const profile = await trpcClient.user.getProfile.query();
		if (profile.locale !== ui) {
			await trpcClient.user.updateLocale.mutate({ locale: ui });
		}
	} catch {
		// Best effort; the next language change retries.
	}
}

export function SessionSync() {
	const { data: session, isPending } = useSession();
	const userId = session?.user.id ?? null;
	const email = session?.user.email;
	const previousUserId = useRef<string | null>(null);

	useEffect(() => {
		if (isPending) return;
		const previous = previousUserId.current;
		previousUserId.current = userId;
		if (previous === userId) return;

		if (previous) queryClient.clear();

		if (userId) {
			Sentry.setUser({ id: userId });
			void syncLocale();
			if (posthog.__loaded) posthog.identify(userId, { email });
		} else {
			Sentry.setUser(null);
			if (posthog.__loaded && previous) posthog.reset();
		}
	}, [userId, email, isPending]);

	return null;
}
