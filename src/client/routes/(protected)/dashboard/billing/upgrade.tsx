import { ChangePlanDialog } from "@client/components/billing/ChangePlanDialog";
import { PromoCodeBadge } from "@client/components/billing/PromoCodeBadge";
import { SubscriptionChangeNotice } from "@client/components/billing/SubscriptionNotices";
import { TrialOfferCard } from "@client/components/billing/TrialOfferCard";
import { Alert, AlertDescription } from "@client/components/ui/alert";
import { Badge } from "@client/components/ui/badge";
import { Button } from "@client/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@client/components/ui/card";
import { Label } from "@client/components/ui/label";
import { Skeleton } from "@client/components/ui/skeleton";
import { Switch } from "@client/components/ui/switch";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@client/components/ui/table";
import {
	getStoredPlanSelection,
	getStoredPromoCode,
} from "@client/lib/billing/marketing-params";
import { formatNumber } from "@client/lib/formatters";
import { trpc } from "@client/lib/trpc-client";
import { cn } from "@client/lib/utils";
import { classifyPlanChange } from "@shared/plan-change";
import {
	type BillingCycle,
	getPlan,
	maxYearlySavingPercent,
	type PaidPlanId,
	type PlanId,
	TRIAL,
	yearlySavingPercent,
} from "@shared/plans";
import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, Check, Loader2, Zap } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

export const Route = createFileRoute("/(protected)/dashboard/billing/upgrade")({
	component: UpgradePage,
});

const usd = (cents: number) =>
	new Intl.NumberFormat(undefined, {
		style: "currency",
		currency: "USD",
		minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
	}).format(cents / 100);

