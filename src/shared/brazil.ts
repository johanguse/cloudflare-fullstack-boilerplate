/**
 * Brazilian tax ID (CPF/CNPJ) and postal code (CEP) helpers, used by the
 * NFS-e invoice flow on both client and server.
 */

export const onlyDigits = (value: string) => value.replace(/\D/g, "");

function checkDigit(digits: string, weights: number[]): number {
	const sum = weights.reduce((acc, w, i) => acc + Number(digits[i]) * w, 0);
	const rest = sum % 11;
	return rest < 2 ? 0 : 11 - rest;
}

/** CPF: 11 digits with two mod-11 check digits; repeated digits are invalid. */
export function isValidCPF(value: string): boolean {
	const d = onlyDigits(value);
	if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
	const first = checkDigit(d, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
	const second = checkDigit(d, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
	return first === Number(d[9]) && second === Number(d[10]);
}

/** CNPJ: 14 digits with two mod-11 check digits; repeated digits are invalid. */
export function isValidCNPJ(value: string): boolean {
	const d = onlyDigits(value);
	if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
	const first = checkDigit(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
	const second = checkDigit(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
	return first === Number(d[12]) && second === Number(d[13]);
}

export type BrazilianTaxIdKind = "cpf" | "cnpj";

/** Which tax id the value is, or null if it's neither a valid CPF nor CNPJ. */
export function detectTaxId(value: string): BrazilianTaxIdKind | null {
	if (isValidCPF(value)) return "cpf";
	if (isValidCNPJ(value)) return "cnpj";
	return null;
}

/** Format progressively as the user types: 000.000.000-00 / 00.000.000/0000-00. */
export function formatTaxId(value: string): string {
	const d = onlyDigits(value).slice(0, 14);
	if (d.length <= 11) {
		return d
			.replace(/^(\d{3})(\d)/, "$1.$2")
			.replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
			.replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
	}
	return d
		.replace(/^(\d{2})(\d)/, "$1.$2")
		.replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
		.replace(/\.(\d{3})(\d)/, ".$1/$2")
		.replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

export function formatCEP(value: string): string {
	const d = onlyDigits(value).slice(0, 8);
	return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export interface BrazilianAddress {
	street: string;
	neighborhood: string;
	city: string;
	state: string;
	/** IBGE municipality code, needed by NFS-e providers. */
	cityCode: number | null;
}

/** Look up a CEP with the public ViaCEP API; null when unknown or offline. */
export async function lookupCEP(
	cep: string,
	signal?: AbortSignal,
): Promise<BrazilianAddress | null> {
	const d = onlyDigits(cep);
	if (d.length !== 8) return null;
	try {
		const response = await fetch(`https://viacep.com.br/ws/${d}/json/`, {
			signal,
		});
		if (!response.ok) return null;
		const data = (await response.json()) as {
			logradouro?: string;
			bairro?: string;
			localidade?: string;
			uf?: string;
			ibge?: string;
			erro?: boolean | string;
		};
		if (data.erro) return null;
		const cityCode = Number.parseInt(data.ibge ?? "", 10);
		return {
			street: data.logradouro ?? "",
			neighborhood: data.bairro ?? "",
			city: data.localidade ?? "",
			state: data.uf ?? "",
			cityCode: Number.isNaN(cityCode) ? null : cityCode,
		};
	} catch {
		return null;
	}
}
