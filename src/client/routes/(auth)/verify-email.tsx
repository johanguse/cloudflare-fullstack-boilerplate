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
import {
	InputOTP,
	InputOTPGroup,
	InputOTPSlot,
} from "@client/components/ui/input-otp";
import { Label } from "@client/components/ui/label";
import { useAuthTurnstile } from "@client/hooks/use-auth-turnstile";
import { useCooldown } from "@client/hooks/use-cooldown";
import { authClient } from "@client/lib/auth-client";
import { authErrorMessage } from "@client/lib/auth-errors";
import { redirectSearch } from "@client/lib/auth-redirect";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Loader2, Mail, MailWarning } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";

const RESEND_COOLDOWN_SECONDS = 60;

const verifySearchSchema = z.object({
	email: z.string().optional(),
	redirect: z.string().optional(),
	// Set on the emailed link's callback; a signed-in user is redirected by the
	// auth layout, which also shows the success toast.
	verified: z.coerce.string().optional(),
	// Better Auth appends `?error=CODE` when the emailed link fails.
	error: z.string().optional(),
});

export const Route = createFileRoute("/(auth)/verify-email")({
	validateSearch: verifySearchSchema,
	component: VerifyEmailPage,
});

function VerifyEmailPage() {
	const { t } = useTranslation();
	const { email: emailParam, error: linkError, redirect } = Route.useSearch();
	const turnstile = useAuthTurnstile();
	const cooldown = useCooldown();
	const [email, setEmail] = useState(emailParam ?? "");
	const [otp, setOtp] = useState("");
	const [isSending, setIsSending] = useState(false);
	const [isVerifying, setIsVerifying] = useState(false);
	const [otpSent, setOtpSent] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);

	const linkErrorMessage = linkError
		? authErrorMessage(
				t,
				{ code: linkError },
				t("auth.verifyEmail.linkFailed", "This verification link didn't work."),
			)
		: null;

	const handleSendOtp = async () => {
		setErrorMessage(null);
		if (!email) {
			setErrorMessage(
				t("auth.verifyEmail.enterEmail", "Please enter your email"),
			);
			return;
		}
		if (!turnstile.headers) {
			setErrorMessage(
				t(
					"auth.forgotPassword.completeVerification",
					"Please complete the verification",
				),
			);
			return;
		}
		setIsSending(true);
		const { error } = await authClient.emailOtp.sendVerificationOtp(
			{ email, type: "email-verification" },
			{ headers: turnstile.headers },
		);
		setIsSending(false);
		turnstile.reset();
		if (error) {
			setErrorMessage(
				authErrorMessage(
					t,
					error,
					t("auth.verifyEmail.failedToSend", "Failed to send code"),
				),
			);
			return;
		}
		setOtpSent(true);
		setOtp("");
		cooldown.start(RESEND_COOLDOWN_SECONDS);
		toast.success(
			t("auth.verifyEmail.codeSent", "Verification code sent to your email"),
		);
	};

	const handleVerify = async (code: string) => {
		setErrorMessage(null);
		setIsVerifying(true);
		// With autoSignInAfterVerification this also signs the user in; the
		// session signal then lets the auth layout redirect onward.
		const { error } = await authClient.emailOtp.verifyEmail({
			email,
			otp: code,
		});
		setIsVerifying(false);
		if (error) {
			setOtp("");
			setErrorMessage(
				authErrorMessage(
					t,
					error,
					t("auth.verifyEmail.invalidCode", "Invalid code"),
				),
			);
			return;
		}
		toast.success(
			t("auth.verifyEmail.verified", "Email verified! Redirecting..."),
		);
	};

	return (
		<AuthShell>
			<AuthCard>
				<CardHeader className="pb-0 text-center">
					{linkError ? (
						<AuthStatusBadge tone="destructive">
							<MailWarning aria-hidden="true" />
						</AuthStatusBadge>
					) : (
						<AuthStatusBadge>
							<Mail aria-hidden="true" />
						</AuthStatusBadge>
					)}
					<CardTitle>
						{linkError
							? t("auth.verifyEmail.linkFailedTitle", "Link expired or invalid")
							: t("auth.verifyEmail.title", "Verify your email")}
					</CardTitle>
					<CardDescription>
						{linkError
							? t(
									"auth.verifyEmail.linkFailedDescription",
									"Request a verification code below instead.",
								)
							: otpSent
								? t("auth.verifyEmail.enterCodeFor", {
										defaultValue: "Enter the 6-digit code we sent to {{email}}",
										email,
									})
								: emailParam
									? t("auth.verifyEmail.checkInbox", {
											defaultValue:
												"We sent a verification link to {{email}}. Open it, or get a 6-digit code instead.",
											email: emailParam,
										})
									: t(
											"auth.verifyEmail.sendCode",
											"We'll send a verification code to your email",
										)}
					</CardDescription>
				</CardHeader>
				<CardContent className="space-y-4">
					<AuthErrorAlert message={errorMessage ?? linkErrorMessage} />
					{!otpSent ? (
						<form
							className="space-y-3"
							onSubmit={(e) => {
								e.preventDefault();
								void handleSendOtp();
							}}
						>
							<div className="space-y-1.5">
								<Label htmlFor="email">
									{t("auth.verifyEmail.emailLabel", "Email address")}
								</Label>
								<Input
									id="email"
									type="email"
									value={email}
									onChange={(e) => setEmail(e.target.value)}
									placeholder={t("common.emailPlaceholder", "you@example.com")}
									autoComplete="email"
									required
								/>
							</div>
							{turnstile.widget}
							<Button
								type="submit"
								className="w-full"
								disabled={isSending || !turnstile.ready || cooldown.active}
							>
								{isSending && <Loader2 className="size-4 animate-spin" />}
								{cooldown.active
									? t("auth.verifyEmail.resendIn", {
											defaultValue: "Resend code in {{seconds}}s",
											seconds: cooldown.secondsLeft,
										})
									: t("auth.verifyEmail.sendButton", "Send verification code")}
							</Button>
						</form>
					) : (
						<form
							className="space-y-4"
							onSubmit={(e) => {
								e.preventDefault();
								void handleVerify(otp);
							}}
						>
							<div className="flex flex-col items-center gap-2">
								<Label htmlFor="otp" className="sr-only">
									{t("auth.verifyEmail.codeLabel", "Verification code")}
								</Label>
								<InputOTP
									id="otp"
									maxLength={6}
									value={otp}
									onChange={setOtp}
									onComplete={(code) => void handleVerify(code)}
									autoFocus
									disabled={isVerifying}
								>
									<InputOTPGroup>
										{[0, 1, 2, 3, 4, 5].map((i) => (
											<InputOTPSlot key={i} index={i} />
										))}
									</InputOTPGroup>
								</InputOTP>
							</div>
							<Button
								type="submit"
								className="w-full"
								disabled={isVerifying || otp.length < 6}
							>
								{isVerifying && <Loader2 className="size-4 animate-spin" />}
								{t("auth.verifyEmail.verifyButton", "Verify email")}
							</Button>
							<Button
								type="button"
								variant="ghost"
								className="w-full text-sm"
								disabled={cooldown.active}
								onClick={() => setOtpSent(false)}
							>
								{cooldown.active
									? t("auth.verifyEmail.resendIn", {
											defaultValue: "Resend code in {{seconds}}s",
											seconds: cooldown.secondsLeft,
										})
									: t(
											"auth.verifyEmail.resendOrChange",
											"Resend code or change email",
										)}
							</Button>
						</form>
					)}
					<p className="text-center text-sm text-muted-foreground">
						<Link
							to="/login"
							search={redirectSearch(redirect)}
							className="font-medium text-foreground hover:underline"
						>
							{t("auth.verifyEmail.backToSignIn", "Back to sign in")}
						</Link>
					</p>
				</CardContent>
			</AuthCard>
		</AuthShell>
	);
}
