import { Button } from "@client/components/ui/button";
import {
	clearStoredPromoCode,
	getStoredPromoCode,
} from "@client/lib/billing/marketing-params";
import { TicketPercent, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

/** Shows a promo code captured from a marketing link; dismiss to drop it. */
export function PromoCodeBadge({ className }: { className?: string }) {
	const { t } = useTranslation();
	const [code, setCode] = useState(() => getStoredPromoCode());
	if (!code) return null;

	return (
		<div
			className={`flex items-center justify-between gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300 ${className ?? ""}`}
		>
			<span className="flex items-center gap-2">
				<TicketPercent className="size-4 shrink-0" aria-hidden="true" />
				<span>
					{t("billing.promo.applied", {
						defaultValue: "Code {{code}} will be applied at checkout.",
						code,
					})}
				</span>
			</span>
			<Button
				variant="ghost"
				size="icon-xs"
				aria-label={t("billing.promo.remove", "Remove promo code")}
				onClick={() => {
					clearStoredPromoCode();
					setCode(null);
				}}
			>
				<X />
			</Button>
		</div>
	);
}
