import { SettingsCard } from "@client/components/settings/SettingsCard";
import { Button } from "@client/components/ui/button";
import { ConfirmDialog } from "@client/components/ui/confirm-dialog";
import { Label } from "@client/components/ui/label";
import { PasswordInput } from "@client/components/ui/password-input";
import { useLinkedAccounts } from "@client/hooks/use-linked-accounts";
import { trpc } from "@client/lib/trpc-client";
import { useNavigate } from "@tanstack/react-router";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

export function DeleteAccountCard() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { hasPassword } = useLinkedAccounts();
	const [open, setOpen] = useState(false);
	const [password, setPassword] = useState("");
	const deleteAccount = trpc.user.deleteAccount.useMutation({
		onSuccess: () => {
			setPassword("");
			setOpen(false);
			toast.success(t("settings.deleted", "Account deleted"));
			navigate({ to: "/" });
		},
		onError: (err) => toast.error(err.message),
	});

	return (
		<SettingsCard
			title={t("settings.danger.title", "Delete account")}
			description={t(
				"settings.deleteAccountDesc2",
				"Permanently delete your account and all saved content.",
			)}
		>
			<Button variant="destructive" onClick={() => setOpen(true)}>
				<Trash2 className="size-4" />
				{t("settings.deleteAccount", "Delete account")}
			</Button>
			<ConfirmDialog
				open={open}
				onOpenChange={setOpen}
				destructive
				isLoading={deleteAccount.isPending}
				title={t(
					"settings.deleteAccountConfirmTitle",
					"Are you absolutely sure?",
				)}
				description={t(
					"settings.deleteAccountConfirmDesc",
					"This action cannot be undone. Your account and all associated data will be permanently deleted.",
				)}
				confirmText={t("settings.deleteAccount", "Delete account")}
				onConfirm={() =>
					deleteAccount.mutate({ password: password || undefined })
				}
			>
				{hasPassword ? (
					<div className="space-y-2">
						<Label htmlFor="delete-account-password">
							{t("settings.currentPassword", "Current password")}
						</Label>
						<PasswordInput
							id="delete-account-password"
							autoComplete="current-password"
							value={password}
							onChange={(event) => setPassword(event.target.value)}
							placeholder={t(
								"settings.deleteAccountPasswordPlaceholder",
								"Enter your password",
							)}
						/>
						<p className="text-xs text-muted-foreground">
							{t(
								"settings.deleteAccountFreshSessionHint",
								"Required unless you signed in within the last 15 minutes.",
							)}
						</p>
					</div>
				) : (
					<p className="text-xs text-muted-foreground">
						{t(
							"settings.deleteAccountReauthHint",
							"For your security, sign out and back in first if you signed in more than 15 minutes ago.",
						)}
					</p>
				)}
			</ConfirmDialog>
		</SettingsCard>
	);
}
