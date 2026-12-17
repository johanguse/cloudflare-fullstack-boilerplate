import {
	clearStoredPlanSelection,
	clearStoredPromoCode,
} from "@client/lib/billing/marketing-params";
import { trpc } from "@client/lib/trpc-client";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

const ACTIVATION_POLL_MS = 1500;
const ACTIVATION_POLL_LIMIT_MS = 15_000;

/**
 * Handles the `?success=1&session_id=…` / `?canceled=1` return from Stripe
 * Checkout: claims the session (closing the redirect/webhook race), clears
 * the stored plan choice and promo code, strips the params, and reports
 * whether the page should briefly poll while webhooks converge.
 */
export function useCheckoutReturn(params: {
	success?: string;
	canceled?: string;
	sessionId?: string;
}) {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const handled = useRef(false);
	const [pollUntil, setPollUntil] = useState<number | null>(null);
	const verify = trpc.billing.verifyCheckoutSession.useMutation({
		onSuccess: (result) => {
			toast.success(
				result.mode === "payment"
					? t("billing.creditsAdded", "Credits added to your balance.")
					: t(
							"billing.activated",
							"Subscription activated! Welcome to your plan.",
						),
			);
			void utils.billing.invalidate();
		},
		onError: () => {
			// The webhook usually lands within seconds; keep polling meanwhile.
			setPollUntil(Date.now() + ACTIVATION_POLL_LIMIT_MS);
			toast.info(
				t("billing.activating", "Payment received. Activating your purchase…"),
			);
		},
	});

	useEffect(() => {
		if (handled.current || (!params.success && !params.canceled)) return;
		handled.current = true;

		if (params.success) {
			clearStoredPlanSelection();
			clearStoredPromoCode();
			if (params.sessionId) {
				verify.mutate({ sessionId: params.sessionId });
			} else {
				setPollUntil(Date.now() + ACTIVATION_POLL_LIMIT_MS);
			}
		} else {
			toast.info(t("billing.canceled", "Checkout was canceled."));
		}

		// Strip the params so a reload doesn't repeat this.
		const url = new URL(window.location.href);
		for (const key of ["success", "canceled", "session_id"]) {
			url.searchParams.delete(key);
		}
		window.history.replaceState(
			{},
			"",
			`${url.pathname}${url.search}${url.hash}`,
		);
	}, [params.success, params.canceled, params.sessionId, t, verify]);

	useEffect(() => {
		if (pollUntil === null) return;
		const timer = window.setTimeout(
			() => setPollUntil(null),
			Math.max(0, pollUntil - Date.now()),
		);
		return () => window.clearTimeout(timer);
	}, [pollUntil]);

	return {
		/** Pass to billing queries as `refetchInterval`. */
		refetchInterval: pollUntil !== null ? ACTIVATION_POLL_MS : false,
		isActivating: verify.isPending || pollUntil !== null,
	} as const;
}
