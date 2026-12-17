import { useSession } from "@client/lib/auth-client";
import { queryClient } from "@client/lib/trpc-client";
import * as Sentry from "@sentry/react";
import posthog from "posthog-js";
import { useEffect, useRef } from "react";

/**
 * Keeps per-user client state in step with the Better Auth session:
 * - drops the React Query cache when a signed-in user goes away or changes,
 *   so the next account in this tab never sees the previous one's data
 * - attributes Sentry events and PostHog analytics to the signed-in user
 */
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
			if (posthog.__loaded) posthog.identify(userId, { email });
		} else {
			Sentry.setUser(null);
			if (posthog.__loaded && previous) posthog.reset();
		}
	}, [userId, email, isPending]);

	return null;
}
