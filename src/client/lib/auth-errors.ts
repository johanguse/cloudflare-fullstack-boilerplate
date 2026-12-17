import type { TFunction } from "i18next";

export interface AuthClientError {
	code?: string;
	message?: string;
	status?: number;
}

/** Reset/verification links that can't succeed on retry. */
export function isInvalidTokenError(error: AuthClientError | null | undefined) {
	return error?.code === "INVALID_TOKEN" || error?.code === "TOKEN_EXPIRED";
}

export function isEmailNotVerifiedError(
	error: AuthClientError | null | undefined,
) {
	return error?.code === "EMAIL_NOT_VERIFIED";
}

/**
 * Translate a Better Auth client error into a user-facing message. Known codes
 * get specific copy; anything else uses the server message, then `fallback`.
 */
export function authErrorMessage(
	t: TFunction,
	error: AuthClientError | null | undefined,
	fallback: string,
): string {
	if (!error) return fallback;
	if (error.status === 429) {
		return t(
			"auth.errors.rateLimited",
			"Too many attempts. Please wait a moment and try again.",
		);
	}
	switch (error.code) {
		case "INVALID_EMAIL_OR_PASSWORD":
			return t(
				"auth.errors.invalidCredentials",
				"Incorrect email or password.",
			);
		case "USER_ALREADY_EXISTS":
		case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
			return t(
				"auth.errors.userExists",
				"An account with this email already exists.",
			);
		case "EMAIL_NOT_VERIFIED":
			return t(
				"auth.errors.emailNotVerified",
				"Please verify your email before signing in.",
			);
		case "PASSWORD_TOO_SHORT":
			return t("auth.errors.passwordTooShort", "Password is too short.");
		case "PASSWORD_TOO_LONG":
			return t("auth.errors.passwordTooLong", "Password is too long.");
		case "INVALID_TOKEN":
		case "TOKEN_EXPIRED":
			return t(
				"auth.errors.invalidToken",
				"This link is invalid or has expired.",
			);
		case "INVALID_OTP":
			return t("auth.errors.invalidOtp", "That code is incorrect.");
		case "OTP_EXPIRED":
			return t(
				"auth.errors.otpExpired",
				"That code has expired. Request a new one.",
			);
		case "TOO_MANY_ATTEMPTS":
			return t(
				"auth.errors.tooManyAttempts",
				"Too many incorrect codes. Request a new one.",
			);
		case "MISSING_RESPONSE":
		case "VERIFICATION_FAILED":
			return t(
				"auth.errors.captchaFailed",
				"Security check failed. Please try again.",
			);
		default:
			return error.message || fallback;
	}
}
