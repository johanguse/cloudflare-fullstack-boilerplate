import { PastDueBanner } from "@client/components/billing/SubscriptionNotices";
import { OnboardingTour } from "@client/components/onboarding/OnboardingTour";
import { SidebarInset, SidebarProvider } from "@client/components/ui/sidebar";
import { getCookie } from "@client/lib/cookies";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AppHeader } from "./AppHeader";
import { AppSidebar } from "./AppSidebar";
import { CommandMenuProvider } from "./CommandMenu";
import { ImpersonationBanner } from "./ImpersonationBanner";

// Written by the sidebar component whenever it is toggled.
const SIDEBAR_COOKIE = "sidebar_state";

interface DashboardLayoutProps {
	children: React.ReactNode;
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
	const { t } = useTranslation();
	// Restore the collapsed/expanded state across reloads.
	const [defaultOpen] = useState(() => getCookie(SIDEBAR_COOKIE) !== "false");

	return (
		<SidebarProvider defaultOpen={defaultOpen}>
			<CommandMenuProvider>
				<a
					href="#main-content"
					className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:shadow focus:ring-2 focus:ring-ring"
				>
					{t("common.skipToContent", "Skip to content")}
				</a>
				<OnboardingTour />
				<AppSidebar />
				<SidebarInset className="flex h-svh flex-col overflow-hidden bg-background">
					<ImpersonationBanner />
					<AppHeader />
					<PastDueBanner />
					<main
						id="main-content"
						tabIndex={-1}
						className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8"
					>
						<div className="mx-auto w-full max-w-7xl">{children}</div>
					</main>
				</SidebarInset>
			</CommandMenuProvider>
		</SidebarProvider>
	);
}
