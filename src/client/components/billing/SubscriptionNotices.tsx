import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@client/components/ui/alert";
import { Button } from "@client/components/ui/button";
import { formatDate } from "@client/lib/formatters";
import { trpc } from "@client/lib/trpc-client";
import { getPlan } from "@shared/plans";
import { AlertTriangle, CalendarClock, Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

function usePortal() {
	return trpc.billing.getPortalUrl.useMutation({
		onSuccess: ({ url }) => {
			if (url) window.location.href = url;
		},
		onError: (err) => toast.error(err.message),
	});
}

/**
 * Past-due warning with a direct path to fix the payment method. Rendered in
 * the dashboard layout so it's visible everywhere until resolved.
 */
export function PastDueBanner() {
	const { t } = useTranslation();
	const { data } = trpc.billing.getSubscription.useQuery();
	const portal = usePortal();
	if (data?.status !== "past_due") return null;

	return (
		<Alert variant="destructive" className="rounded-none border-x-0 border-t-0">
			<AlertTriangle aria-hidden="true" />
			<AlertTitle>
				{t("billing.pastDue.title", "Your last payment failed")}
			</AlertTitle>
			<AlertDescription className="flex flex-wrap items-center justify-between gap-2">
				<span>
					{t(
						"billing.pastDue.desc",
						"Update your payment method to keep your plan. We'll retry automatically.",
					)}
				</span>
				<Button
					size="sm"
					variant="outline"
					disabled={portal.isPending}
					onClick={() => portal.mutate()}
				>
					{portal.isPending && <Loader2 className="size-4 animate-spin" />}
					{t("billing.pastDue.action", "Update payment method")}
				</Button>
			</AlertDescription>
		</Alert>
	);
}

/** Pending downgrade or cancellation, with a one-click undo. */
export function SubscriptionChangeNotice() {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const { data: sub } = trpc.billing.getSubscription.useQuery();
	const onSuccess = () => {
		toast.success(t("billing.keptPlan", "You're keeping your current plan."));
		void utils.billing.invalidate();
	};
	const onError = (err: { message: string }) => toast.error(err.message);
	const keepPlan = trpc.billing.cancelScheduledChange.useMutation({
		onSuccess,
		onError,
	});
	const reactivate = trpc.billing.reactivateSubscription.useMutation({
		onSuccess,
		onError,
	});

	if (!sub) return null;

	if (sub.cancelAtPeriodEnd) {
		return (
			<Alert>
				<CalendarClock aria-hidden="true" />
				<AlertTitle>
					{t("billing.cancelPending.title", "Your subscription is ending")}
				</AlertTitle>
				<AlertDescription className="flex flex-wrap items-center justify-between gap-2">
					<span>
						{sub.currentPeriodEnd
							? t("billing.cancelPending.desc", {
									defaultValue:
										"You keep access until {{date}}. Changed your mind?",
									date: formatDate(sub.currentPeriodEnd),
								})
							: t(
									"billing.cancelsAtEnd",
									"Your subscription will be canceled at the end of the billing period.",
								)}
					</span>
					<Button
						size="sm"
						disabled={reactivate.isPending}
						onClick={() => reactivate.mutate()}
					>
						{reactivate.isPending && (
							<Loader2 className="size-4 animate-spin" />
						)}
						{t("billing.reactivate", "Keep my subscription")}
					</Button>
				</AlertDescription>
			</Alert>
		);
	}

	if (sub.scheduledPlan) {
		return (
			<Alert>
				<CalendarClock aria-hidden="true" />
				<AlertTitle>
					{t("billing.scheduled.title", {
						defaultValue: "Switching to {{plan}}",
						plan: getPlan(sub.scheduledPlan).name,
					})}
				</AlertTitle>
				<AlertDescription className="flex flex-wrap items-center justify-between gap-2">
					<span>
						{sub.scheduledChangeAt
							? t("billing.scheduled.desc", {
									defaultValue:
										"Your plan changes on {{date}}. Until then you keep your current plan.",
									date: formatDate(sub.scheduledChangeAt),
								})
							: null}
					</span>
					<Button
						size="sm"
						variant="outline"
						disabled={keepPlan.isPending}
						onClick={() => keepPlan.mutate()}
					>
						{keepPlan.isPending && <Loader2 className="size-4 animate-spin" />}
						{t("billing.scheduled.keep", "Keep current plan")}
					</Button>
				</AlertDescription>
			</Alert>
		);
	}

	return null;
}
