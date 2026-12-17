import { cn } from "@client/lib/utils";
import { MIN_PASSWORD_LENGTH } from "@shared/auth";
import { Check, Circle } from "lucide-react";
import { useTranslation } from "react-i18next";

const BAR_COLORS = [
	"bg-destructive",
	"bg-amber-500",
	"bg-primary",
	"bg-emerald-500",
] as const;

export function passwordMeetsPolicy(password: string): boolean {
	return password.length >= MIN_PASSWORD_LENGTH;
}

/**
 * Strength meter + requirement checklist shared by sign-up, reset password and
 * settings so every flow shows the same rules as the server enforces.
 */
export function PasswordStrength({
	password,
	className,
}: {
	password: string;
	className?: string;
}) {
	const { t } = useTranslation();
	if (!password) return null;

	const rules = [
		{
			id: "length",
			met: password.length >= MIN_PASSWORD_LENGTH,
			label: t("auth.passwordRule.length", {
				defaultValue: "At least {{count}} characters",
				count: MIN_PASSWORD_LENGTH,
			}),
		},
		{
			id: "uppercase",
			met: /[A-Z]/.test(password),
			label: t("auth.passwordRule.uppercase", "One uppercase letter"),
		},
		{
			id: "number",
			met: /[0-9]/.test(password),
			label: t("auth.passwordRule.number", "One number"),
		},
	];
	const strength = rules.filter((r) => r.met).length;
	const barColor = BAR_COLORS[strength] ?? "bg-muted";

	return (
		<div className={cn("mt-2 space-y-2", className)} aria-live="polite">
			<div className="flex gap-1.5" aria-hidden="true">
				{rules.map((rule, index) => (
					<div
						key={rule.id}
						className={cn(
							"h-1 flex-1 rounded-full transition-colors duration-200",
							index < strength ? barColor : "bg-muted",
						)}
					/>
				))}
			</div>
			<ul className="grid gap-1">
				{rules.map((rule) => (
					<li
						key={rule.id}
						className={cn(
							"flex items-center gap-1.5 text-xs transition-colors",
							rule.met
								? "text-emerald-600 dark:text-emerald-400"
								: "text-muted-foreground",
						)}
					>
						{rule.met ? (
							<Check className="size-3.5 shrink-0" aria-hidden="true" />
						) : (
							<Circle
								className="size-3 shrink-0 opacity-60"
								aria-hidden="true"
							/>
						)}
						<span>{rule.label}</span>
						<span className="sr-only">
							{rule.met
								? t("auth.passwordRule.met", "(met)")
								: t("auth.passwordRule.notMet", "(not met)")}
						</span>
					</li>
				))}
			</ul>
		</div>
	);
}
