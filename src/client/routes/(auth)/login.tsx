import { AuthErrorAlert } from "@client/components/auth/AuthErrorAlert";
import { AuthShell } from "@client/components/auth/AuthShell";
import { AuthCard } from "@client/components/auth/AuthSurface";
import { EmailCodeSignIn } from "@client/components/auth/EmailCodeSignIn";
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
import {
	authErrorMessage,
	isEmailNotVerifiedError,
} from "@client/lib/auth-errors";
import { redirectSearch, safeRedirectPath } from "@client/lib/auth-redirect";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2, Mail } from "lucide-react";
import { useState, useTransition } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

const loginSearchSchema = z.object({
	redirect: z.string().optional(),
});

export const Route = createFileRoute("/(auth)/login")({
	validateSearch: loginSearchSchema,
	component: LoginPage,
});

function LoginPage() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { redirect } = Route.useSearch();
	const destination = safeRedirectPath(redirect);
	const turnstile = useAuthTurnstile();
	const [mode, setMode] = useState<"password" | "code">("password");
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [isPending, startTransition] = useTransition();

	const handleEmailLogin = (e: React.FormEvent) => {
		e.preventDefault();
		setErrorMessage(null);
		if (!turnstile.headers) {
			setErrorMessage(
				t(
					"auth.login.completeVerification",
					"Please complete the verification",
				),
			);
			return;
		}
		const headers = turnstile.headers;
		startTransition(async () => {
			const { error } = await authClient.signIn.email(
				{ email, password, callbackURL: destination },
				{ headers },
			);
			turnstile.reset();
			if (error) {
				// requireEmailVerification blocks sign-in; send them to verify.
				if (isEmailNotVerifiedError(error)) {
					navigate({
						to: "/verify-email",
						search: { email, ...redirectSearch(redirect) },
					});
					return;
				}
				setErrorMessage(
					authErrorMessage(
						t,
						error,
						t("auth.login.signInFailed", "Sign in failed"),
					),
				);
				return;
			}
			navigate({ href: destination, replace: true });
		});
	};

	return (
		<AuthShell variant="split">
			<div className="mb-6 text-center">
				<h1 className="text-2xl font-semibold tracking-tight">
					{t("auth.login.title", "Welcome back")}
				</h1>
				<p className="mt-1 text-sm text-muted-foreground">
					{t("auth.login.subtitle", "Sign in to your account")}
				</p>
			</div>

			<AuthCard>
				<CardHeader className="pb-0">
					<CardTitle className="text-base">
						{t("auth.login.cardTitle", "Sign in")}
					</CardTitle>
					<CardDescription>
						{mode === "password"
							? t("auth.login.cardDescription", "Enter your credentials below")
							: t(
									"auth.login.codeDescription",
									"We'll email you a one-time sign-in code",
								)}
					</CardDescription>
				</CardHeader>

				<CardContent className="space-y-4">
					<PromoCodeBadge />
					<SocialLogin redirectTo={destination} />

					{mode === "code" ? (
						<EmailCodeSignIn
							initialEmail={email}
							onUsePassword={() => setMode("password")}
						/>
					) : (
						<>
							<AuthErrorAlert message={errorMessage} />
							<form onSubmit={handleEmailLogin} className="space-y-3">
								<div className="space-y-1.5">
									<Label htmlFor="email">{t("common.email", "Email")}</Label>
									<Input
										id="email"
										type="email"
										placeholder={t(
											"common.emailPlaceholder",
											"you@example.com",
										)}
										value={email}
										onChange={(e) => setEmail(e.target.value)}
										required
										autoComplete="email"
									/>
								</div>
								<div className="space-y-1.5">
									<div className="flex items-center justify-between">
										<Label htmlFor="password">
											{t("common.password", "Password")}
										</Label>
										<Link
											to="/forgot-password"
											className="text-xs text-muted-foreground hover:text-foreground"
										>
											{t("common.forgotPassword", "Forgot password?")}
										</Link>
									</div>
									<PasswordInput
										id="password"
										value={password}
										onChange={(e) => setPassword(e.target.value)}
										required
										autoComplete="current-password"
									/>
								</div>
								{turnstile.widget}
								<Button
									type="submit"
									className="w-full"
									disabled={isPending || !turnstile.ready}
								>
									{isPending && <Loader2 className="size-4 animate-spin" />}
									{t("auth.login.cardTitle", "Sign in")}
								</Button>
							</form>
							<Button
								type="button"
								variant="link"
								className="w-full gap-1.5 text-sm"
								onClick={() => setMode("code")}
							>
								<Mail className="size-3.5" aria-hidden="true" />
								{t("auth.login.useCode", "Email me a sign-in code instead")}
							</Button>
						</>
					)}
				</CardContent>

				<CardFooter className="justify-center">
					<p className="text-sm text-muted-foreground">
						{t("auth.login.noAccount", "Don't have an account?")}{" "}
						<Link
							to="/register"
							search={redirectSearch(redirect)}
							className="font-medium text-foreground hover:underline"
						>
							{t("auth.login.signUp", "Sign up")}
						</Link>
					</p>
				</CardFooter>
			</AuthCard>
		</AuthShell>
	);
}
