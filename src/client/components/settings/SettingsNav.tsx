import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@client/components/ui/select";
import { cn } from "@client/lib/utils";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { Bell, Palette, ShieldCheck, UserRound } from "lucide-react";
import { useTranslation } from "react-i18next";

const SETTINGS_PATHS = [
	"/dashboard/settings",
	"/dashboard/settings/security",
	"/dashboard/settings/notifications",
	"/dashboard/settings/appearance",
] as const;
type SettingsPath = (typeof SETTINGS_PATHS)[number];

function useSettingsItems() {
	const { t } = useTranslation();
	return [
		{
			to: "/dashboard/settings",
			label: t("settings.nav.account", "Account"),
			Icon: UserRound,
		},
		{
			to: "/dashboard/settings/security",
			label: t("settings.nav.security", "Security"),
			Icon: ShieldCheck,
		},
		{
			to: "/dashboard/settings/notifications",
			label: t("settings.nav.notifications", "Notifications"),
			Icon: Bell,
		},
		{
			to: "/dashboard/settings/appearance",
			label: t("settings.nav.appearance", "Appearance"),
			Icon: Palette,
		},
	] satisfies Array<{ to: SettingsPath; label: string; Icon: unknown }>;
}

/** Settings section navigation: vertical list on desktop, select on mobile. */
export function SettingsNav() {
	const { t } = useTranslation();
	const items = useSettingsItems();
	const navigate = useNavigate();
	const pathname = useLocation({
		select: (l) => l.pathname.replace(/\/$/, ""),
	});
	const active =
		items.find((item) => item.to === pathname)?.to ?? "/dashboard/settings";

	return (
		<>
			<div className="md:hidden">
				<Select
					items={items.map((i) => ({ value: i.to, label: i.label }))}
					value={active}
					onValueChange={(value) => {
						if (value) navigate({ to: value as SettingsPath });
					}}
				>
					<SelectTrigger
						className="w-full"
						aria-label={t("settings.nav.label", "Settings section")}
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{items.map(({ to, label }) => (
							<SelectItem key={to} value={to}>
								{label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
			<nav
				aria-label={t("settings.nav.label", "Settings section")}
				className="hidden md:block"
			>
				<ul className="flex flex-col gap-1">
					{items.map(({ to, label, Icon }) => {
						const isActive = to === active;
						return (
							<li key={to}>
								<Link
									to={to}
									aria-current={isActive ? "page" : undefined}
									className={cn(
										"flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors",
										isActive
											? "bg-muted font-medium text-foreground"
											: "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
									)}
								>
									<Icon className="size-4" aria-hidden="true" />
									{label}
								</Link>
							</li>
						);
					})}
				</ul>
			</nav>
		</>
	);
}
