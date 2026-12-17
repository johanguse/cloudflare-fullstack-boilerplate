import { Button } from "@client/components/ui/button";
import { authClient } from "@client/lib/auth-client";
import { UserRoundCog } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

/** Shown while an admin is signed in as another user. */
export function ImpersonationBanner() {
	const { t } = useTranslation();
	const { data } = authClient.useSession();
	const [pending, setPending] = useState(false);
	const impersonatedBy = (
		data?.session as { impersonatedBy?: string | null } | undefined
	)?.impersonatedBy;
	if (!impersonatedBy || !data) return null;

	return (
		<div
			role="status"
			className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-500/15 px-4 py-2 text-sm text-amber-900 dark:text-amber-200"
		>
			<span className="flex items-center gap-2">
				<UserRoundCog className="size-4" aria-hidden="true" />
				{t("admin.impersonating", {
					defaultValue: "You're signed in as {{email}}.",
					email: data.user.email,
				})}
			</span>
			<Button
				size="sm"
				variant="outline"
				disabled={pending}
				onClick={async () => {
					setPending(true);
					await authClient.admin.stopImpersonating();
					window.location.assign("/dashboard/admin/users");
				}}
			>
				{t("admin.stopImpersonating", "Return to my account")}
			</Button>
		</div>
	);
}
