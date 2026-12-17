import { NotificationPreferencesCard } from "@client/components/settings/NotificationPreferencesCard";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute(
	"/(protected)/dashboard/settings/notifications",
)({
	component: NotificationPreferencesCard,
});
