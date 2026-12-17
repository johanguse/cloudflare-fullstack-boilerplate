import {
	SOCIAL_PROVIDERS,
	useConfiguredSocialProviders,
} from "@client/components/auth/SocialLogin";
import { SettingsCard } from "@client/components/settings/SettingsCard";
import { Badge } from "@client/components/ui/badge";
import { Button } from "@client/components/ui/button";
import { ConfirmDialog } from "@client/components/ui/confirm-dialog";
import { Skeleton } from "@client/components/ui/skeleton";
import {
	LINKED_ACCOUNTS_QUERY_KEY,
	useLinkedAccounts,
} from "@client/hooks/use-linked-accounts";
import { authClient } from "@client/lib/auth-client";
import { authErrorMessage } from "@client/lib/auth-errors";
import type { SocialProviderId } from "@shared/auth";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

const RETURN_PATH = "/dashboard/settings/security";

/** Toast the outcome of a link round-trip (?linked= / ?error=) once. */
function useLinkResultToast() {
	const { t } = useTranslation();
	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const linked = params.get("linked");
		const error = params.get("error");
		if (!linked && !error) return;
		if (linked) {
			toast.success(t("settings.connected.linked", "Account connected"));
		} else {
			toast.error(
				error === "account_already_linked_to_different_user"
					? t(
							"settings.connected.linkedElsewhere",
							"That account is already connected to another user.",
						)
					: t(
							"settings.connected.linkFailed",
							"Could not connect the account.",
						),
			);
		}
		window.history.replaceState(null, "", window.location.pathname);
	}, [t]);
}

export function ConnectedAccountsCard() {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const { data: configured, isPending: providersPending } =
		useConfiguredSocialProviders();
	const {
		accounts,
		hasPassword,
		isPending: accountsPending,
	} = useLinkedAccounts();
	const [busy, setBusy] = useState<SocialProviderId | null>(null);
	const [confirmUnlink, setConfirmUnlink] = useState<SocialProviderId | null>(
		null,
	);
	useLinkResultToast();

	const linkedIds = new Set(accounts.map((a) => a.providerId));
	const visible = SOCIAL_PROVIDERS.filter(
		({ id }) => configured?.includes(id) || linkedIds.has(id),
	);
	if (!providersPending && !accountsPending && visible.length === 0) {
		return null;
	}
	// Never remove the last way to sign in.
	const signInMethods = accounts.length;

	const link = async (provider: SocialProviderId) => {
		setBusy(provider);
		const { error } = await authClient.linkSocial({
			provider,
			callbackURL: `${RETURN_PATH}?linked=${provider}`,
			errorCallbackURL: RETURN_PATH,
		});
		if (error) {
			setBusy(null);
			toast.error(
				authErrorMessage(
					t,
					error,
					t("settings.connected.linkFailed", "Could not connect the account."),
				),
			);
		}
	};

	const unlink = async (provider: SocialProviderId) => {
		const account = accounts.find((a) => a.providerId === provider);
		if (!account) return;
		setBusy(provider);
		// Better Auth identifies the row by its own account id.
		const { error } = await authClient.unlinkAccount({ accountId: account.id });
		setBusy(null);
		setConfirmUnlink(null);
		if (error) {
			toast.error(
				error.code === "FAILED_TO_UNLINK_LAST_ACCOUNT"
					? t(
							"settings.connected.lastMethod",
							"You can't remove your only sign-in method.",
						)
					: authErrorMessage(
							t,
							error,
							t(
								"settings.connected.unlinkFailed",
								"Could not disconnect the account.",
							),
						),
			);
			return;
		}
		toast.success(t("settings.connected.unlinked", "Account disconnected"));
		void queryClient.invalidateQueries({ queryKey: LINKED_ACCOUNTS_QUERY_KEY });
	};

	const pendingProvider = SOCIAL_PROVIDERS.find((p) => p.id === confirmUnlink);

	return (
		<SettingsCard
			title={t("settings.connected.title", "Connected accounts")}
			description={t(
				"settings.connected.desc",
				"Sign in faster with an account you already use.",
			)}
		>
			{providersPending || accountsPending ? (
				<Skeleton className="h-24 w-full" />
			) : (
				<ul className="divide-y rounded-lg border">
					{visible.map(({ id, name, Icon }) => {
						const isLinked = linkedIds.has(id);
						const isLast = isLinked && signInMethods <= 1;
						return (
							<li
								key={id}
								className="flex items-center justify-between gap-3 p-3"
							>
								<div className="flex items-center gap-3">
									<span className="flex size-8 items-center justify-center rounded-md border">
										<Icon />
									</span>
									<div>
										<p className="text-sm font-medium">{name}</p>
										{isLinked && (
											<Badge variant="secondary" className="mt-0.5">
												{t("settings.connected.connected", "Connected")}
											</Badge>
										)}
									</div>
								</div>
								{isLinked ? (
									<Button
										variant="outline"
										size="sm"
										disabled={busy !== null || isLast}
										title={
											isLast
												? t(
														"settings.connected.lastMethod",
														"You can't remove your only sign-in method.",
													)
												: undefined
										}
										onClick={() => setConfirmUnlink(id)}
									>
										{t("settings.connected.disconnect", "Disconnect")}
									</Button>
								) : (
									<Button
										variant="outline"
										size="sm"
										disabled={busy !== null}
										aria-busy={busy === id}
										onClick={() => void link(id)}
									>
										{busy === id && <Loader2 className="size-4 animate-spin" />}
										{t("settings.connected.connect", "Connect")}
									</Button>
								)}
							</li>
						);
					})}
				</ul>
			)}
			{!hasPassword && signInMethods <= 1 && !accountsPending && (
				<p className="mt-3 text-xs text-muted-foreground">
					{t(
						"settings.connected.addPasswordHint",
						"Set a password or connect another account before disconnecting this one.",
					)}
				</p>
			)}
			<ConfirmDialog
				open={confirmUnlink !== null}
				onOpenChange={(open) => !open && setConfirmUnlink(null)}
				isLoading={busy !== null}
				title={t("settings.connected.confirmTitle", {
					defaultValue: "Disconnect {{provider}}?",
					provider: pendingProvider?.name ?? "",
				})}
				description={t(
					"settings.connected.confirmDesc",
					"You won't be able to sign in with it until you connect it again.",
				)}
				confirmText={t("settings.connected.disconnect", "Disconnect")}
				destructive
				onConfirm={() => confirmUnlink && void unlink(confirmUnlink)}
			/>
		</SettingsCard>
	);
}
