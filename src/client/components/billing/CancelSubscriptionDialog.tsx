import { ConfirmDialog } from "@client/components/ui/confirm-dialog";
import { formatDate } from "@client/lib/formatters";
import { trpc } from "@client/lib/trpc-client";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

export function CancelSubscriptionDialog({
	open,
	onOpenChange,
	periodEnd,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	periodEnd: Date | string | null;
}) {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const cancel = trpc.billing.cancelSubscription.useMutation({
		onSuccess: () => {
			onOpenChange(false);
			toast.success(
				t(
					"billing.cancel.done",
					"Your subscription will end at the period end.",
				),
			);
			void utils.billing.invalidate();
		},
		onError: (err) => toast.error(err.message),
	});

	return (
		<ConfirmDialog
			open={open}
			onOpenChange={onOpenChange}
			destructive
			isLoading={cancel.isPending}
			title={t("billing.cancel.title", "Cancel your subscription?")}
			description={
				periodEnd
					? t("billing.cancel.descWithDate", {
							defaultValue:
								"You'll keep your plan and remaining credits until {{date}}, then move to the Free plan. You can resume any time before then.",
							date: formatDate(periodEnd),
						})
					: t(
							"billing.cancel.desc",
							"You'll keep your plan until the end of the billing period, then move to the Free plan.",
						)
			}
			confirmText={t("billing.cancel.confirm", "Cancel subscription")}
			cancelText={t("billing.cancel.keep", "Keep subscription")}
			onConfirm={() => cancel.mutate()}
		/>
	);
}