function UpgradePage() {
	const { t } = useTranslation();
	// A plan chosen on a marketing link (?plan=&billing=) preselects the view.
	const [initialSelection] = useState(() => getStoredPlanSelection());
	const [billingCycle, setBillingCycle] = useState<BillingCycle>(
		initialSelection?.billingCycle ?? "monthly",
	);
	const [changeTarget, setChangeTarget] = useState<{
		plan: PaidPlanId;
		billingCycle: BillingCycle;
	} | null>(null);
	const [pendingPlan, setPendingPlan] = useState<PlanId | null>(null);
	const plansQuery = trpc.billing.listPlans.useQuery();
	const subQuery = trpc.billing.getSubscription.useQuery();
	const checkout = trpc.billing.createCheckoutSession.useMutation({
		onSuccess: ({ url }) => {
			if (url) window.location.href = url;
			else toast.error(t("upgrade.noCheckoutUrl", "No checkout URL returned"));
		},
		onError: (err) => {
			setPendingPlan(null);
			toast.error(
				err.message ??
					t("upgrade.failedToStartCheckout", "Failed to start checkout"),
			);
		},
	});

	const plans = plansQuery.data ?? [];
	const sub = subQuery.data;
	const subscribed = Boolean(sub?.stripeSubscriptionId && sub.plan !== "free");
	// A no-card trial isn't a purchase: trial users can buy any plan,
	// including the one they're trying.
	const currentPlan: PlanId = sub?.entitled && !sub.isTrial ? sub.plan : "free";
	const currentCycle: BillingCycle = sub?.billingCycle ?? "monthly";
	const anyPaidAvailable = plans.some(
		(p) => p.id !== "free" && (p.available.monthly || p.available.annual),
	);
	const savingPercent = maxYearlySavingPercent();

	const actionFor = (planId: PlanId) => {
		const plan = plans.find((p) => p.id === planId);
		const available = plan?.available[billingCycle] ?? false;
		if (planId === "free" && sub?.isTrial && sub.entitled) {
			return { kind: "none" as const };
		}
		const isCurrent =
			planId === currentPlan &&
			(planId === "free" || !subscribed || currentCycle === billingCycle);
		if (isCurrent) return { kind: "current" as const };
		if (planId === "free") {
			return { kind: subscribed ? ("cancel" as const) : ("none" as const) };
		}
		if (!available) return { kind: "unavailable" as const };
		if (!subscribed) return { kind: "checkout" as const };
		const change = classifyPlanChange(
			{ plan: currentPlan, billingCycle: currentCycle },
			{ plan: planId, billingCycle },
		);
		return {
			kind:
				change === "downgrade" ? ("downgrade" as const) : ("upgrade" as const),
		};
	};

	const choose = (planId: PlanId) => {
		if (planId === "free") return;
		const action = actionFor(planId);
		if (action.kind === "checkout") {
			setPendingPlan(planId);
			checkout.mutate({
				plan: planId,
				billingCycle,
				promotionCode: getStoredPromoCode() ?? undefined,
				returnTo: "/dashboard/billing",
			});
		} else if (action.kind === "upgrade" || action.kind === "downgrade") {
			setChangeTarget({ plan: planId, billingCycle });
		}
	};

	const buttonLabel = (planId: PlanId) => {
		const action = actionFor(planId);
		switch (action.kind) {
			case "current":
				return t("upgrade.currentPlan", "Current plan");
			case "unavailable":
				return t("upgrade.notConfigured", "Not available");
			case "downgrade":
				return t("upgrade.switchDown", "Switch plan");
			case "cancel":
				return t("upgrade.cancelFromBilling", "Cancel from Billing");
			case "none":
				return t("upgrade.free", "Free forever");
			default:
				return subscribed
					? t("upgrade.switchUp", "Upgrade")
					: t("upgrade.upgrade", "Get started");
		}
	};

	const renderAction = (
		planId: PlanId,
		popular: boolean | undefined,
		size?: "sm",
	) => {
		const action = actionFor(planId);
		const disabled =
			action.kind === "current" ||
			action.kind === "unavailable" ||
			action.kind === "none" ||
			action.kind === "cancel" ||
			checkout.isPending;
		return (
			<Button
				size={size}
				className="w-full"
				variant={popular && !disabled ? "default" : "outline"}
				disabled={disabled}
				aria-busy={pendingPlan === planId}
				onClick={() => choose(planId)}
			>
				{pendingPlan === planId && (
					<Loader2 className="size-3.5 animate-spin" />
				)}
				{buttonLabel(planId)}
			</Button>
		);
	};

	return (
		<div className="w-full space-y-6">
			<div>
				<h1 className="text-2xl font-semibold tracking-tight">
					{t("upgrade.title", "Upgrade your plan")}
				</h1>
				<p className="text-sm text-muted-foreground">
					{t(
						"upgrade.subtitle",
						"Choose the plan that fits your needs. Credits never expire.",
					)}
				</p>
			</div>

			<SubscriptionChangeNotice />
			<TrialOfferCard />
			{!subscribed && <PromoCodeBadge />}

			{plansQuery.isSuccess && !anyPaidAvailable && (
				<Alert>
					<AlertTriangle className="size-4" />
					<AlertDescription>
						{t(
							"upgrade.stripeNotConfigured",
							"Paid plans aren't configured yet. Set the STRIPE_PRICE_* variables on the server to enable them.",
						)}
					</AlertDescription>
				</Alert>
			)}

			<div className="flex justify-end">
				<BillingCycleToggle
					id="cards-annual-billing"
					billingCycle={billingCycle}
					setBillingCycle={setBillingCycle}
					savingPercent={savingPercent}
				/>
			</div>

			{plansQuery.isPending ? (
				<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
					{[0, 1, 2, 3, 4].map((i) => (
						<Skeleton key={i} className="h-72" />
					))}
				</div>
			) : (
				<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
					{plans.map((plan) => {
						const isCurrent = actionFor(plan.id).kind === "current";
						const highlighted = initialSelection?.plan === plan.id;
						const price =
							billingCycle === "annual"
								? plan.annualMonthlyPriceInCents
								: plan.monthlyPriceInCents;
						const saving = yearlySavingPercent(
							plan.monthlyPriceInCents,
							plan.annualMonthlyPriceInCents,
						);
						return (
							<Card
								key={plan.id}
								className={cn(
									"relative flex flex-col",
									(plan.popular || highlighted) && "border-primary shadow-md",
									isCurrent && "bg-muted/30",
								)}
							>
								{(plan.popular || highlighted) && (
									<div className="absolute -top-3 left-1/2 -translate-x-1/2">
										<Badge className="gap-1">
											<Zap className="size-3" />
											{highlighted
												? t("upgrade.yourPick", "Your pick")
												: t("upgrade.mostPopular", "Most popular")}
										</Badge>
									</div>
								)}
								<CardHeader className="pb-2">
									<CardTitle className="text-base">{plan.name}</CardTitle>
									<CardDescription>
										<span className="text-2xl font-bold text-foreground tabular-nums">
											{usd(price)}
										</span>
										{plan.id !== "free" && (
											<span className="text-sm text-muted-foreground">
												{t("upgrade.perMonth", "/month")}
											</span>
										)}
										{billingCycle === "annual" && saving > 0 && (
											<span className="mt-1 block text-xs text-emerald-600 dark:text-emerald-400">
												{t("upgrade.billedAnnually", {
													defaultValue: "Billed annually · save {{percent}}%",
													percent: saving,
												})}
											</span>
										)}
									</CardDescription>
								</CardHeader>
								<CardContent className="flex-1 space-y-2 pb-4">
									<p className="text-xs text-muted-foreground">
										{plan.description}
									</p>
									{plan.features.map((f) => (
										<div key={f} className="flex items-center gap-2 text-sm">
											<Check
												className="size-3.5 shrink-0 text-emerald-500"
												aria-hidden="true"
											/>
											{f}
										</div>
									))}
								</CardContent>
								<CardFooter>{renderAction(plan.id, plan.popular)}</CardFooter>
							</Card>
						);
					})}
				</div>
			)}

			{plans.length > 0 && (
				<Card>
					<CardContent className="overflow-x-auto p-0">
						<Table className="min-w-[900px]">
							<TableHeader>
								<TableRow>
									<TableHead className="w-48 px-5">
										{t("upgrade.compare", "Compare plans")}
									</TableHead>
									{plans.map((plan) => (
										<TableHead key={plan.id} className="px-5">
											{plan.name}
										</TableHead>
									))}
								</TableRow>
							</TableHeader>
							<TableBody>
								<ComparisonRow
									label={t("upgrade.credits", "Credits per month")}
									values={plans.map((p) => formatNumber(p.creditsPerMonth))}
								/>
								<ComparisonRow
									label={t("upgrade.websites", "Websites")}
									values={plans.map((p) => p.limits.websites)}
								/>
								<ComparisonRow
									label={t("upgrade.autoUpdates", "Auto-updates")}
									values={plans.map((p) => p.limits.updateFrequency)}
								/>
								<ComparisonRow
									label={t("upgrade.support", "Support")}
									values={plans.map((p) => p.limits.support)}
								/>
								<ComparisonRow
									label={t("upgrade.apiAccess", "API access")}
									values={plans.map((p) => p.limits.apiAccess)}
								/>
								<ComparisonRow
									label={t("upgrade.teamManagement", "Team management")}
									values={plans.map((p) => p.limits.teamManagement)}
								/>
								<TableRow className="hover:bg-transparent">
									<TableCell className="px-5" />
									{plans.map((plan) => (
										<TableCell key={plan.id} className="px-5 py-4">
											{renderAction(plan.id, plan.popular, "sm")}
										</TableCell>
									))}
								</TableRow>
							</TableBody>
						</Table>
					</CardContent>
				</Card>
			)}

			<p className="text-center text-xs text-muted-foreground">
				{TRIAL.enabled
					? t("upgrade.footerTrial", {
							defaultValue:
								"Try {{plan}} free for {{days}} days, no card required. Cancel paid plans anytime.",
							plan: getPlan(TRIAL.plan).name,
							days: TRIAL.days,
						})
					: t(
							"upgrade.footer",
							"Cancel anytime. No credit card required for Free.",
						)}
			</p>

			<ChangePlanDialog
				target={changeTarget}
				onOpenChange={(open) => !open && setChangeTarget(null)}
			/>
		</div>
	);
}

