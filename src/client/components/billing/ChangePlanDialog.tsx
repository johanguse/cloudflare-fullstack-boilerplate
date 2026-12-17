import { ConfirmDialog } from "@client/components/ui/confirm-dialog";
import { Skeleton } from "@client/components/ui/skeleton";
import { formatDate } from "@client/lib/formatters";
import { trpc } from "@client/lib/trpc-client";
import { type BillingCycle, getPlan, type PaidPlanId } from "@shared/plans";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

const money = (cents: number, currency: string) =>
	new Intl.NumberFormat(undefined, {
		style: "currency",
		currency: currency.toUpperCase(),
	}).format(cents / 100);

/** Confirms a plan switch for existing subscribers, with a price preview. */
export function ChangePlanDialog({
	target,
	onOpenChange,
}: {
	target: { plan: PaidPlanId; billingCycle: BillingCycle } | null;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const preview = trpc.billing.previewPlanChange.useQuery(
		target ?? { plan: "starter", billingCycle: "monthly" },
		{ enabled: target !== null, retry: false },
	);
	const change = trpc.billing.changePlan.useMutation({
		onSuccess: (result) => {
			onOpenChange(false);
			toast.success(
				result.status === "scheduled" && result.effectiveAt
					? t("billing.change.scheduled", {
							defaultValue: "Your plan will change on {{date}}.",
							date: formatDate(result.effectiveAt),
						})
					: result.status === "pending_payment"
						? t(
								"billing.change.pendingPayment",
								"We're confirming your payment. Your plan updates as soon as it goes through.",
							)
						: t("billing.change.applied", "Your plan was updated."),
			);
			void utils.billing.invalidate();
		},
		onError: (err) => toast.error(err.message),
	});

	const planName = target ? getPlan(target.plan).name : "";
	const data = preview.data;

	let description: React.ReactNode = <Skeleton className="h-10 w-full" />;
	if (preview.isError) {
		description = preview.error.message;
	} else if (data) {
		description =
			data.kind === "downgrade"
				? t("billing.change.downgradeDesc", {
						defaultValue:
							"You'll keep your current plan until {{date}}, then switch to {{plan}}. No charge today.",
						date: data.effectiveAt ? formatDate(data.effectiveAt) : "",
						plan: planName,
					})
				: data.kind === "same"
					? t(
							"billing.change.sameDesc",
							"This keeps your current plan and undoes any pending change.",
						)
					: t("billing.change.upgradeDesc", {
							defaultValue:
								"You'll switch to {{plan}} now and be charged {{amount}} today (prorated for the rest of this period).",
							plan: planName,
							amount: money(data.amountDueNow, data.currency),
						});
	}

	return (
		<ConfirmDialog
			open={target !== null}
			onOpenChange={onOpenChange}
			isLoading={change.isPending}
			disabled={!data || preview.isError}
			title={t("billing.change.title", {
				defaultValue: "Switch to {{plan}}?",
				plan: planName,
			})}
			description={description}
			confirmText={
				data?.kind === "downgrade"
					? t("billing.change.confirmScheduled", "Schedule change")
					: t("billing.change.confirm", "Confirm change")
			}
			onConfirm={() => target && change.mutate(target)}
		/>
	);
}
