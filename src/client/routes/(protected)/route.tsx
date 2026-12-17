import { authClient } from "@client/lib/auth-client";
import {
	createFileRoute,
	Navigate,
	Outlet,
	useLocation,
} from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

export const Route = createFileRoute("/(protected)")({
	component: ProtectedLayout,
});

function ProtectedLayout() {
	const { t } = useTranslation();
	const { data: session, isPending } = authClient.useSession();
	const href = useLocation({ select: (l) => l.href });
	// Capture the destination once: while <Navigate> transitions, this layout
	// re-renders with the /login location and would nest the redirect forever.
	const [redirectTo] = useState(href);

	if (isPending) {
		return (
			<div className="flex min-h-screen items-center justify-center">
				<div
					role="status"
					aria-label={t("common.loading", "Loading")}
					className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent"
				/>
			</div>
		);
	}

	if (!session?.user) {
		// Remember the destination so sign-in can return here.
		return <Navigate to="/login" search={{ redirect: redirectTo }} replace />;
	}

	return <Outlet />;
}
