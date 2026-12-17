import { ConnectedAccountsCard } from "@client/components/settings/ConnectedAccountsCard";
import { PasswordCard } from "@client/components/settings/PasswordCard";
import { SessionsCard } from "@client/components/settings/SessionsCard";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute(
	"/(protected)/dashboard/settings/security",
)({
	component: SecuritySettingsPage,
});

function SecuritySettingsPage() {
	return (
		<>
			<PasswordCard />
			<ConnectedAccountsCard />
			<SessionsCard />
		</>
	);
}
