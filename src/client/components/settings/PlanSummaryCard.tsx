import { SettingsCard } from "@client/components/settings/SettingsCard";
import { Badge } from "@client/components/ui/badge";
import { Button } from "@client/components/ui/button";
import { Skeleton } from "@client/components/ui/skeleton";
import { formatDate, formatNumber } from "@client/lib/formatters";
import { trpc } from "@client/lib/trpc-client";
import { Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";

export function PlanSummaryCard() {
	const { t } = useTranslation();
	const subQuery = trpc.billing.getSubscription.useQuery();
	const sub = subQuery.data;

	return (
		<SettingsCard
			title={t("settings.plan.title", "Usage & plan")}
			description={t(
				"settings.plan.desc",
				"Track your usage and manage your subscription.",
			)}
		>
			{subQuery.isPending ? (
				<div className="space-y-3">
					<Skeleton className="h-20 w-full" />
					<Skeleton className="h-9 w-48" />
				</div>
			) : (
				<div className="space-y-4">
					<dl className="space-y-2 rounded-lg border p-4 text-sm">
						<div className="flex items-center justify-between">
							<dt className="text-muted-foreground">
								{t("billing.currentPlan", "Current plan")}
							</dt>
							<dd>
								<Badge
									variant={sub?.entitled ? "default" : "secondary"}
									className="capitalize"
								>
									{sub?.plan ?? "free"}
								</Badge>
							</dd>
						</div>
						<div className="flex items-center justify-between border-t pt-2">
							<dt className="text-muted-foreground">
								{t("billing.credits", "Credits")}
							</dt>
							<dd className="font-medium tabular-nums">
								{formatNumber(sub?.creditBalance ?? 0)}
							</dd>
						</div>
						{sub?.currentPeriodEnd && (
							<div className="flex items-center justify-between">
								<dt className="text-muted-foreground">
									{sub.cancelAtPeriodEnd
										? t("billing.endsOn", "Ends on")
										: t("billing.renewsOn", "Renews on")}
								</dt>
								<dd className="font-medium">
									{formatDate(sub.currentPeriodEnd)}
								</dd>
							</div>
						)}
					</dl>
					<div className="flex flex-wrap gap-2">
						<Button
							size="sm"
							nativeButton={false}
							render={<Link to="/dashboard/billing/upgrade" />}
						>
							{t("billing.upgradePlan", "Upgrade plan")}
						</Button>
						<Button
							variant="outline"
							size="sm"
							nativeButton={false}
							render={<Link to="/dashboard/billing" />}
						>
							<ExternalLink className="size-3.5" />
							{t("settings.viewBilling", "View billing")}
						</Button>
					</div>
				</div>
			)}
		</SettingsCard>
	);
}
