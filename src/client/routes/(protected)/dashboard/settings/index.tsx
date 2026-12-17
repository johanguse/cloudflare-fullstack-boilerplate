import { DeleteAccountCard } from "@client/components/settings/DeleteAccountCard";
import { EmailCard } from "@client/components/settings/EmailCard";
import { PlanSummaryCard } from "@client/components/settings/PlanSummaryCard";
import { ProfileCard } from "@client/components/settings/ProfileCard";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";

export const Route = createFileRoute("/(protected)/dashboard/settings/")({
	// Better Auth returns here after the new address is verified.
	validateSearch: z.object({ emailChanged: z.coerce.string().optional() }),
	component: AccountSettingsPage,
});

function AccountSettingsPage() {
	const { t } = useTranslation();
	const { emailChanged } = Route.useSearch();
	const navigate = useNavigate();

	useEffect(() => {
		if (!emailChanged) return;
		toast.success(
			t("settings.email.changed", "Your email address was updated"),
		);
		navigate({ to: "/dashboard/settings", search: {}, replace: true });
	}, [emailChanged, navigate, t]);

	return (
		<>
			<ProfileCard />
			<EmailCard />
			<PlanSummaryCard />
			<DeleteAccountCard />
		</>
	);
}
