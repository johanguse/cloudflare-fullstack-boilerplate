import {
	AppearanceCard,
	LanguageCard,
} from "@client/components/settings/AppearanceCard";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute(
	"/(protected)/dashboard/settings/appearance",
)({
	component: AppearanceSettingsPage,
});

function AppearanceSettingsPage() {
	return (
		<>
			<AppearanceCard />
			<LanguageCard />
		</>
	);
}
