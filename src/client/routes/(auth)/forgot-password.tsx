import { AuthErrorAlert } from "@client/components/auth/AuthErrorAlert";
import { AuthShell } from "@client/components/auth/AuthShell";
import { AuthCard, AuthStatusBadge } from "@client/components/auth/AuthSurface";
import { Button } from "@client/components/ui/button";
import {
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@client/components/ui/card";
import { Input } from "@client/components/ui/input";
import { Label } from "@client/components/ui/label";
import { useAuthTurnstile } from "@client/hooks/use-auth-turnstile";
import { authClient } from "@client/lib/auth-client";
import { authErrorMessage } from "@client/lib/auth-errors";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, KeyRound, Loader2, MailCheck } from "lucide-react";
import { useState, useTransition } from "react";
import { useTranslation } from "react-i18next";

export const Route = createFileRoute("/(auth)/forgot-password")({
	component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
	const { t } = useTranslation();
	const turnstile = useAuthTurnstile();
	const [email, setEmail] = useState("");
	const [sent, setSent] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [isPending, startTransition] = useTransition();

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		setErrorMessage(null);
		if (!turnstile.headers) {
			setErrorMessage(
				t(
					"auth.forgotPassword.completeVerification",
					"Please complete the verification",
				),
			);
			return;
		}
		const headers = turnstile.headers;
		startTransition(async () => {
			try {
				const { error } = await authClient.requestPasswordReset(
					{ email, redirectTo: `${window.location.origin}/reset-password` },
					{ headers },
				);
				turnstile.reset();
				if (error) {
					setErrorMessage(
						authErrorMessage(
							t,
							error,
							t(
								"auth.forgotPassword.failedToSend",
								"Failed to send reset email",
							),
						),
					);
					return;
				}
				setSent(true);
			} catch {
				turnstile.reset();
				setErrorMessage(
					t(
						"auth.forgotPassword.unexpectedError",
						"An unexpected error occurred. Please try again.",
					),
				);
			}
		});
	};

	return (
		<AuthShell>
			<AuthCard>
				<CardHeader className="pb-0 text-center">
					<AuthStatusBadge tone={sent ? "success" : "primary"}>
						{sent ? (
							<MailCheck aria-hidden="true" />
						) : (
							<KeyRound aria-hidden="true" />
						)}
					</AuthStatusBadge>
					<CardTitle>
						{t("auth.forgotPassword.title", "Reset password")}
					</CardTitle>
					<CardDescription>
						{sent
							? t(
									"auth.forgotPassword.subtitleSent",
									"Check your email for a reset link",
								)
							: t(
									"auth.forgotPassword.subtitleSend",
									"Enter your email and we'll send you a reset link",
								)}
					</CardDescription>
				</CardHeader>
				<CardContent className="space-y-4">
					<AuthErrorAlert message={errorMessage} />
					{sent ? (
						<div className="space-y-4">
							<div className="space-y-2 rounded-lg border border-border bg-muted/50 p-4 text-center">
								<p className="text-sm">
									{t(
										"auth.forgotPassword.sentMessage",
										"We sent a reset link to",
									)}{" "}
									<strong>{email}</strong>
								</p>
								<p className="text-xs text-muted-foreground">
									{t(
										"auth.forgotPassword.expiryNote",
										"The link expires in 1 hour. Check your spam folder if you don't see it.",
									)}
								</p>
							</div>
							<Button
								variant="outline"
								className="w-full"
								onClick={() => setSent(false)}
							>
								{t("auth.forgotPassword.sendAnother", "Send another email")}
							</Button>
						</div>
					) : (
						<form onSubmit={handleSubmit} className="space-y-3">
							<div className="space-y-1.5">
								<Label htmlFor="email">{t("common.email", "Email")}</Label>
								<Input
									id="email"
									type="email"
									placeholder={t("common.emailPlaceholder", "you@example.com")}
									value={email}
									onChange={(e) => setEmail(e.target.value)}
									required
									autoComplete="email"
								/>
							</div>
							{turnstile.widget}
							<Button
								type="submit"
								className="w-full"
								disabled={isPending || !turnstile.ready}
							>
								{isPending && <Loader2 className="size-4 animate-spin" />}
								{t("auth.forgotPassword.sendLink", "Send reset link")}
							</Button>
						</form>
					)}
					<Link
						to="/login"
						className="flex items-center justify-center gap-1 text-sm text-muted-foreground hover:text-foreground"
					>
						<ArrowLeft className="size-3.5" aria-hidden="true" />
						{t("auth.forgotPassword.back", "Back to sign in")}
					</Link>
				</CardContent>
			</AuthCard>
		</AuthShell>
	);
}
