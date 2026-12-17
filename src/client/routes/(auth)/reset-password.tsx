import { AuthErrorAlert } from "@client/components/auth/AuthErrorAlert";
import { AuthShell } from "@client/components/auth/AuthShell";
import { AuthCard, AuthStatusBadge } from "@client/components/auth/AuthSurface";
import {
	PasswordStrength,
	passwordMeetsPolicy,
} from "@client/components/auth/PasswordStrength";
import { Button } from "@client/components/ui/button";
import {
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@client/components/ui/card";
import { Label } from "@client/components/ui/label";
import { PasswordInput } from "@client/components/ui/password-input";
import { useAuthTurnstile } from "@client/hooks/use-auth-turnstile";
import { authClient } from "@client/lib/auth-client";
import { authErrorMessage, isInvalidTokenError } from "@client/lib/auth-errors";
import { MIN_PASSWORD_LENGTH } from "@shared/auth";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { KeyRound, Link2Off, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";

const resetSearchSchema = z.object({
	token: z.string().optional(),
	error: z.string().optional(),
});

export const Route = createFileRoute("/(auth)/reset-password")({
	validateSearch: resetSearchSchema,
	component: ResetPasswordPage,
});

function InvalidLinkCard() {
	const { t } = useTranslation();
	return (
		<AuthCard>
			<CardHeader className="text-center">
				<AuthStatusBadge tone="destructive">
					<Link2Off aria-hidden="true" />
				</AuthStatusBadge>
				<CardTitle>
					{t("auth.resetPassword.invalidTitle", "Invalid link")}
				</CardTitle>
				<CardDescription>
					{t(
						"auth.resetPassword.invalidDescription",
						"This reset link is invalid or has expired.",
					)}
				</CardDescription>
			</CardHeader>
			<CardContent>
				<Button className="w-full" render={<Link to="/forgot-password" />}>
					{t("auth.resetPassword.requestNew", "Request a new link")}
				</Button>
			</CardContent>
		</AuthCard>
	);
}

function ResetPasswordPage() {
	const { t } = useTranslation();
	const { token, error: searchError } = Route.useSearch();
	const navigate = useNavigate();
	const turnstile = useAuthTurnstile();
	const [password, setPassword] = useState("");
	const [confirm, setConfirm] = useState("");
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	// The server can reject the token even when the URL looked valid.
	const [tokenRejected, setTokenRejected] = useState(false);
	const [isPending, startTransition] = useTransition();

	if (searchError || !token || tokenRejected) {
		return (
			<AuthShell>
				<InvalidLinkCard />
			</AuthShell>
		);
	}

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		setErrorMessage(null);
		if (password !== confirm) {
			setErrorMessage(
				t("auth.resetPassword.passwordsNoMatch", "Passwords do not match"),
			);
			return;
		}
		if (!passwordMeetsPolicy(password)) {
			setErrorMessage(
				t("auth.register.passwordTooShort", {
					defaultValue: "Password must be at least {{count}} characters",
					count: MIN_PASSWORD_LENGTH,
				}),
			);
			return;
		}
		if (!turnstile.headers) {
			setErrorMessage(
				t(
					"auth.resetPassword.completeVerification",
					"Please complete the verification",
				),
			);
			return;
		}
		const headers = turnstile.headers;
		startTransition(async () => {
			try {
				const { error } = await authClient.resetPassword(
					{ newPassword: password, token },
					{ headers },
				);
				turnstile.reset();
				if (error) {
					if (isInvalidTokenError(error)) {
						setTokenRejected(true);
						return;
					}
					setErrorMessage(
						authErrorMessage(
							t,
							error,
							t("auth.resetPassword.failedToReset", "Failed to reset password"),
						),
					);
					return;
				}
				toast.success(
					t(
						"auth.resetPassword.success",
						"Password updated! You can now sign in.",
					),
				);
				navigate({ to: "/login" });
			} catch {
				// Network failure: the token is still good, let them retry.
				turnstile.reset();
				setErrorMessage(
					t(
						"auth.resetPassword.unexpectedError",
						"An unexpected error occurred. Please try again.",
					),
				);
			}
		});
	};

	const mismatch = confirm.length > 0 && password !== confirm;

	return (
		<AuthShell>
			<AuthCard>
				<CardHeader className="pb-0 text-center">
					<AuthStatusBadge>
						<KeyRound aria-hidden="true" />
					</AuthStatusBadge>
					<CardTitle>
						{t("auth.resetPassword.title", "Set new password")}
					</CardTitle>
					<CardDescription>
						{t(
							"auth.resetPassword.description",
							"Choose a strong password for your account",
						)}
					</CardDescription>
				</CardHeader>
				<CardContent>
					<form onSubmit={handleSubmit} className="space-y-3">
						<AuthErrorAlert message={errorMessage} />
						<div className="space-y-1.5">
							<Label htmlFor="password">
								{t("auth.resetPassword.newPassword", "New password")}
							</Label>
							<PasswordInput
								id="password"
								placeholder={t("auth.register.passwordPlaceholder", {
									defaultValue: "Min. {{count}} characters",
									count: MIN_PASSWORD_LENGTH,
								})}
								value={password}
								onChange={(e) => setPassword(e.target.value)}
								required
								minLength={MIN_PASSWORD_LENGTH}
								autoComplete="new-password"
							/>
							<PasswordStrength password={password} />
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="confirm">
								{t("auth.resetPassword.confirmPassword", "Confirm password")}
							</Label>
							<PasswordInput
								id="confirm"
								placeholder={t(
									"auth.resetPassword.repeatPassword",
									"Repeat password",
								)}
								value={confirm}
								onChange={(e) => setConfirm(e.target.value)}
								required
								autoComplete="new-password"
								aria-invalid={mismatch ? true : undefined}
								aria-describedby={mismatch ? "confirm-error" : undefined}
							/>
							{mismatch && (
								<p id="confirm-error" className="text-xs text-destructive">
									{t(
										"auth.resetPassword.passwordsNoMatch",
										"Passwords do not match",
									)}
								</p>
							)}
						</div>
						{turnstile.widget}
						<Button
							type="submit"
							className="w-full"
							disabled={isPending || !turnstile.ready || mismatch}
						>
							{isPending && <Loader2 className="size-4 animate-spin" />}
							{t("auth.resetPassword.reset", "Reset password")}
						</Button>
					</form>
				</CardContent>
			</AuthCard>
		</AuthShell>
	);
}
