import { SettingsNav } from "@client/components/settings/SettingsNav";
import { Separator } from "@client/components/ui/separator";
import { useTranslation } from "react-i18next";

interface SettingsLayoutProps {
	children: React.ReactNode;
}

export function SettingsLayout({ children }: SettingsLayoutProps) {
	const { t } = useTranslation();

	return (
		<div className="w-full">
			<h1 className="text-2xl font-semibold tracking-tight">
				{t("settings.title", "Settings")}
			</h1>
			<p className="mt-1 text-sm text-muted-foreground">
				{t(
					"settings.subtitle",
					"Manage your account settings and preferences.",
				)}
			</p>
			<Separator className="my-4 lg:my-6" />

			<div className="flex flex-col gap-6 pb-8 md:flex-row md:gap-10">
				<aside className="md:sticky md:top-4 md:w-48 md:shrink-0 md:self-start">
					<SettingsNav />
				</aside>
				<div className="min-w-0 flex-1 space-y-6">{children}</div>
			</div>
		</div>
	);
}
