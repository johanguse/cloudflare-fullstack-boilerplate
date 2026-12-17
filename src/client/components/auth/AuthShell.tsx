import { LanguageSwitcher } from "@client/components/layout/LanguageSwitcher";
import { ThemeSwitch } from "@client/components/layout/ThemeSwitch";
import { APP_NAME } from "@client/lib/app-config";
import { Link } from "@tanstack/react-router";
import { CreditCard, ShieldCheck, Zap } from "lucide-react";
import type * as React from "react";
import { useTranslation } from "react-i18next";

/** Subtle grid texture bound to the theme's border token. */
const gridTexture: React.CSSProperties = {
	backgroundImage:
		"linear-gradient(to right, var(--border) 1px, transparent 1px), linear-gradient(to bottom, var(--border) 1px, transparent 1px)",
	backgroundSize: "2.25rem 2.25rem",
};

function AppWordmark() {
	return (
		<Link
			to="/"
			className="inline-flex items-center gap-2 rounded-sm text-base font-semibold tracking-tight focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
		>
			<span
				aria-hidden="true"
				className="flex size-7 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground"
			>
				{APP_NAME.charAt(0)}
			</span>
			{APP_NAME}
		</Link>
	);
}

/**
 * Desktop side panel for the entry pages. Replace the copy and bullets with
 * your product's pitch; keep it short so the form stays the focus.
 */
function HighlightsPanel() {
	const { t } = useTranslation();
	const highlights = [
		{
			Icon: Zap,
			title: t("auth.shell.fast.title", "Fast everywhere"),
			body: t(
				"auth.shell.fast.body",
				"Runs on Cloudflare's edge, close to every user.",
			),
		},
		{
			Icon: ShieldCheck,
			title: t("auth.shell.secure.title", "Secure by default"),
			body: t(
				"auth.shell.secure.body",
				"Bot protection, rate limits and verified email on every account.",
			),
		},
		{
			Icon: CreditCard,
			title: t("auth.shell.billing.title", "Billing built in"),
			body: t(
				"auth.shell.billing.body",
				"Plans, credits and invoices ready from day one.",
			),
		},
	];

	return (
		<aside className="relative hidden overflow-hidden border-e border-border bg-muted/45 lg:order-first lg:flex lg:flex-col lg:justify-between lg:p-10 xl:p-14 dark:bg-card/40">
			<div
				aria-hidden="true"
				className="pointer-events-none absolute inset-0 opacity-50 dark:opacity-25"
				style={gridTexture}
			/>
			<div
				aria-hidden="true"
				className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-primary"
			/>
			<div className="relative">
				<AppWordmark />
			</div>
			<div className="relative my-auto max-w-md py-8">
				<h2 className="text-3xl leading-tight font-semibold tracking-tight text-balance">
					{t("auth.shell.headline", "Everything you need to launch your SaaS.")}
				</h2>
				<ul className="mt-8 border-t border-border">
					{highlights.map(({ Icon, title, body }) => (
						<li
							key={title}
							className="grid grid-cols-[1.75rem_1fr] items-start gap-3 border-b border-border py-3.5"
						>
							<span className="mt-0.5 flex size-6 items-center justify-center rounded-md border border-border bg-background text-primary">
								<Icon className="size-3.5" aria-hidden="true" />
							</span>
							<div>
								<p className="text-sm leading-snug font-medium">{title}</p>
								<p className="mt-0.5 text-xs leading-relaxed text-foreground/70">
									{body}
								</p>
							</div>
						</li>
					))}
				</ul>
			</div>
			<p className="relative text-xs text-foreground/70">
				© {new Date().getFullYear()} {APP_NAME}
			</p>
		</aside>
	);
}

/**
 * Layout for auth screens.
 * - `split`: form + highlights panel on large screens (sign in, sign up)
 * - `focused`: single centered column (reset password, verify email)
 */
export function AuthShell({
	children,
	variant = "focused",
}: {
	children: React.ReactNode;
	variant?: "split" | "focused";
}) {
	const isSplit = variant === "split";

	const formColumn = (
		<div className="relative flex min-h-svh flex-col justify-between px-5 py-8 sm:px-8 sm:py-10">
			{!isSplit && (
				<div
					aria-hidden="true"
					className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-primary"
				/>
			)}
			<main className="my-auto flex flex-col justify-center py-4">
				<div className="mx-auto w-full max-w-sm animate-in duration-300 fade-in slide-in-from-bottom-2 motion-reduce:animate-none">
					{/* The split panel owns the wordmark on desktop. */}
					<div
						className={
							isSplit
								? "mb-7 flex justify-center lg:hidden"
								: "mb-7 flex justify-center"
						}
					>
						<AppWordmark />
					</div>
					{children}
				</div>
			</main>
			<footer className="mx-auto mt-6 flex w-full max-w-sm items-center justify-center gap-3 pt-2">
				<ThemeSwitch />
				<LanguageSwitcher />
			</footer>
		</div>
	);

	if (!isSplit) {
		return (
			<div className="relative min-h-svh bg-background">
				<div
					aria-hidden="true"
					className="pointer-events-none absolute inset-0 opacity-30 dark:opacity-15"
					style={gridTexture}
				/>
				{formColumn}
			</div>
		);
	}

	// Form first in DOM order so keyboard/screen-reader users reach it
	// immediately; `lg:order-first` moves the panel visually to the start.
	return (
		<div className="grid min-h-svh bg-background lg:grid-cols-[1.15fr_1fr] xl:grid-cols-[1.25fr_1fr]">
			{formColumn}
			<HighlightsPanel />
		</div>
	);
}
