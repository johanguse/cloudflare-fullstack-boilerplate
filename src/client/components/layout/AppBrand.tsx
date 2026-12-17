import {
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
} from "@client/components/ui/sidebar";
import { APP_NAME } from "@client/lib/app-config";
import { trpc } from "@client/lib/trpc-client";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

/** App name + the signed-in user's current plan, linking home. */
export function AppBrand() {
	const { t } = useTranslation();
	const { data } = trpc.billing.getSubscription.useQuery();
	const plan = data?.entitled ? data.plan : "free";
	const planLabel =
		plan === "free"
			? t("sidebar.plan.freePlan", "Free Plan")
			: t("sidebar.plan.named", {
					defaultValue: "{{plan}} plan",
					plan: plan.charAt(0).toUpperCase() + plan.slice(1),
				});

	return (
		<SidebarMenu>
			<SidebarMenuItem>
				<SidebarMenuButton
					size="lg"
					tooltip={APP_NAME}
					render={<Link to="/dashboard" />}
				>
					<div
						aria-hidden="true"
						className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sm font-bold text-sidebar-primary-foreground"
					>
						{APP_NAME.charAt(0)}
					</div>
					<div className="grid flex-1 text-left text-sm leading-tight">
						<span className="truncate font-medium">{APP_NAME}</span>
						<span className="truncate text-xs text-muted-foreground">
							{planLabel}
						</span>
					</div>
				</SidebarMenuButton>
			</SidebarMenuItem>
		</SidebarMenu>
	);
}
