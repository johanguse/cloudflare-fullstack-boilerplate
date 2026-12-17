import {
	PasswordStrength,
	passwordMeetsPolicy,
} from "@client/components/auth/PasswordStrength";
import { SettingsCard } from "@client/components/settings/SettingsCard";
import { Alert, AlertDescription } from "@client/components/ui/alert";
import { Button } from "@client/components/ui/button";
import { Checkbox } from "@client/components/ui/checkbox";
import { Label } from "@client/components/ui/label";
import { PasswordInput } from "@client/components/ui/password-input";
import { Skeleton } from "@client/components/ui/skeleton";
import { useAuthTurnstile } from "@client/hooks/use-auth-turnstile";
import { useLinkedAccounts } from "@client/hooks/use-linked-accounts";
import { authClient } from "@client/lib/auth-client";
import { authErrorMessage } from "@client/lib/auth-errors";
import { MIN_PASSWORD_LENGTH } from "@shared/auth";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, MailCheck } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

function ChangePasswordForm() {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const [currentPassword, setCurrentPassword] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [revokeOthers, setRevokeOthers] = useState(true);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const mismatch =
		confirmPassword.length > 0 && confirmPassword !== newPassword;

	const submit = async (e: React.FormEvent) => {
		e.preventDefault();
		setError(null);
		if (!passwordMeetsPolicy(newPassword)) {
			setError(
				t("auth.register.passwordTooShort", {
					defaultValue: "Password must be at least {{count}} characters",
					count: MIN_PASSWORD_LENGTH,
				}),
			);
			return;
		}
		if (mismatch) return;
		setPending(true);
		const { error: changeError } = await authClient.changePassword({
			currentPassword,
			newPassword,
			// Signing out other devices is the safe default after a change.
			revokeOtherSessions: revokeOthers,
		});
		setPending(false);
		if (changeError) {
			setError(
				changeError.code === "INVALID_PASSWORD"
					? t("profile.wrongPassword", "Current password is incorrect.")
					: authErrorMessage(
							t,
							changeError,
							t("profile.passwordChangeFailed", "Failed to change password"),
						),
			);
			return;
		}
		toast.success(
			t("profile.passwordChanged", "Password changed successfully"),
		);
		setCurrentPassword("");
		setNewPassword("");
		setConfirmPassword("");
		if (revokeOthers) {
			void queryClient.invalidateQueries({ queryKey: ["auth", "sessions"] });
		}
	};

	return (
		<form onSubmit={submit} className="max-w-md space-y-4">
			{error && (
				<p role="alert" className="text-sm text-destructive">
					{error}
				</p>
			)}
			<div className="space-y-1.5">
				<Label htmlFor="current-password">
					{t("profile.currentPassword", "Current password")}
				</Label>
				<PasswordInput
					id="current-password"
					autoComplete="current-password"
					value={currentPassword}
					onChange={(e) => setCurrentPassword(e.target.value)}
					required
				/>
			</div>
			<div className="space-y-1.5">
				<Label htmlFor="new-password">
					{t("profile.newPassword", "New password")}
				</Label>
				<PasswordInput
					id="new-password"
					autoComplete="new-password"
					value={newPassword}
					onChange={(e) => setNewPassword(e.target.value)}
					minLength={MIN_PASSWORD_LENGTH}
					required
				/>
				<PasswordStrength password={newPassword} />
			</div>
			<div className="space-y-1.5">
				<Label htmlFor="confirm-new-password">
					{t("profile.confirmPassword", "Confirm new password")}
				</Label>
				<PasswordInput
					id="confirm-new-password"
					autoComplete="new-password"
					value={confirmPassword}
					onChange={(e) => setConfirmPassword(e.target.value)}
					aria-invalid={mismatch ? true : undefined}
					aria-describedby={mismatch ? "confirm-new-password-error" : undefined}
					required
				/>
				{mismatch && (
					<p
						id="confirm-new-password-error"
						className="text-xs text-destructive"
					>
						{t("auth.resetPassword.passwordsNoMatch", "Passwords do not match")}
					</p>
				)}
			</div>
			<div className="flex items-center gap-2">
				<Checkbox
					id="revoke-other-sessions"
					checked={revokeOthers}
					onCheckedChange={(checked) => setRevokeOthers(checked === true)}
				/>
				<Label htmlFor="revoke-other-sessions" className="font-normal">
					{t("profile.revokeOthers", "Sign out of all other devices")}
				</Label>
			</div>
			<Button type="submit" disabled={pending || mismatch}>
				{pending && <Loader2 className="size-4 animate-spin" />}
				{t("profile.updatePassword", "Update password")}
			</Button>
		</form>
	);
}

/** Social-only accounts have no password to change; offer to set one. */
function SetPasswordViaEmail() {
	const { t } = useTranslation();
	const { data: session } = authClient.useSession();
	const turnstile = useAuthTurnstile();
	const [pending, setPending] = useState(false);
	const [sent, setSent] = useState(false);
	const email = session?.user.email ?? "";

	const send = async () => {
		if (!turnstile.headers) return;
		setPending(true);
		const { error } = await authClient.requestPasswordReset(
			{ email, redirectTo: `${window.location.origin}/reset-password` },
			{ headers: turnstile.headers },
		);
		setPending(false);
		turnstile.reset();
		if (error) {
			toast.error(
				authErrorMessage(
					t,
					error,
					t("auth.forgotPassword.failedToSend", "Failed to send reset email"),
				),
			);
			return;
		}
		setSent(true);
	};

	if (sent) {
		return (
			<Alert>
				<MailCheck aria-hidden="true" />
				<AlertDescription>
					{t("settings.password.setLinkSent", {
						defaultValue: "We sent a link to {{email}} to set your password.",
						email,
					})}
				</AlertDescription>
			</Alert>
		);
	}

	return (
		<div className="max-w-md space-y-3">
			<p className="text-sm text-muted-foreground">
				{t(
					"settings.password.noPassword",
					"You sign in with a connected account. Set a password to also sign in with your email.",
				)}
			</p>
			{turnstile.widget}
			<Button
				variant="outline"
				onClick={() => void send()}
				disabled={pending || !turnstile.ready}
			>
				{pending && <Loader2 className="size-4 animate-spin" />}
				{t(
					"settings.password.sendSetLink",
					"Email me a link to set a password",
				)}
			</Button>
		</div>
	);
}

export function PasswordCard() {
	const { t } = useTranslation();
	const { hasPassword, isPending } = useLinkedAccounts();
	return (
		<SettingsCard
			title={t("profile.changePassword", "Password")}
			description={t(
				"profile.changePasswordDesc",
				"Update your password to keep your account secure.",
			)}
		>
			{isPending ? (
				<Skeleton className="h-40 w-full max-w-md" />
			) : hasPassword ? (
				<ChangePasswordForm />
			) : (
				<SetPasswordViaEmail />
			)}
		</SettingsCard>
	);
}
