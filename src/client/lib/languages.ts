export const LANGUAGES = [
	{ code: "en", label: "English", flag: "🇺🇸" },
	{ code: "pt-BR", label: "Português (BR)", flag: "🇧🇷" },
	{ code: "es", label: "Español", flag: "🇪🇸" },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]["code"];

/** Map a detected language ("pt", "es-MX", "en-US") to a supported code. */
export function resolveLanguage(language: string | undefined): LanguageCode {
	if (!language) return "en";
	const exact = LANGUAGES.find((l) => l.code === language);
	if (exact) return exact.code;
	const base = language.split("-")[0];
	return LANGUAGES.find((l) => l.code.split("-")[0] === base)?.code ?? "en";
}
