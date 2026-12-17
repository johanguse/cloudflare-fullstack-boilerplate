import { Button } from "@client/components/ui/button";
import { Card, CardContent } from "@client/components/ui/card";
import { trpc } from "@client/lib/trpc-client";
import { getPlan, TRIAL } from "@shared/plans";
import { Loader2, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

/** Offer the no-card trial to eligible users (renders nothing otherwise). */
export function TrialOfferCard() {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const eligibility = trpc.billing.trialEligibility.useQuery(undefined, {
		enabled: TRIAL.enabled,
	});
	const start = trpc.billing.startTrial.useMutation({
		onSuccess: () => {
			toast.success(
				t("billing.trial.started", {
					defaultValue: "Your {{days}}-day {{plan}} trial has started.",
					days: TRIAL.days,
					plan: getPlan(TRIAL.plan).name,
				}),
			);
			void utils.billing.invalidate();
		},
		onError: (err) => toast.error(err.message),
	});

	if (!TRIAL.enabled || !eligibility.data?.eligible) return null;
	const plan = getPlan(TRIAL.plan);

	return (
		<Card className="border-primary/40 bg-primary/5">
			<CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
				<div className="flex items-start gap-3">
					<span className="flex size-9 items-center justify-center rounded-full bg-primary/15 text-primary">
						<Sparkles className="size-4" aria-hidden="true" />
					</span>
					<div>
						<p className="font-medium">
							{t("billing.trial.title", {
								defaultValue: "Try {{plan}} free for {{days}} days",
								plan: plan.name,
								days: TRIAL.days,
							})}
						</p>
						<p className="text-sm text-muted-foreground">
							{t("billing.trial.desc", {
								defaultValue:
									"{{credits}} credits and every {{plan}} feature. No credit card required; you go back to Free automatically.",
								credits: plan.creditsPerMonth,
								plan: plan.name,
							})}
						</p>
					</div>
				</div>
				<Button disabled={start.isPending} onClick={() => start.mutate()}>
					{start.isPending && <Loader2 className="size-4 animate-spin" />}
					{t("billing.trial.start", "Start free trial")}
				</Button>
			</CardContent>
		</Card>
	);
}
