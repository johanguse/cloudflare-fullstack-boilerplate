import { AuthErrorAlert } from "@client/components/auth/AuthErrorAlert";
import { Button } from "@client/components/ui/button";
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
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

const RESEND_COOLDOWN_SECONDS = 60;

/**
 * Passwordless sign-in for existing accounts via a 6-digit emailed code
 * (Better Auth emailOTP "sign-in"). On success the session signal fires and
 * the auth layout redirects.
 */
export function EmailCodeSignIn({
	initialEmail = "",
	onUsePassword,
}: {
	initialEmail?: string;
	onUsePassword: () => void;
}) {
	const { t } = useTranslation();
	const turnstile = useAuthTurnstile();
	const cooldown = useCooldown();
	const [email, setEmail] = useState(initialEmail);
	const [otp, setOtp] = useState("");
	const [codeSent, setCodeSent] = useState(false);
	const [sending, setSending] = useState(false);
	const [verifying, setVerifying] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);

	const sendCode = async () => {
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
		setSending(true);
		const { error } = await authClient.emailOtp.sendVerificationOtp(
			{ email, type: "sign-in" },
			{ headers: turnstile.headers },
		);
		setSending(false);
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
		setCodeSent(true);
		cooldown.start(RESEND_COOLDOWN_SECONDS);
		toast.success(
			t(
				"auth.login.codeSent",
				"If an account exists for that email, we've sent a sign-in code.",
			),
		);
	};

	const verify = async (code: string) => {
		setErrorMessage(null);
		setVerifying(true);
		const { error } = await authClient.signIn.emailOtp({ email, otp: code });
		setVerifying(false);
		if (error) {
			setOtp("");
			setErrorMessage(
				authErrorMessage(
					t,
					error,
					t("auth.verifyEmail.invalidCode", "Invalid code"),
				),
			);
		}
	};

	return (
		<div className="space-y-4">
			<AuthErrorAlert message={errorMessage} />
			{!codeSent ? (
				<form
					className="space-y-3"
					onSubmit={(e) => {
						e.preventDefault();
						void sendCode();
					}}
				>
					<div className="space-y-1.5">
						<Label htmlFor="code-email">{t("common.email", "Email")}</Label>
						<Input
							id="code-email"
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
						disabled={sending || !turnstile.ready || !email}
					>
						{sending && <Loader2 className="size-4 animate-spin" />}
						{t("auth.login.sendCode", "Email me a code")}
					</Button>
				</form>
			) : (
				<form
					className="space-y-4"
					onSubmit={(e) => {
						e.preventDefault();
						void verify(otp);
					}}
				>
					<div className="space-y-2">
						<Label htmlFor="sign-in-otp">
							{t("auth.verifyEmail.codeLabel", "Verification code")}
						</Label>
						<p className="text-xs text-muted-foreground">
							{t("auth.login.codeSentTo", {
								defaultValue: "Enter the 6-digit code sent to {{email}}.",
								email,
							})}
						</p>
						<InputOTP
							id="sign-in-otp"
							maxLength={6}
							value={otp}
							onChange={setOtp}
							onComplete={(code) => void verify(code)}
							autoFocus
							containerClassName="justify-center"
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
						disabled={verifying || otp.length < 6}
					>
						{verifying && <Loader2 className="size-4 animate-spin" />}
						{t("auth.login.cardTitle", "Sign in")}
					</Button>
					<Button
						type="button"
						variant="ghost"
						className="w-full text-sm"
						disabled={cooldown.active}
						onClick={() => {
							setCodeSent(false);
							setOtp("");
						}}
					>
						{cooldown.active
							? t("auth.verifyEmail.resendIn", {
									defaultValue: "Resend code in {{seconds}}s",
									seconds: cooldown.secondsLeft,
								})
							: t("auth.verifyEmail.resend", "Send a new code")}
					</Button>
				</form>
			)}
			<Button
				type="button"
				variant="link"
				className="w-full text-sm"
				onClick={onUsePassword}
			>
				{t("auth.login.usePassword", "Sign in with password instead")}
			</Button>
		</div>
	);
}
