import { useCommandMenu } from "@client/components/layout/CommandMenu";
import { Button } from "@client/components/ui/button";
import { Kbd } from "@client/components/ui/kbd";
import { Separator } from "@client/components/ui/separator";
import { SidebarTrigger } from "@client/components/ui/sidebar";
import { useLocation } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavGroups } from "./nav-items";

/** Title for the current page: the most specific matching known path. */
function usePageTitle(): string {
	const { t } = useTranslation();
	const pathname = useLocation({
		select: (l) => l.pathname.replace(/\/$/, ""),
	});
	const titles: Array<[string, string]> = [
		...useNavGroups().flatMap((g) =>
			g.items.map((i): [string, string] => [i.to, i.label]),
		),
		[
			"/dashboard/billing/history",
			t("header.billingHistory", "Billing history"),
		],
		["/dashboard/billing/upgrade", t("header.upgrade", "Upgrade plan")],
		["/dashboard/settings/security", t("settings.nav.security", "Security")],
		[
			"/dashboard/settings/notifications",
			t("settings.nav.notifications", "Notifications"),
		],
		[
			"/dashboard/settings/appearance",
			t("settings.nav.appearance", "Appearance"),
		],
	];
	const match = titles
		.filter(([path]) => pathname === path || pathname.startsWith(`${path}/`))
		.sort((a, b) => b[0].length - a[0].length)[0];
	return match?.[1] ?? t("header.dashboard", "Dashboard");
}

const isMac =
	typeof navigator !== "undefined" &&
	/Mac|iPhone|iPad/.test(navigator.platform);

export function AppHeader() {
	const { t } = useTranslation();
	const title = usePageTitle();
	const commandMenu = useCommandMenu();

	return (
		<header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
			<SidebarTrigger className="-ml-1" />
			<Separator orientation="vertical" className="mr-2 h-4" />
			<h2 className="truncate text-sm font-medium text-foreground">{title}</h2>
			<Button
				variant="outline"
				size="sm"
				className="ml-auto gap-2 text-muted-foreground"
				onClick={commandMenu.open}
				aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}
			>
				<Search className="size-3.5" aria-hidden="true" />
				<span className="hidden sm:inline">
					{t("commandMenu.trigger", "Search…")}
				</span>
				<Kbd className="hidden sm:inline-flex">{isMac ? "⌘K" : "Ctrl K"}</Kbd>
			</Button>
		</header>
	);
}
