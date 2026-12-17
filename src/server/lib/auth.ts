import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { admin, captcha, emailOTP } from "better-auth/plugins";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import {
	MAX_PASSWORD_LENGTH,
	MIN_PASSWORD_LENGTH,
	SOCIAL_PROVIDER_IDS,
} from "../../shared/auth";
import { REFERRAL_COOKIE_NAME } from "../../shared/referral";
import * as schema from "../db/schema/auth";
import { sendOtpEmail } from "../services/email";
import { recordReferralAttribution } from "../services/referral";
import { getUserLocale, getUserLocaleByEmail } from "../services/user-locale";
import {
	AUTH_CAPTCHA_ENDPOINTS,
	AUTH_EMAIL_ENDPOINTS,
	AUTH_SIGNED_IN_EMAIL_ENDPOINTS,
	createAuthRateLimiter,
	requireAuthSecret,
} from "./auth-security";
import { createAppConfig } from "./config";
import { readCookie } from "./cookies";
import { buildSocialProviders } from "./social-auth";
import type { AppBindings } from "./types";

export const createAuth = (
	db: DrizzleD1Database,
	env: AppBindings["Bindings"],
) => {
	const config = createAppConfig(env);
	const secret = requireAuthSecret(env.BETTER_AUTH_SECRET);
	if (env.ENVIRONMENT !== "development" && !env.TURNSTILE_SECRET_KEY) {
		throw new Error(
			"TURNSTILE_SECRET_KEY is required outside local development",
		);
	}
	const rateLimiter = createAuthRateLimiter(env.DB, secret);

	const trustedOrigins = env.TRUSTED_ORIGINS
		? env.TRUSTED_ORIGINS.split(",")
				.map((origin) => origin.trim())
				.filter(Boolean)
		: [];

	// Server-side Turnstile verification. The client sends the token in the
	// `x-captcha-response` header; the plugin rejects sign-in, sign-up, and
	// password-reset requests with a missing or invalid token. Only enabled
	// when the secret is configured so local dev without a secret still works.
	const captchaPlugins = env.TURNSTILE_SECRET_KEY
		? [
				captcha({
					provider: "cloudflare-turnstile",
					secretKey: env.TURNSTILE_SECRET_KEY,
					endpoints: AUTH_CAPTCHA_ENDPOINTS,
				}),
			]
		: [];

	return betterAuth({
		database: drizzleAdapter(db, {
			provider: "sqlite",
			schema,
		}),
		secret,
		baseURL: env.BETTER_AUTH_URL ?? config.frontendUrl,
		basePath: "/api/auth",
		trustedOrigins,
		emailAndPassword: {
			enabled: true,
			revokeSessionsOnPasswordReset: true,
			minPasswordLength: MIN_PASSWORD_LENGTH,
			maxPasswordLength: MAX_PASSWORD_LENGTH,
			requireEmailVerification: true,
			async sendResetPassword({ user, url }) {
				if (config.isDevelopment) {
					console.log(`[DEV] Password reset link for ${user.email}: ${url}`);
					return;
				}
				const locale = await getUserLocale(db, user.id);
				const { sendPasswordResetEmail } = await import("../services/email");
				await sendPasswordResetEmail(
					env,
					config,
					{ email: user.email, name: user.name },
					url,
					locale,
				);
			},
		},
		user: {
			// Changing email: the current address confirms first (so a stolen
			// session can't silently take over the account), then the new
			// address verifies itself via sendVerificationEmail below.
			changeEmail: {
				enabled: true,
				async sendChangeEmailConfirmation({ user, newEmail, url }) {
					if (config.isDevelopment) {
						console.log(
							`[DEV] Email change confirmation for ${user.email} -> ${newEmail}: ${url}`,
						);
						return;
					}
					const locale = await getUserLocale(db, user.id);
					const { sendEmailChangeConfirmation } = await import(
						"../services/email"
					);
					await sendEmailChangeConfirmation(
						env,
						config,
						{ email: user.email, name: user.name },
						newEmail,
						url,
						locale,
					);
				},
			},
		},
		emailVerification: {
			// The emailed link signs the user in, so it lands on the dashboard.
			autoSignInAfterVerification: true,
			async sendVerificationEmail({ user, url }) {
				if (config.isDevelopment) {
					console.log(
						`[DEV] Email verification link for ${user.email}: ${url}`,
					);
					return;
				}
				const locale = await getUserLocale(db, user.id);
				const { sendVerifyEmailLink } = await import("../services/email");
				await sendVerifyEmailLink(
					env,
					config,
					{ email: user.email, name: user.name },
					url,
					locale,
				);
			},
		},
		// Only providers with both credentials configured are registered; the
		// client discovers them via GET /api/v1/auth/providers.
		socialProviders: buildSocialProviders(env),
		account: {
			accountLinking: {
				enabled: true,
				// Google and GitHub verify emails, so a matching address can link.
				trustedProviders: [...SOCIAL_PROVIDER_IDS],
			},
		},
		// D1 is authoritative for sessions and single-use verification values.
		// In particular, OTP consumption uses the adapter's DELETE ... RETURNING.
		verification: { storeInDatabase: true },
		hooks: {
			before: createAuthMiddleware(async (ctx) => {
				if (
					!ctx.path ||
					!(
						AUTH_EMAIL_ENDPOINTS.includes(ctx.path) ||
						AUTH_SIGNED_IN_EMAIL_ENDPOINTS.includes(ctx.path)
					)
				) {
					return;
				}
				const email = ctx.body?.newEmail ?? ctx.body?.email;
				if (typeof email !== "string") return;
				const result = await rateLimiter.consume(
					`recipient:${email.trim().toLowerCase()}`,
					{
						window: 15 * 60,
						max: 5,
					},
				);
				if (!result.allowed) {
					// Headers set via ctx.setHeader are dropped when the hook throws.
					throw new APIError(
						"TOO_MANY_REQUESTS",
						{ message: "Too many email requests. Please try again later." },
						{ "Retry-After": String(result.retryAfter) },
					);
				}
			}),
		},
		databaseHooks: {
			user: {
				create: {
					after: async (created, ctx) => {
						// Referral attribution: a `/r/:code` link sets a cookie that both
						// email and OAuth signups carry back here. Never let attribution
						// failures block account creation.
						const referralCode = readCookie(
							ctx?.headers ?? ctx?.request?.headers,
							REFERRAL_COOKIE_NAME,
						);
						if (referralCode) {
							try {
								await recordReferralAttribution(db, {
									code: referralCode,
									referredUserId: created.id,
								});
							} catch (e) {
								console.error("[auth] referral attribution failed:", e);
							}
						}

						if (config.isDevelopment) {
							console.log(`[DEV] Welcome email would go to ${created.email}`);
							return;
						}
						try {
							const { sendWelcomeEmail } = await import("../services/email");
							// locale defaults to "en" for new users; they can update it in settings
							const locale = (created as { locale?: string }).locale ?? "en";
							await sendWelcomeEmail(
								env,
								config,
								created.email,
								created.name,
								locale,
							);
						} catch (e) {
							console.error("[auth] welcome email failed:", e);
						}
					},
				},
			},
		},
		plugins: [
			...captchaPlugins,
			// Suspend/ban users (blocks sign-in and revokes sessions) and let
			// admins impersonate a user for support, for at most one hour.
			admin({
				adminRoles: ["admin"],
				defaultRole: "user",
				impersonationSessionDuration: 60 * 60,
				bannedUserMessage:
					"This account has been suspended. Contact support if you think this is a mistake.",
			}),
			emailOTP({
				expiresIn: 600,
				// Code sign-in is for existing accounts; new accounts go through
				// /register (name, password policy, referral hint).
				disableSignUp: true,
				storeOTP: "hashed",
				async sendVerificationOTP({ email, otp, type }) {
					if (config.isDevelopment) {
						console.log(`[DEV] OTP for ${email} (${type}): ${otp}`);
						return;
					}
					const locale = await getUserLocaleByEmail(db, email);
					await sendOtpEmail(env, config, email, otp, type, locale);
				},
			}),
		],
		rateLimit: {
			enabled: true,
			customStorage: rateLimiter,
			window: 60,
			max: 10,
		},
		advanced: {
			ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
			crossSubDomainCookies: {
				enabled: true,
			},
		},
		session: {
			storeSessionInDatabase: true,
			cookieCache: {
				enabled: false,
			},
		},
	});
};

export type BetterAuthInstance = ReturnType<typeof createAuth>;
