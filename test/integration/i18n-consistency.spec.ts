import en from "@client/locales/en/translation.json";
import es from "@client/locales/es/translation.json";
import ptBR from "@client/locales/pt-BR/translation.json";
import { describe, expect, it } from "vitest";

type Tree = { [key: string]: string | Tree };
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

function flatten(tree: Tree, prefix = ""): Map<string, string> {
	const out = new Map<string, string>();
	for (const [key, value] of Object.entries(tree)) {
		const path = prefix ? `${prefix}.${key}` : key;
		if (typeof value === "string") out.set(path, value);
		else for (const [k, v] of flatten(value, path)) out.set(k, v);
	}
	return out;
}

/** Keys without plural suffixes: languages have different plural forms. */
const baseKeys = (keys: Iterable<string>) =>
	new Set([...keys].map((k) => k.replace(PLURAL_SUFFIX, "")));

const source = flatten(en as Tree);
const locales = { es: flatten(es as Tree), "pt-BR": flatten(ptBR as Tree) };

describe("locale files", () => {
	for (const [name, strings] of Object.entries(locales)) {
		it(`${name} translates every English key`, () => {
			const have = baseKeys(strings.keys());
			const missing = [...baseKeys(source.keys())].filter((k) => !have.has(k));
			expect(missing).toEqual([]);
		});

		it(`${name} has no empty or untranslated-key values`, () => {
			const bad = [...strings].filter(([k, v]) => v === "" || v === k);
			expect(bad).toEqual([]);
		});

		it(`${name} keeps the same {{placeholders}} as English`, () => {
			const placeholders = (s: string) =>
				[...s.matchAll(/{{\s*(\w+)\s*}}/g)]
					.map((m) => m[1])
					.sort()
					.join(",");
			const mismatched = [...strings]
				.filter(([key]) => source.has(key))
				.filter(
					([key, value]) =>
						placeholders(value) !== placeholders(source.get(key) ?? ""),
				)
				.map(([key]) => key);
			expect(mismatched).toEqual([]);
		});
	}

	it("English has no empty values", () => {
		expect([...source].filter(([, v]) => v === "")).toEqual([]);
	});
});
