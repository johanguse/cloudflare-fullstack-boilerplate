import { Button } from "@client/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@client/components/ui/dropdown-menu";
import { useChangeLanguage } from "@client/hooks/use-change-language";
import { LANGUAGES, resolveLanguage } from "@client/lib/languages";
import { Check, Languages } from "lucide-react";
import { useTranslation } from "react-i18next";

export function LanguageSwitcher() {
	const { t, i18n } = useTranslation();
	const changeLanguage = useChangeLanguage();
	const current = resolveLanguage(i18n.language);
	const currentLabel = LANGUAGES.find((l) => l.code === current)?.label;

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<Button
						variant="ghost"
						size="sm"
						className="gap-1.5 text-muted-foreground"
						aria-label={t("language.change", "Change language")}
					/>
				}
			>
				<Languages className="size-4" aria-hidden="true" />
				<span className="text-xs">{currentLabel}</span>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="center">
				{LANGUAGES.map((lang) => (
					<DropdownMenuItem
						key={lang.code}
						onClick={() => changeLanguage(lang.code)}
					>
						<span aria-hidden="true">{lang.flag}</span>
						<span lang={lang.code}>{lang.label}</span>
						{current === lang.code && <Check className="ml-auto size-3.5" />}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
