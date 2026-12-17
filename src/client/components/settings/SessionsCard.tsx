import { SettingsCard } from "@client/components/settings/SettingsCard";
import { Badge } from "@client/components/ui/badge";
import { Button } from "@client/components/ui/button";
import { ConfirmDialog } from "@client/components/ui/confirm-dialog";
import { Skeleton } from "@client/components/ui/skeleton";
import { authClient } from "@client/lib/auth-client";
import { formatDate } from "@client/lib/formatters";
import { describeUserAgent } from "@client/lib/user-agent";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Laptop, Loader2, Smartphone } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

const SESSIONS_QUERY_KEY = ["auth", "sessions"] as const;

export function SessionsCard() {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const { data: current } = authClient.useSession();
	const currentToken = current?.session.token;
	const [revoking, setRevoking] = useState<string | null>(null);
	const [confirmOthers, setConfirmOthers] = useState(false);

	const sessionsQuery = useQuery({
		queryKey: SESSIONS_QUERY_KEY,
		queryFn: async () => {
			const { data, error } = await authClient.listSessions();
			if (error) throw new Error(error.message ?? "Failed to load sessions");
			return [...(data ?? [])].sort(
				(a, b) =>
					new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
			);
		},
	});
	const sessions = sessionsQuery.data ?? [];
	const others = sessions.filter((s) => s.token !== currentToken);

	const refresh = () =>
		queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });

	const revoke = async (token: string) => {
		setRevoking(token);
		const { error } = await authClient.revokeSession({ token });
		setRevoking(null);
		if (error) {
			toast.error(
				t("settings.sessions.revokeFailed", "Could not sign out that session."),
			);
			return;
		}
		toast.success(t("settings.sessions.revoked", "Session signed out"));
		void refresh();
	};

	const revokeOthers = async () => {
		setRevoking("others");
		const { error } = await authClient.revokeOtherSessions();
		setRevoking(null);
		setConfirmOthers(false);
		if (error) {
			toast.error(
				t("settings.sessions.revokeFailed", "Could not sign out that session."),
			);
			return;
		}
		toast.success(
			t("settings.sessions.othersRevoked", "Signed out of all other sessions"),
		);
		void refresh();
	};

	return (
		<SettingsCard
			title={t("settings.sessions.title", "Active sessions")}
			description={t(
				"settings.sessions.desc",
				"Devices currently signed in to your account.",
			)}
			action={
				others.length > 0 ? (
					<Button
						variant="outline"
						size="sm"
						onClick={() => setConfirmOthers(true)}
						disabled={revoking !== null}
					>
						{t("settings.sessions.revokeOthers", "Sign out other sessions")}
					</Button>
				) : null
			}
		>
			{sessionsQuery.isPending ? (
				<Skeleton className="h-24 w-full" />
			) : sessionsQuery.isError ? (
				<p className="text-sm text-destructive">
					{t("settings.sessions.loadFailed", "Couldn't load sessions.")}
				</p>
			) : (
				<ul className="divide-y rounded-lg border">
					{sessions.map((session) => {
						const { browser, os, mobile } = describeUserAgent(
							session.userAgent,
						);
						const isCurrent = session.token === currentToken;
						const DeviceIcon = mobile ? Smartphone : Laptop;
						return (
							<li
								key={session.id}
								className="flex items-center justify-between gap-3 p-3"
							>
								<div className="flex min-w-0 items-center gap-3">
									<DeviceIcon
										className="size-5 shrink-0 text-muted-foreground"
										aria-hidden="true"
									/>
									<div className="min-w-0">
										<p className="flex items-center gap-2 text-sm font-medium">
											{t("settings.sessions.device", {
												defaultValue: "{{browser}} on {{os}}",
												browser,
												os,
											})}
											{isCurrent && (
												<Badge variant="secondary">
													{t("settings.sessions.current", "This device")}
												</Badge>
											)}
										</p>
										<p className="truncate text-xs text-muted-foreground">
											{[
												session.ipAddress,
												t("settings.sessions.lastActive", {
													defaultValue: "Last active {{date}}",
													date: formatDate(session.updatedAt),
												}),
											]
												.filter(Boolean)
												.join(" · ")}
										</p>
									</div>
								</div>
								{!isCurrent && (
									<Button
										variant="ghost"
										size="sm"
										disabled={revoking !== null}
										onClick={() => void revoke(session.token)}
									>
										{revoking === session.token && (
											<Loader2 className="size-4 animate-spin" />
										)}
										{t("settings.sessions.revoke", "Sign out")}
									</Button>
								)}
							</li>
						);
					})}
				</ul>
			)}
			<ConfirmDialog
				open={confirmOthers}
				onOpenChange={setConfirmOthers}
				isLoading={revoking === "others"}
				title={t("settings.sessions.confirmTitle", "Sign out other sessions?")}
				description={t(
					"settings.sessions.confirmDesc",
					"Every other device will need to sign in again. This device stays signed in.",
				)}
				confirmText={t(
					"settings.sessions.revokeOthers",
					"Sign out other sessions",
				)}
				onConfirm={() => void revokeOthers()}
			/>
		</SettingsCard>
	);
}
