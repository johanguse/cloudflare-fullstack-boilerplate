import type { FileRouteTypes } from "@client/routeTree.gen";
import {
	ActivitySquare,
	CreditCard,
	Gift,
	KeyRound,
	LayoutDashboard,
	type LucideIcon,
	ScrollText,
	Settings2,
	Users,
} from "lucide-react";
import { useTranslation } from "react-i18next";

export type AppPath = FileRouteTypes["to"];

export interface NavItem {
	to: AppPath;
	label: string;
	Icon: LucideIcon;
	/** Active for nested paths too (e.g. /dashboard/billing/upgrade). */
	matchPrefix?: boolean;
}

export interface NavGroup {
	id: "main" | "account" | "admin";
	label: string;
	items: NavItem[];
	adminOnly?: boolean;
}

/** Single source for the sidebar, the command palette and header titles. */
export function useNavGroups(): NavGroup[] {
	const { t } = useTranslation();
	return [
		{
			id: "main",
			label: t("nav.main", "Main"),
			items: [
				{
					to: "/dashboard",
					label: t("nav.dashboard", "Dashboard"),
					Icon: LayoutDashboard,
				},
			],
		},
		{
			id: "account",
			label: t("nav.account", "Account"),
			items: [
				{
					to: "/dashboard/billing",
					label: t("nav.billing", "Billing"),
					Icon: CreditCard,
					matchPrefix: true,
				},
				{
					to: "/dashboard/invoices",
					label: t("nav.invoices", "Invoices"),
					Icon: ScrollText,
					matchPrefix: true,
				},
				{
					to: "/dashboard/api-keys",
					label: t("nav.apiKeys", "API Keys"),
					Icon: KeyRound,
				},
				{
					to: "/dashboard/referrals",
					label: t("nav.referrals", "Refer & earn"),
					Icon: Gift,
				},
				{
					to: "/dashboard/settings",
					label: t("nav.settings", "Settings"),
					Icon: Settings2,
					matchPrefix: true,
				},
			],
		},
		{
			id: "admin",
			label: t("nav.admin", "Admin"),
			adminOnly: true,
			items: [
				{
					to: "/dashboard/admin",
					label: t("nav.adminReports", "Reports"),
					Icon: ScrollText,
				},
				{
					to: "/dashboard/admin/users",
					label: t("nav.adminUsers", "All Users"),
					Icon: Users,
				},
				{
					to: "/dashboard/admin/activity",
					label: t("nav.adminActivity", "Activity Logs"),
					Icon: ActivitySquare,
				},
			],
		},
	];
}

export function isNavItemActive(item: NavItem, pathname: string): boolean {
	const path = pathname.replace(/\/$/, "") || "/";
	return item.matchPrefix
		? path === item.to || path.startsWith(`${item.to}/`)
		: path === item.to;
}
