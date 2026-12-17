import * as Sentry from "@sentry/react";
import type { AppRouter } from "@server/routers/index";
import { getBillingLimit } from "@shared/billing-limits";
import {
	MutationCache,
	QueryCache,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import { createTRPCReact } from "@trpc/react-query";
import { toast } from "sonner";
import i18n from "./i18n";

export const trpc = createTRPCReact<AppRouter>();

export const trpcClient = createTRPCClient<AppRouter>({
	links: [
		httpBatchLink({
			url: "/trpc",
		}),
	],
});

/** HTTP status carried by a tRPC client error, if any. */
export function getHttpStatus(error: unknown): number | undefined {
	return (error as { data?: { httpStatus?: number } } | null)?.data?.httpStatus;
}

// The router imports this module (through routes), so it can't be imported
// here; main.tsx registers the navigation instead.
let onUnauthorized: (() => void) | undefined;
export function setUnauthorizedHandler(handler: () => void) {
	onUnauthorized = handler;
}

let navigateTo: ((path: string) => void) | undefined;
export function setNavigationHandler(handler: (path: string) => void) {
	navigateTo = handler;
}

/**
 * Toast for a billing refusal (plan required / not enough credits) with an
 * action that fixes it. Returns false if the error isn't a billing refusal.
 * Call it from a mutation's own `onError` before showing a generic message.
 */
export function showBillingLimitToast(error: unknown): boolean {
	const limit = getBillingLimit(error);
	if (!limit) return false;
	const message = error instanceof Error ? error.message : "Upgrade required";
	toast.error(message, {
		action: {
			label:
				limit.reason === "plan_required"
					? i18n.t("billing.limit.upgrade", "Upgrade")
					: i18n.t("billing.limit.buyCredits", "Get credits"),
			onClick: () => navigateTo?.("/dashboard/billing/upgrade"),
		},
	});
	return true;
}

function handleGlobalError(error: unknown, source: string) {
	const status = getHttpStatus(error);
	if (status === 401) {
		onUnauthorized?.();
		return;
	}
	// 4xx are expected user/session states; 5xx and non-HTTP failures
	// (network, parse errors) are bugs worth reporting.
	if (status === undefined || status >= 500) {
		Sentry.captureException(error, { tags: { source } });
	}
}

export const queryClient = new QueryClient({
	queryCache: new QueryCache({
		onError: (error, query) => {
			handleGlobalError(error, "query-cache");
			// Only surface *background* refetch failures globally — initial-load
			// errors are already handled by each page's own error UI (e.g. the
			// dashboard retry banner), so toasting them here would double-signal.
			if (query.state.data !== undefined && getHttpStatus(error) !== 401) {
				toast.error(
					error instanceof Error
						? error.message
						: "Something went wrong while refreshing data.",
				);
			}
		},
	}),
	mutationCache: new MutationCache({
		onError: (error, _variables, _context, mutation) => {
			handleGlobalError(error, "mutation-cache");
			// Toast only for mutations that don't handle their own errors, so
			// call sites with an `onError` toast aren't double-signaled.
			if (mutation.options.onError || getHttpStatus(error) === 401) return;
			if (!showBillingLimitToast(error)) {
				toast.error(
					error instanceof Error ? error.message : "Something went wrong.",
				);
			}
		},
	}),
	defaultOptions: {
		queries: {
			staleTime: 30 * 1000,
			// Don't retry client errors (auth/permission/validation) — retrying a
			// 401/403/404 just delays the redirect and doubles load. Retry other
			// (network/5xx) failures once, and never in dev where retries only
			// hide the first failure.
			retry: (failureCount, error) => {
				if (import.meta.env.DEV) return false;
				const status = getHttpStatus(error);
				if (status && status >= 400 && status < 500) return false;
				return failureCount < 1;
			},
		},
	},
});

export { QueryClient, QueryClientProvider };
