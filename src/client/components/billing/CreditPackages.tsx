import { Badge } from "@client/components/ui/badge";
import { Button } from "@client/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@client/components/ui/card";
import { Skeleton } from "@client/components/ui/skeleton";
import { formatNumber } from "@client/lib/formatters";
import { trpc } from "@client/lib/trpc-client";
import { Coins, Loader2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

const usd = (cents: number) =>
	new Intl.NumberFormat(undefined, {
		style: "currency",
		currency: "USD",
	}).format(cents / 100);

/** One-time credit top-ups (renders nothing when no package is active). */
export function CreditPackages() {
	const { t } = useTranslation();
	const packagesQuery = trpc.billing.listCreditPackages.useQuery();
	const [pendingId, setPendingId] = useState<string | null>(null);
	const checkout = trpc.billing.createCreditCheckoutSession.useMutation({
		onSuccess: ({ url }) => {
			if (url) window.location.href = url;
		},
		onError: (err) => {
			setPendingId(null);
			toast.error(err.message);
		},
	});

	const packages = packagesQuery.data ?? [];
	if (packagesQuery.isSuccess && packages.length === 0) return null;
	// Best value = lowest price per credit.
	const bestValueId = packages.reduce<{ id: string; ratio: number } | null>(
		(best, p) => {
			const ratio = p.priceInCents / p.credits;
			return !best || ratio < best.ratio ? { id: p.id, ratio } : best;
		},
		null,
	)?.id;

	return (
		<Card>
			<CardHeader>
				<CardTitle className="text-base">
					{t("billing.packs.title", "Top up credits")}
				</CardTitle>
				<CardDescription>
					{t(
						"billing.packs.desc",
						"One-time credit packs. They never expire and stack with your plan.",
					)}
				</CardDescription>
			</CardHeader>
			<CardContent>
				{packagesQuery.isPending ? (
					<div className="grid gap-3 sm:grid-cols-3">
						{[0, 1, 2].map((i) => (
							<Skeleton key={i} className="h-32" />
						))}
					</div>
				) : packagesQuery.isError ? (
					<div className="flex items-center justify-between gap-2 text-sm text-destructive">
						{t("billing.packs.loadFailed", "Couldn't load credit packs.")}
						<Button
							variant="outline"
							size="sm"
							onClick={() => packagesQuery.refetch()}
						>
							{t("common.retry", "Retry")}
						</Button>
					</div>
				) : (
					<ul className="grid gap-3 sm:grid-cols-3">
						{packages.map((pkg) => (
							<li
								key={pkg.id}
								className="relative flex flex-col gap-3 rounded-lg border p-4"
							>
								{pkg.id === bestValueId && packages.length > 1 && (
									<Badge className="absolute -top-2.5 right-3">
										{t("billing.packs.bestValue", "Best value")}
									</Badge>
								)}
								<div className="flex items-center gap-2">
									<Coins className="size-4 text-primary" aria-hidden="true" />
									<span className="font-medium">{pkg.name}</span>
								</div>
								<div>
									<p className="text-2xl font-semibold tabular-nums">
										{formatNumber(pkg.credits)}
									</p>
									<p className="text-xs text-muted-foreground">
										{t("billing.packs.credits", "credits")} ·{" "}
										{usd(pkg.priceInCents)}
									</p>
								</div>
								<Button
									variant="outline"
									size="sm"
									disabled={pendingId !== null}
									aria-busy={pendingId === pkg.id}
									onClick={() => {
										setPendingId(pkg.id);
										checkout.mutate({ packageId: pkg.id });
									}}
								>
									{pendingId === pkg.id && (
										<Loader2 className="size-4 animate-spin" />
									)}
									{t("billing.packs.buy", "Buy")}
								</Button>
							</li>
						))}
					</ul>
				)}
			</CardContent>
		</Card>
	);
}
