import { useTheme } from "@client/components/layout/ThemeProvider";
import { THEME_OPTIONS } from "@client/components/layout/ThemeSwitch";
import { startOnboardingTour } from "@client/components/onboarding/use-onboarding-tour";
import {
	Avatar,
	AvatarFallback,
	AvatarImage,
} from "@client/components/ui/avatar";
import { ConfirmDialog } from "@client/components/ui/confirm-dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@client/components/ui/dropdown-menu";
import { SidebarMenuButton } from "@client/components/ui/sidebar";
import { useChangeLanguage } from "@client/hooks/use-change-language";
import { authClient } from "@client/lib/auth-client";
import { LANGUAGES, resolveLanguage } from "@client/lib/languages";
import { Link, useNavigate } from "@tanstack/react-router";
import {
	Check,
	ChevronsUpDown,
	CreditCard,
	Languages,
	LogOut,
	Monitor,
	Moon,
	Settings2,
	Sparkles,
	Sun,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

export function UserMenu() {
	const { t, i18n } = useTranslation();
	const changeLanguage = useChangeLanguage();
	const { data: session } = authClient.useSession();
	const { theme, setTheme } = useTheme();
	const [confirmSignOut, setConfirmSignOut] = useState(false);
	const [signingOut, setSigningOut] = useState(false);
	const navigate = useNavigate();

	const user = session?.user;
	if (!user) return null;

	const initials = user.name
		? user.name
				.split(" ")
				.map((n) => n[0])
				.join("")
				.toUpperCase()
				.slice(0, 2)
		: user.email[0].toUpperCase();

	const handleSignOut = async () => {
		setSigningOut(true);
		await authClient.signOut();
		setSigningOut(false);
		setConfirmSignOut(false);
		navigate({ to: "/login" });
	};

	const handleStartTour = () => {
		// Ensure the dashboard-specific tour targets are on screen before starting.
		navigate({ to: "/dashboard" });
		startOnboardingTour();
	};

	const currentLang = resolveLanguage(i18n.language);

	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger
					render={
						<SidebarMenuButton
							size="lg"
							data-tour="user-menu"
							className="data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground"
						/>
					}
				>
					<Avatar className="size-8 shrink-0 rounded-lg">
						{user.image && (
							<AvatarImage src={user.image} alt={user.name ?? user.email} />
						)}
						<AvatarFallback className="rounded-lg text-xs">
							{initials}
						</AvatarFallback>
					</Avatar>
					<div className="grid flex-1 text-left text-sm leading-tight">
						<span className="truncate font-semibold">
							{user.name ?? "User"}
						</span>
						<span className="truncate text-xs text-muted-foreground">
							{user.email}
						</span>
					</div>
					<ChevronsUpDown className="ml-auto size-4 shrink-0" />
				</DropdownMenuTrigger>

				<DropdownMenuContent
					align="end"
					side="top"
					className="w-60 rounded-xl"
					sideOffset={4}
				>
					{/* User info header — plain div, not a GroupLabel */}
					<div className="flex flex-col gap-0.5 px-2 py-1.5">
						<p className="truncate text-sm leading-none font-medium">
							{user.name ?? "User"}
						</p>
						<p className="truncate text-xs leading-none text-muted-foreground">
							{user.email}
						</p>
					</div>

					<DropdownMenuSeparator />

					<DropdownMenuItem render={<Link to="/dashboard/settings" />}>
						<Settings2 className="size-4" />
						{t("userMenu.settings", "Settings")}
					</DropdownMenuItem>
					<DropdownMenuItem render={<Link to="/dashboard/billing" />}>
						<CreditCard className="size-4" />
						{t("userMenu.billing", "Billing")}
					</DropdownMenuItem>

					<DropdownMenuItem onClick={handleStartTour}>
						<Sparkles className="size-4" />
						{t("userMenu.productTour", "Product tour")}
					</DropdownMenuItem>

					<DropdownMenuSeparator />

					{/* Theme submenu */}
					<DropdownMenuSub>
						<DropdownMenuSubTrigger>
							{theme === "dark" ? (
								<Moon className="size-4" />
							) : theme === "light" ? (
								<Sun className="size-4" />
							) : (
								<Monitor className="size-4" />
							)}
							{t("userMenu.appearance", "Appearance")}
						</DropdownMenuSubTrigger>
						<DropdownMenuSubContent>
							{THEME_OPTIONS.map(({ value, label, Icon }) => (
								<DropdownMenuItem key={value} onClick={() => setTheme(value)}>
									<Icon className="size-4" />
									{t(`userMenu.theme.${value}`, label)}
									{theme === value && <Check className="ml-auto size-3.5" />}
								</DropdownMenuItem>
							))}
						</DropdownMenuSubContent>
					</DropdownMenuSub>

					{/* Language submenu */}
					<DropdownMenuSub>
						<DropdownMenuSubTrigger>
							<Languages className="size-4" />
							{t("userMenu.language", "Language")}
						</DropdownMenuSubTrigger>
						<DropdownMenuSubContent>
							{LANGUAGES.map((lang) => (
								<DropdownMenuItem
									key={lang.code}
									onClick={() => changeLanguage(lang.code)}
								>
									<span>{lang.flag}</span>
									<span>{lang.label}</span>
									{currentLang === lang.code && (
										<Check className="ml-auto size-3.5" />
									)}
								</DropdownMenuItem>
							))}
						</DropdownMenuSubContent>
					</DropdownMenuSub>

					<DropdownMenuSeparator />

					<DropdownMenuItem
						onClick={() => setConfirmSignOut(true)}
						className="text-destructive focus:text-destructive"
					>
						<LogOut className="size-4" />
						{t("userMenu.signOut", "Sign out")}
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			<ConfirmDialog
				open={confirmSignOut}
				onOpenChange={setConfirmSignOut}
				isLoading={signingOut}
				title={t("userMenu.signOutConfirmTitle", "Sign out?")}
				description={t(
					"userMenu.signOutConfirmDesc",
					"You'll need to sign in again to access your account.",
				)}
				confirmText={t("userMenu.signOut", "Sign out")}
				onConfirm={() => void handleSignOut()}
			/>
		</>
	);
}
