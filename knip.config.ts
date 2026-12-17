import type { KnipConfig } from "knip";

const config: KnipConfig = {
	entry: [
		"src/server/index.ts",
		"src/client/main.tsx",
		"src/client/routes/**/*.tsx",
		"trigger/**/*.ts",
		"test/**/*.spec.ts",
		"scripts/**/*.ts",
	],
	project: ["src/**/*.{ts,tsx}", "test/**/*.ts"],
	// Vendored shadcn primitives export more than the app uses by design.
	ignore: ["src/client/components/ui/**", "src/client/routeTree.gen.ts"],
	// Used from CSS (@import), which knip does not parse.
	ignoreDependencies: ["tw-animate-css", "tailwindcss"],
};

export default config;
