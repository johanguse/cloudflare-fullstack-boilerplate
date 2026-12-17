import { AuthErrorAlert } from "@client/components/auth/AuthErrorAlert";
import { AuthShell } from "@client/components/auth/AuthShell";
import { AuthCard } from "@client/components/auth/AuthSurface";
import {
	PasswordStrength,
	passwordMeetsPolicy,
} from "@client/components/auth/PasswordStrength";
import { SocialLogin } from "@client/components/auth/SocialLogin";
import { PromoCodeBadge } from "@client/components/billing/PromoCodeBadge";
import { Button } from "@client/components/ui/button";
import {
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@client/components/ui/card";
import { Input } from "@client/components/ui/input";
import { Label } from "@client/components/ui/label";
import { PasswordInput } from "@client/components/ui/password-input";
import { useAuthTurnstile } from "@client/hooks/use-auth-turnstile";
import { authClient } from "@client/lib/auth-client";
import { authErrorMessage } from "@client/lib/auth-errors";
import { redirectSearch, safeRedirectPath } from "@client/lib/auth-redirect";
import { hasCookie } from "@client/lib/cookies";
import { MIN_PASSWORD_LENGTH } from "@shared/auth";
import {
	REFERRAL_COOKIE_NAME,
	REFERRED_REWARD_CREDITS,
} from "@shared/referral";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Gift, Loader2 } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";

const registerSearchSchema = z.object({
	redirect: z.string().optional(),
});

export const Route = createFileRoute("/(auth)/register")({
	validateSearch: registerSearchSchema,
	component: RegisterPage,
});

