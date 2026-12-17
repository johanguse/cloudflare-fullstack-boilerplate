import { SettingsCard } from "@client/components/settings/SettingsCard";
import { Label } from "@client/components/ui/label";
import { Skeleton } from "@client/components/ui/skeleton";
import { Switch } from "@client/components/ui/switch";
import { trpc } from "@client/lib/trpc-client";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

type NotificationKey =
	| "notifyPaymentReceipt"
	| "notifyInvoice"
	| "notifyNfseIssued"
	| "notifyLowBalance"
	| "notifySubscriptionChanged";

export function NotificationPreferencesCard() {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const prefsQuery = trpc.settings.getNotifications.useQuery();
	const update = trpc.settings.updateNotifications.useMutation({
		// Optimistic toggle with rollback, so switches feel instant.
		onMutate: async (patch) => {
			await utils.settings.getNotifications.cancel();
			const previous = utils.settings.getNotifications.getData();
			if (previous) {
				utils.settings.getNotifications.setData(undefined, {
					...previous,
					...patch,
				});
			}
			return { previous };
		},
		onError: (_err, _patch, context) => {
			if (context?.previous) {
				utils.settings.getNotifications.setData(undefined, context.previous);
			}
			toast.error(
				t(
					"settings.notifications.saveFailed",
					"Couldn't save your preference.",
				),
			);
		},
		onSettled: () => utils.settings.getNotifications.invalidate(),
	});

	const items: Array<{ key: NotificationKey; label: string; desc: string }> = [
		{
			key: "notifyPaymentReceipt",
			label: t("settings.notifications.paymentReceipt", "Payment receipts"),
			desc: t(
				"settings.notifications.paymentReceiptDesc",
				"An email each time a payment succeeds.",
			),
		},
		{
			key: "notifyInvoice",
			label: t("settings.notifications.invoice", "Invoices"),
			desc: t(
				"settings.notifications.invoiceDesc",
				"A copy of each invoice when it's issued.",
			),
		},
		{
			key: "notifyNfseIssued",
			label: t("settings.notifications.nfse", "NFS-e issued"),
			desc: t(
				"settings.notifications.nfseDesc",
				"When a Brazilian service invoice (NFS-e) is issued.",
			),
		},
		{
			key: "notifyLowBalance",
			label: t("settings.notifications.lowBalance", "Low credit balance"),
			desc: t(
				"settings.notifications.lowBalanceDesc",
				"When your credits are about to run out.",
			),
		},
		{
			key: "notifySubscriptionChanged",
			label: t("settings.notifications.subscription", "Subscription changes"),
			desc: t(
				"settings.notifications.subscriptionDesc",
				"Upgrades, downgrades, cancellations and renewals.",
			),
		},
	];

	return (
		<SettingsCard
			title={t("settings.notifications.title", "Email notifications")}
			description={t(
				"settings.notifications.desc",
				"Choose which emails you receive. Security emails are always sent.",
			)}
		>
			{prefsQuery.isPending ? (
				<div className="space-y-3">
					{items.map((i) => (
						<Skeleton key={i.key} className="h-10 w-full" />
					))}
				</div>
			) : (
				<ul className="divide-y">
					{items.map(({ key, label, desc }) => (
						<li
							key={key}
							className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
						>
							<div>
								<Label htmlFor={`notif-${key}`} className="text-sm font-medium">
									{label}
								</Label>
								<p className="text-xs text-muted-foreground">{desc}</p>
							</div>
							<Switch
								id={`notif-${key}`}
								checked={prefsQuery.data?.[key] ?? true}
								onCheckedChange={(checked) => update.mutate({ [key]: checked })}
							/>
						</li>
					))}
				</ul>
			)}
		</SettingsCard>
	);
}
