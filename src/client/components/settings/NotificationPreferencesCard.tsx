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
					"settings.notificationPrefs.saveFailed",
					"Couldn't save your preference.",
				),
			);
		},
		onSettled: () => utils.settings.getNotifications.invalidate(),
	});

	const items: Array<{ key: NotificationKey; label: string; desc: string }> = [
		{
			key: "notifyPaymentReceipt",
			label: t("settings.notificationPrefs.paymentReceipt", "Payment receipts"),
			desc: t(
				"settings.notificationPrefs.paymentReceiptDesc",
				"An email each time a payment succeeds.",
			),
		},
		{
			key: "notifyInvoice",
			label: t("settings.notificationPrefs.invoice", "Invoices"),
			desc: t(
				"settings.notificationPrefs.invoiceDesc",
				"A copy of each invoice when it's issued.",
			),
		},
		{
			key: "notifyNfseIssued",
			label: t("settings.notificationPrefs.nfse", "NFS-e issued"),
			desc: t(
				"settings.notificationPrefs.nfseDesc",
				"When a Brazilian service invoice (NFS-e) is issued.",
			),
		},
		{
			key: "notifyLowBalance",
			label: t("settings.notificationPrefs.lowBalance", "Low credit balance"),
			desc: t(
				"settings.notificationPrefs.lowBalanceDesc",
				"When your credits are about to run out.",
			),
		},
		{
			key: "notifySubscriptionChanged",
			label: t(
				"settings.notificationPrefs.subscription",
				"Subscription changes",
			),
			desc: t(
				"settings.notificationPrefs.subscriptionDesc",
				"Upgrades, downgrades, cancellations and renewals.",
			),
		},
	];

	return (
		<SettingsCard
			title={t("settings.notificationPrefs.title", "Email notifications")}
			description={t(
				"settings.notificationPrefs.desc",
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
