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
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@client/components/ui/table";
import { formatDate } from "@client/lib/formatters";
import { trpc } from "@client/lib/trpc-client";
import { createFileRoute } from "@tanstack/react-router";
import { CreditCard, Download } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

export const Route = createFileRoute("/(protected)/dashboard/billing/history")({
	component: BillingHistoryPage,
});

const PAGE_SIZE = 20;

const txTypeVariant: Record<
	string,
	"default" | "secondary" | "destructive" | "outline"
> = {
	purchase: "default",
	subscription_grant: "secondary",
	usage: "outline",
	refund: "default",
	adjustment: "secondary",
};

function BillingHistoryPage() {
	const { t } = useTranslation();
	const [page, setPage] = useState(0);
	const historyQuery = trpc.billing.getHistory.useQuery({
		limit: PAGE_SIZE,
		offset: page * PAGE_SIZE,
	});

	const rows = historyQuery.data ?? [];

	return (
		<div className="w-full space-y-6">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h1 className="text-2xl font-semibold tracking-tight">
						{t("history.title", "Credit history")}
					</h1>
					<p className="text-sm text-muted-foreground">
						{t("history.subtitle", "Full log of your credit transactions")}
					</p>
				</div>
				<Button
					variant="outline"
					size="sm"
					nativeButton={false}
					render={<a href="/api/v1/credits/transactions.csv" download />}
				>
					<Download className="size-3.5" aria-hidden="true" />
					{t("history.exportCsv", "Export CSV")}
				</Button>
			</div>

			<Card>
				<CardHeader>
					<CardTitle className="text-base">
						{t("history.tableTitle", "Transactions")}
					</CardTitle>
					<CardDescription>
						{t("history.tableDesc", "All credit debits and additions")}
					</CardDescription>
				</CardHeader>
				<CardContent>
					{historyQuery.isLoading ? (
						<div className="space-y-2">
							{[1, 2, 3, 4, 5].map((i) => (
								<Skeleton key={i} className="h-12 w-full" />
							))}
						</div>
					) : rows.length === 0 ? (
						<div className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
							<CreditCard className="size-10 opacity-30" />
							<p className="text-sm">
								{t("history.noTransactions", "No transactions yet")}
							</p>
							<p className="text-xs">
								{t(
									"history.noTransactionsDesc",
									"Your credit history will appear here",
								)}
							</p>
						</div>
					) : (
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>
										{t("history.headers.description", "Description")}
									</TableHead>
									<TableHead>{t("history.headers.type", "Type")}</TableHead>
									<TableHead>{t("history.headers.date", "Date")}</TableHead>
									<TableHead className="text-right">
										{t("history.headers.credits", "Credits")}
									</TableHead>
									<TableHead className="text-right">
										{t("history.headers.balanceAfter", "Balance after")}
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{rows.map((tx) => (
									<TableRow key={tx.id}>
										<TableCell className="max-w-[200px] truncate text-sm">
											{tx.description}
										</TableCell>
										<TableCell>
											<Badge
												variant={txTypeVariant[tx.type] ?? "outline"}
												className="text-xs"
											>
												{t(`history.types.${tx.type}`, tx.type)}
											</Badge>
										</TableCell>
										<TableCell className="text-xs text-muted-foreground">
											{tx.createdAt ? formatDate(tx.createdAt) : "—"}
										</TableCell>
										<TableCell className="text-right">
											<span
												className={`font-mono text-sm font-semibold ${tx.amount > 0 ? "text-green-600" : "text-destructive"}`}
											>
												{tx.amount > 0 ? "+" : ""}
												{tx.amount}
											</span>
										</TableCell>
										<TableCell className="text-right font-mono text-sm text-muted-foreground">
											{tx.balanceAfter}
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					)}
				</CardContent>
				{rows.length === PAGE_SIZE && (
					<div className="flex justify-between border-t px-4 py-3">
						<Button
							variant="outline"
							size="sm"
							disabled={page === 0}
							onClick={() => setPage((p) => p - 1)}
						>
							{t("history.previous", "Previous")}
						</Button>
						<Button
							variant="outline"
							size="sm"
							disabled={rows.length < PAGE_SIZE}
							onClick={() => setPage((p) => p + 1)}
						>
							{t("history.next", "Next")}
						</Button>
					</div>
				)}
			</Card>
		</div>
	);
}