function RegisterPage() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { redirect } = Route.useSearch();
	const destination = safeRedirectPath(redirect);
	const turnstile = useAuthTurnstile();
	const [name, setName] = useState("");
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [emailError, setEmailError] = useState<string | null>(null);
	const [isPending, startTransition] = useTransition();
	const [referred, setReferred] = useState(false);
	// A `/r/:code` link drops a (non-HttpOnly) attribution cookie; surface a hint
	// so the visitor knows the bonus will apply. Attribution itself is recorded
	// server-side at account creation.
	useEffect(() => {
		setReferred(hasCookie(REFERRAL_COOKIE_NAME));
	}, []);

	const passwordsMismatch =
		confirmPassword.length > 0 && confirmPassword !== password;

	const handleRegister = (e: React.FormEvent) => {
		e.preventDefault();
		setErrorMessage(null);
		setEmailError(null);
		if (!passwordMeetsPolicy(password)) {
			setErrorMessage(
				t("auth.register.passwordTooShort", {
					defaultValue: "Password must be at least {{count}} characters",
					count: MIN_PASSWORD_LENGTH,
				}),
			);
			return;
		}
		if (password !== confirmPassword) {
			setErrorMessage(
				t("auth.resetPassword.passwordsNoMatch", "Passwords do not match"),
			);
			return;
		}
		if (!turnstile.headers) {
			setErrorMessage(
				t(
					"auth.register.completeVerification",
					"Please complete the verification",
				),
			);
			return;
		}
		const headers = turnstile.headers;
		startTransition(async () => {
			const { error } = await authClient.signUp.email(
				{
					name,
					email,
					password,
					// The emailed link signs the user in and lands back here, where the
					// auth layout continues to `redirect`.
					callbackURL: `/verify-email?verified=1${
						redirect ? `&redirect=${encodeURIComponent(destination)}` : ""
					}`,
				},
				{ headers },
			);
			turnstile.reset();
			if (error) {
				const message = authErrorMessage(
					t,
					error,
					t("auth.register.failed", "Could not create your account"),
				);
				if (
					error.code === "USER_ALREADY_EXISTS" ||
					error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
				) {
					setEmailError(message);
					return;
				}
				setErrorMessage(message);
				return;
			}
			toast.success(
				t(
					"auth.register.accountCreated",
					"Account created! Check your email to verify.",
				),
			);
			navigate({
				to: "/verify-email",
				search: { email, ...redirectSearch(redirect) },
			});
		});
	};

	return (
		<AuthShell variant="split">
			<div className="mb-6 text-center">
				<h1 className="text-2xl font-semibold tracking-tight">
					{t("auth.register.title", "Create account")}
				</h1>
				<p className="mt-1 text-sm text-muted-foreground">
					{t("auth.register.subtitle", "Get started in less than a minute")}
				</p>
			</div>

			<AuthCard>
				<CardHeader className="pb-0">
					<CardTitle className="text-base">
						{t("auth.register.cardTitle", "Sign up")}
					</CardTitle>
					<CardDescription>
						{t(
							"auth.register.cardDescription",
							"Create your account to get started",
						)}
					</CardDescription>
				</CardHeader>

				<CardContent className="space-y-4">
					<PromoCodeBadge />
					{referred && (
						<div className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
							<Gift className="size-4 shrink-0 text-primary" />
							<span>
								{t("auth.register.referralBonus", {
									defaultValue:
										"You were invited! Get {{credits}} bonus credits after your first subscription.",
									credits: REFERRED_REWARD_CREDITS,
								})}
							</span>
						</div>
					)}
					<SocialLogin redirectTo={destination} />
					<AuthErrorAlert message={errorMessage} />

					<form onSubmit={handleRegister} className="space-y-3">
						<div className="space-y-1.5">
							<Label htmlFor="name">{t("common.name", "Name")}</Label>
							<Input
								id="name"
								placeholder={t("auth.register.namePlaceholder", "Your name")}
								value={name}
								onChange={(e) => setName(e.target.value)}
								required
								autoComplete="name"
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="email">{t("common.email", "Email")}</Label>
							<Input
								id="email"
								type="email"
								placeholder={t("common.emailPlaceholder", "you@example.com")}
								value={email}
								onChange={(e) => {
									setEmail(e.target.value);
									setEmailError(null);
								}}
								required
								autoComplete="email"
								aria-invalid={emailError ? true : undefined}
								aria-describedby={emailError ? "email-error" : undefined}
							/>
							{emailError && (
								<p id="email-error" className="text-xs text-destructive">
									{emailError}{" "}
									<Link
										to="/login"
										search={redirectSearch(redirect)}
										className="font-medium underline"
									>
										{t("auth.register.signIn", "Sign in")}
									</Link>
								</p>
							)}
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="password">
								{t("common.password", "Password")}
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
								autoComplete="new-password"
								minLength={MIN_PASSWORD_LENGTH}
							/>
							<PasswordStrength password={password} />
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="confirm-password">
								{t("auth.register.confirmPassword", "Confirm password")}
							</Label>
							<PasswordInput
								id="confirm-password"
								value={confirmPassword}
								onChange={(e) => setConfirmPassword(e.target.value)}
								required
								autoComplete="new-password"
								aria-invalid={passwordsMismatch ? true : undefined}
								aria-describedby={
									passwordsMismatch ? "confirm-password-error" : undefined
								}
							/>
							{passwordsMismatch && (
								<p
									id="confirm-password-error"
									className="text-xs text-destructive"
								>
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
							disabled={isPending || !turnstile.ready}
						>
							{isPending && <Loader2 className="size-4 animate-spin" />}
							{t("auth.register.createAccount", "Create account")}
						</Button>
					</form>
				</CardContent>

				<CardFooter className="justify-center">
					<p className="text-sm text-muted-foreground">
						{t("auth.register.alreadyHaveAccount", "Already have an account?")}{" "}
						<Link
							to="/login"
							search={redirectSearch(redirect)}
							className="font-medium text-foreground hover:underline"
						>
							{t("auth.register.signIn", "Sign in")}
						</Link>
					</p>
				</CardFooter>
			</AuthCard>
		</AuthShell>
	);
}