function BillingCycleToggle({
	id,
	billingCycle,
	setBillingCycle,
	savingPercent,
}: {
	id: string;
	billingCycle: BillingCycle;
	setBillingCycle: (billingCycle: BillingCycle) => void;
	savingPercent: number;
}) {
	const { t } = useTranslation();
	return (
		<div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 shadow-xs">
			<Switch
				id={id}
				checked={billingCycle === "annual"}
				onCheckedChange={(checked) =>
					setBillingCycle(checked ? "annual" : "monthly")
				}
			/>
			<Label htmlFor={id} className="text-sm font-medium">
				{t("upgrade.annualBilling", "Annual billing")}
			</Label>
			{savingPercent > 0 && (
				<Badge variant="secondary" className="ml-1">
					{t("upgrade.saveUpTo", {
						defaultValue: "Save up to {{percent}}%",
						percent: savingPercent,
					})}
				</Badge>
			)}
		</div>
	);
}

function ComparisonRow({
	label,
	values,
}: {
	label: string;
	values: Array<string | boolean>;
}) {
	const { t } = useTranslation();
	return (
		<TableRow className="hover:bg-transparent">
			<TableCell className="px-5 py-3 text-sm font-medium">{label}</TableCell>
			{values.map((value, index) => (
				<TableCell key={`${label}-${index}`} className="px-5 py-3 text-sm">
					{typeof value === "boolean" ? (
						value ? (
							<>
								<Check aria-hidden="true" className="size-4 text-emerald-500" />
								<span className="sr-only">
									{t("upgrade.included", "Included")}
								</span>
							</>
						) : (
							<>
								<span aria-hidden="true" className="text-muted-foreground">
									–
								</span>
								<span className="sr-only">
									{t("upgrade.notIncluded", "Not included")}
								</span>
							</>
						)
					) : (
						value
					)}
				</TableCell>
			))}
		</TableRow>
	);
}
