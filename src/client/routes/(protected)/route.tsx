import { authClient } from "@client/lib/auth-client";
import {
	createFileRoute,
	Navigate,
	Outlet,
	useLocation,
} from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

export const Route = createFileRoute("/(protected)")({
	component: ProtectedLayout,
});

function ProtectedLayout() {
	const { t } = useTranslation();
	const { data: session, isPending } = authClient.useSession();
	const href = useLocation({ select: (l) => l.href });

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
		return <Navigate to="/login" search={{ redirect: href }} replace />;
	}

	return <Outlet />;
}
