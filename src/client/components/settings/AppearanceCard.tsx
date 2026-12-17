import { type Theme, useTheme } from "@client/components/layout/ThemeProvider";
import { SettingsCard } from "@client/components/settings/SettingsCard";
import { Label } from "@client/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@client/components/ui/radio-group";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@client/components/ui/select";
import { useChangeLanguage } from "@client/hooks/use-change-language";
import {
	LANGUAGES,
	type LanguageCode,
	resolveLanguage,
} from "@client/lib/languages";
import { cn } from "@client/lib/utils";
import { useTranslation } from "react-i18next";

/** Miniature app preview in a given palette. */
function ThemePreview({ variant }: { variant: "light" | "dark" | "system" }) {
	const light = (
		<div className="space-y-1.5 rounded-sm bg-[#ecedef] p-2">
			<div className="space-y-1.5 rounded-md bg-white p-2 shadow-xs">
				<div className="h-1.5 w-2/3 rounded-lg bg-[#ecedef]" />
				<div className="h-1.5 w-full rounded-lg bg-[#ecedef]" />
			</div>
			<div className="flex items-center gap-1.5 rounded-md bg-white p-2 shadow-xs">
				<div className="size-3 rounded-full bg-[#ecedef]" />
				<div className="h-1.5 w-full rounded-lg bg-[#ecedef]" />
			</div>
		</div>
	);
	const dark = (
		<div className="space-y-1.5 rounded-sm bg-slate-950 p-2">
			<div className="space-y-1.5 rounded-md bg-slate-800 p-2 shadow-xs">
				<div className="h-1.5 w-2/3 rounded-lg bg-slate-400" />
				<div className="h-1.5 w-full rounded-lg bg-slate-400" />
			</div>
			<div className="flex items-center gap-1.5 rounded-md bg-slate-800 p-2 shadow-xs">
				<div className="size-3 rounded-full bg-slate-400" />
				<div className="h-1.5 w-full rounded-lg bg-slate-400" />
			</div>
		</div>
	);
	if (variant === "light") return light;
	if (variant === "dark") return dark;
	return (
		<div className="grid grid-cols-2 overflow-hidden rounded-sm">
			<div className="[&>div]:rounded-none">{light}</div>
			<div className="[&>div]:rounded-none">{dark}</div>
		</div>
	);
}

export function AppearanceCard() {
	const { t } = useTranslation();
	const { theme, setTheme } = useTheme();
	const options: Array<{ value: Theme; label: string }> = [
		{ value: "light", label: t("userMenu.theme.light", "Light") },
		{ value: "dark", label: t("userMenu.theme.dark", "Dark") },
		{ value: "system", label: t("userMenu.theme.system", "System") },
	];

	return (
		<SettingsCard
			title={t("settings.appearance.theme", "Theme")}
			description={t(
				"settings.appearance.themeDesc",
				"Choose how the app looks. System follows your device setting.",
			)}
		>
			<RadioGroup
				value={theme}
				onValueChange={(value) => setTheme(value as Theme)}
				className="grid max-w-xl grid-cols-1 gap-4 sm:grid-cols-3"
				aria-label={t("settings.appearance.theme", "Theme")}
			>
				{options.map(({ value, label }) => (
					<Label
						key={value}
						className="flex cursor-pointer flex-col items-stretch gap-2 font-normal"
					>
						<div
							className={cn(
								"rounded-md border-2 p-1 transition-colors",
								theme === value
									? "border-primary"
									: "border-muted hover:border-accent",
							)}
						>
							<ThemePreview variant={value} />
						</div>
						<span className="flex items-center justify-center gap-2 text-sm">
							<RadioGroupItem value={value} />
							{label}
						</span>
					</Label>
				))}
			</RadioGroup>
		</SettingsCard>
	);
}

export function LanguageCard() {
	const { t, i18n } = useTranslation();
	const changeLanguage = useChangeLanguage();
	const current = resolveLanguage(i18n.language);

	return (
		<SettingsCard
			title={t("settings.appearance.language", "Language")}
			description={t(
				"settings.appearance.languageDesc",
				"Used for the app and for the emails we send you.",
			)}
		>
			<Select
				items={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
				value={current}
				onValueChange={(value) => {
					if (value) changeLanguage(value as LanguageCode);
				}}
			>
				<SelectTrigger
					className="w-56"
					aria-label={t("settings.appearance.language", "Language")}
				>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{LANGUAGES.map((lang) => (
						<SelectItem key={lang.code} value={lang.code}>
							<span aria-hidden="true">{lang.flag}</span> {lang.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</SettingsCard>
	);
}
