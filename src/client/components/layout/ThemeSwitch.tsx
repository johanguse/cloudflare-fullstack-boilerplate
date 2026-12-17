import { type Theme, useTheme } from "@client/components/layout/ThemeProvider";
import { Button } from "@client/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@client/components/ui/dropdown-menu";
import { Check, type LucideIcon, Monitor, Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";

export const THEME_OPTIONS = [
	{ value: "light", label: "Light", Icon: Sun },
	{ value: "dark", label: "Dark", Icon: Moon },
	{ value: "system", label: "System", Icon: Monitor },
] as const satisfies ReadonlyArray<{
	value: Theme;
	label: string;
	Icon: LucideIcon;
}>;

export function ThemeSwitch() {
	const { t } = useTranslation();
	const { theme, resolvedTheme, setTheme } = useTheme();
	const TriggerIcon = resolvedTheme === "dark" ? Moon : Sun;

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<Button
						variant="ghost"
						size="icon-sm"
						className="text-muted-foreground"
						aria-label={t("userMenu.appearance", "Appearance")}
					/>
				}
			>
				<TriggerIcon className="size-4" aria-hidden="true" />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="center">
				{THEME_OPTIONS.map(({ value, label, Icon }) => (
					<DropdownMenuItem key={value} onClick={() => setTheme(value)}>
						<Icon className="size-4" />
						{t(`userMenu.theme.${value}`, label)}
						{theme === value && <Check className="ml-auto size-3.5" />}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
