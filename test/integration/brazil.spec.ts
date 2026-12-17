import {
	detectTaxId,
	formatCEP,
	formatTaxId,
	isValidCNPJ,
	isValidCPF,
	lookupCEP,
} from "@shared/brazil";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

describe("Brazilian tax ids", () => {
	it("validates CPF check digits", () => {
		expect(isValidCPF("529.982.247-25")).toBe(true);
		expect(isValidCPF("52998224725")).toBe(true);
		expect(isValidCPF("529.982.247-26")).toBe(false);
		expect(isValidCPF("111.111.111-11")).toBe(false);
		expect(isValidCPF("123")).toBe(false);
	});

	it("validates CNPJ check digits", () => {
		expect(isValidCNPJ("11.222.333/0001-81")).toBe(true);
		expect(isValidCNPJ("11.222.333/0001-82")).toBe(false);
		expect(isValidCNPJ("00.000.000/0000-00")).toBe(false);
	});

	it("detects and formats", () => {
		expect(detectTaxId("52998224725")).toBe("cpf");
		expect(detectTaxId("11222333000181")).toBe("cnpj");
		expect(detectTaxId("123")).toBeNull();
		expect(formatTaxId("52998224725")).toBe("529.982.247-25");
		expect(formatTaxId("11222333000181")).toBe("11.222.333/0001-81");
		expect(formatTaxId("5299")).toBe("529.9");
		expect(formatCEP("01310100")).toBe("01310-100");
	});
});

describe("lookupCEP", () => {
	it("maps ViaCEP responses including the IBGE code", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () =>
				Response.json({
					logradouro: "Avenida Paulista",
					bairro: "Bela Vista",
					localidade: "São Paulo",
					uf: "SP",
					ibge: "3550308",
				}),
			),
		);
		expect(await lookupCEP("01310-100")).toEqual({
			street: "Avenida Paulista",
			neighborhood: "Bela Vista",
			city: "São Paulo",
			state: "SP",
			cityCode: 3550308,
		});
	});

	it("returns null for unknown or malformed CEPs", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => Response.json({ erro: "true" })),
		);
		expect(await lookupCEP("99999999")).toBeNull();
		expect(await lookupCEP("123")).toBeNull();
	});
});
