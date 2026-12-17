import { SettingsCard } from "@client/components/settings/SettingsCard";
import { Alert, AlertDescription } from "@client/components/ui/alert";
import { Button } from "@client/components/ui/button";
import { Input } from "@client/components/ui/input";
import { Label } from "@client/components/ui/label";
import { authClient } from "@client/lib/auth-client";
import { authErrorMessage } from "@client/lib/auth-errors";
import { Loader2, MailCheck } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * Change the sign-in email. Better Auth emails the current address to confirm,
 * then asks the new address to verify; the change applies after both.
 */
export function EmailCard() {
	const { t } = useTranslation();
	const { data: session } = authClient.useSession();
	const currentEmail = session?.user.email ?? "";
	const [newEmail, setNewEmail] = useState("");
	const [pending, setPending] = useState(false);
	const [sentTo, setSentTo] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const submit = async (e: React.FormEvent) => {
		e.preventDefault();
		setError(null);
		const target = newEmail.trim().toLowerCase();
		if (!target || target === currentEmail.toLowerCase()) {
			setError(
				t("settings.email.sameAddress", "Enter a different email address."),
			);
			return;
		}
		setPending(true);
		const { error: changeError } = await authClient.changeEmail({
			newEmail: target,
			callbackURL: "/dashboard/settings?emailChanged=1",
		});
		setPending(false);
		if (changeError) {
			setError(
				authErrorMessage(
					t,
					changeError,
					t("settings.email.failed", "Could not start the email change."),
				),
			);
			return;
		}
		setSentTo(currentEmail);
		setNewEmail("");
	};

	return (
		<SettingsCard
			title={t("settings.email.title", "Email address")}
			description={t(
				"settings.email.desc",
				"Used to sign in and for account notifications.",
			)}
		>
			<form onSubmit={submit} className="space-y-4">
				<div className="space-y-1.5">
					<Label htmlFor="current-email">
						{t("settings.email.current", "Current email")}
					</Label>
					<Input
						id="current-email"
						value={currentEmail}
						disabled
						className="bg-muted"
					/>
				</div>
				<div className="space-y-1.5">
					<Label htmlFor="new-email">
						{t("settings.email.new", "New email")}
					</Label>
					<Input
						id="new-email"
						type="email"
						autoComplete="email"
						value={newEmail}
						onChange={(e) => setNewEmail(e.target.value)}
						placeholder={t("common.emailPlaceholder", "you@example.com")}
						aria-invalid={error ? true : undefined}
						aria-describedby={error ? "new-email-error" : undefined}
					/>
					{error && (
						<p id="new-email-error" className="text-xs text-destructive">
							{error}
						</p>
					)}
				</div>
				{sentTo && (
					<Alert>
						<MailCheck aria-hidden="true" />
						<AlertDescription>
							{t("settings.email.confirmSent", {
								defaultValue:
									"Check {{email}} to confirm the change. We'll then send a verification link to the new address.",
								email: sentTo,
							})}
						</AlertDescription>
					</Alert>
				)}
				<Button type="submit" disabled={pending || !newEmail}>
					{pending && <Loader2 className="size-4 animate-spin" />}
					{t("settings.email.change", "Change email")}
				</Button>
			</form>
		</SettingsCard>
	);
}
