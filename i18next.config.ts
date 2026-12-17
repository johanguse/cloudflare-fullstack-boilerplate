import { defineConfig } from "i18next-cli";

/**
 * `bun i18n:extract` adds keys found in `t("key", "English fallback")` calls
 * to every locale file (English gets the fallback text). Existing
 * translations are never removed or reordered.
 */
export default defineConfig({
	locales: ["en", "es", "pt-BR"],
	extract: {
		input: [
			"src/client/**/*.{ts,tsx}",
			"src/shared/**/*.ts",
			"!src/client/components/ui/**/*",
			"!src/client/routeTree.gen.ts",
		],
		output: "src/client/locales/{{language}}/{{namespace}}.json",
		ignore: ["src/client/components/ui/**", "**/*.spec.ts", "**/*.test.ts"],
		functions: ["t", "*.t", "i18next.t", "i18n.t"],
		useTranslationNames: ["useTranslation"],
		defaultNS: "translation",
		nsSeparator: false,
		keySeparator: ".",
		pluralSeparator: "_",
		primaryLanguage: "en",
		secondaryLanguages: ["es", "pt-BR"],
		sort: false,
		indentation: "\t",
		removeUnusedKeys: false,
	},
	types: {
		input: ["src/client/locales/en/*.json"],
		output: "src/client/i18n.types.ts",
	},
});
