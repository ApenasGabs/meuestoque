import { describe, expect, it } from "vitest";
import {
  extractStockProductIdentity,
  isSameStockBaseProduct,
} from "./stockProductIdentity";

describe("stockProductIdentity", () => {
  it("consolida diferentes marcas e embalagens no mesmo produto base preservando Tipo 1", () => {
    const camil = extractStockProductIdentity("Arroz Tipo 1 Camil 5kg");
    const namorado = extractStockProductIdentity("Arroz Tipo 1 Namorado 5kg");
    const tioJoao = extractStockProductIdentity("Arroz Tipo 1 Tio João 1kg");

    expect(camil.baseProduct).toBe("Arroz Tipo 1");
    expect(camil.brand).toBe("Camil");
    expect(camil.size).toEqual({ value: 5, unit: "kg" });

    expect(namorado.baseProduct).toBe("Arroz Tipo 1");
    expect(namorado.brand).toBe("Namorado");
    expect(namorado.size).toEqual({ value: 5, unit: "kg" });

    expect(tioJoao.baseProduct).toBe("Arroz Tipo 1");
    expect(tioJoao.brand).toBe("Tio João");
    expect(tioJoao.size).toEqual({ value: 1, unit: "kg" });

    expect(isSameStockBaseProduct("Arroz Tipo 1 Camil 5kg", "Arroz Tipo 1 Namorado 5kg")).toBe(true);
    expect(isSameStockBaseProduct("Arroz Tipo 1 Camil 5kg", "Arroz Tipo 1 Tio João 1kg")).toBe(true);
  });

  it("limpa prefixo de NFC-e (*K*) mantendo produto base e extraindo marca Rosalito", () => {
    const rosalito = extractStockProductIdentity("*K* FEIJAO PRETO TIPO 1 ROSALITO 1Kg");

    expect(rosalito.brand).toBe("Rosalito");
    expect(rosalito.size).toEqual({ value: 1, unit: "kg" });
    expect(rosalito.baseProduct).not.toContain("*K*");
    expect(rosalito.normalizedBaseKey).toBe("feijao preto tipo 1");
  });

  it("preserva variantes reais e não mistura Arroz Tipo 1 com Arroz Integral, Feijão Preto com Carioca ou Leite Integral com Desnatado", () => {
    expect(isSameStockBaseProduct("Arroz Tipo 1 Camil 5kg", "Arroz Integral Camil 1kg")).toBe(false);
    expect(isSameStockBaseProduct("Feijão Preto Camil 1kg", "Feijão Carioca Camil 1kg")).toBe(false);
    expect(isSameStockBaseProduct("Leite Integral Piracanjuba 1L", "Leite Desnatado Piracanjuba 1L")).toBe(false);
  });

  it("remove marca explícita mesmo quando ainda não está no dicionário estático", () => {
    const custom = extractStockProductIdentity("Arroz Tipo 1 MarcaLocal 5kg", "MarcaLocal");

    expect(custom.baseProduct).toBe("Arroz Tipo 1");
    expect(custom.brand).toBe("MarcaLocal");
  });

  it("preserva o casing original em baseProduct quando o nome não está em ALL CAPS", () => {
    const e2eItem = extractStockProductIdentity("e2e-item-estoque-123");
    expect(e2eItem.baseProduct).toBe("e2e-item-estoque-123");
    expect(e2eItem.normalizedBaseKey).toBe("e2e-item-estoque-123");

    const mixedCase = extractStockProductIdentity("iPhone 15 Pro");
    expect(mixedCase.baseProduct).toBe("iPhone 15 Pro");

    const titleCase = extractStockProductIdentity("Arroz Tipo 1");
    expect(titleCase.baseProduct).toBe("Arroz Tipo 1");

    const allCaps = extractStockProductIdentity("*K* FEIJAO PRETO TIPO 1 ROSALITO 1Kg");
    expect(allCaps.baseProduct).toBe("Feijao Preto Tipo 1");
  });
});
