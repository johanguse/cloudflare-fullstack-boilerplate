import { authClient } from "@client/lib/auth-client";
import { safeRedirectPath } from "@client/lib/auth-redirect";
import {
	createFileRoute,
	Outlet,
	useLocation,
	useNavigate,
} from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

export const Route = createFileRoute("/(auth)")({
	component: AuthLayout,
});

function AuthLayout() {
	const { t } = useTranslation();
	const { data: session, isPending } = authClient.useSession();
	const navigate = useNavigate();
	const search = useLocation({ select: (l) => l.search }) as {
		redirect?: unknown;
		verified?: unknown;
	};

	// Signed-in users don't belong on auth pages: continue to where they were
	// headed (validated), e.g. after sign-in, OTP verification or OAuth.
	// Redirect once: while the navigation is in flight this layout re-renders
	// with the destination's location (no `redirect` param) and would
	// otherwise override it with the fallback.
	const redirected = useRef(false);
	useEffect(() => {
		if (isPending || !session?.user || redirected.current) return;
		redirected.current = true;
		if (search.verified) {
			toast.success(t("auth.verifyEmail.verifiedToast", "Email verified"));
		}
		navigate({ href: safeRedirectPath(search.redirect), replace: true });
	}, [session, isPending, navigate, search.redirect, search.verified, t]);

	if (isPending || session?.user) {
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

	return <Outlet />;
}
