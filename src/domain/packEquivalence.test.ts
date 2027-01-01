import { describe, expect, it } from "vitest";
import {
  computeDominantPackEquivalence,
  summarizeActiveBrandsFromLots,
  type PackLotInput,
} from "./packEquivalence";

describe("computeDominantPackEquivalence", () => {
  it("formata exatamente sem aproximação quando todos os pacotes ativos têm o mesmo tamanho (3x 5 kg)", () => {
    const lots: PackLotInput[] = [
      { quantidade_restante: 10, pack_size: 5, pack_unit: "Kg", pack_label: "pacote", marca: "Camil" },
      { quantidade_restante: 5, pack_size: 5, pack_unit: "Kg", pack_label: "pct", marca: "Namorado" },
    ];

    const result = computeDominantPackEquivalence(15, "Kg", lots);

    expect(result.dominantPackSize).toBe(5);
    expect(result.packCount).toBe(3);
    expect(result.isApproximate).toBe(false);
    expect(result.hasMixedPacks).toBe(false);
    expect(result.displayText).toBe("15 kg · 3 pct de 5 kg");
  });

  it("usa a moda de pack_size e exibe ≈ quando há tamanhos mistos (3x 5 kg + 1x 1 kg)", () => {
    const lots: PackLotInput[] = [
      { quantidade_restante: 10, pack_size: 5, pack_unit: "Kg", pack_label: "pacote", marca: "Camil" },
      { quantidade_restante: 5, pack_size: 5, pack_unit: "Kg", pack_label: "pacote", marca: "Namorado" },
      { quantidade_restante: 1, pack_size: 1, pack_unit: "Kg", pack_label: "pacote", marca: "Tio João" },
    ];

    const result = computeDominantPackEquivalence(16, "Kg", lots);

    expect(result.dominantPackSize).toBe(5);
    expect(result.packCount).toBe(3.2);
    expect(result.isApproximate).toBe(true);
    expect(result.hasMixedPacks).toBe(true);
    expect(result.displayText).toBe("16 kg · ≈ 3,2 pct de 5 kg");
  });

  it("exibe apenas quantidade e unidade quando não há pack_size definido (ex: ovos)", () => {
    const lots: PackLotInput[] = [
      { quantidade_restante: 12, pack_size: null, pack_unit: null, pack_label: null },
    ];

    const result = computeDominantPackEquivalence(12, "Un", lots);

    expect(result.dominantPackSize).toBeNull();
    expect(result.packCount).toBeNull();
    expect(result.isApproximate).toBe(false);
    expect(result.displayText).toBe("12 un");
  });

  it("exibe ≈ quando há consumo fracionário em pacote único", () => {
    const lots: PackLotInput[] = [
      { quantidade_inicial: 15, quantidade_restante: 13, pack_size: 5, pack_unit: "Kg", pack_label: "pct" },
    ];

    const result = computeDominantPackEquivalence(13, "Kg", lots);

    expect(result.dominantPackSize).toBe(5);
    expect(result.packCount).toBe(2.6);
    expect(result.isApproximate).toBe(true);
    expect(result.displayText).toBe("13 kg · ≈ 2,6 pct de 5 kg");
  });

  it("faz fallback para histórico de compras quando o estoque está zerado", () => {
    const lots: PackLotInput[] = [
      {
        quantidade_inicial: 10,
        quantidade_restante: 0,
        pack_size: 5,
        pack_unit: "Kg",
        pack_label: "pct",
        data_compra: "2026-12-20",
      },
      {
        quantidade_inicial: 1,
        quantidade_restante: 0,
        pack_size: 1,
        pack_unit: "Kg",
        pack_label: "pct",
        data_compra: "2026-12-10",
      },
    ];

    const result = computeDominantPackEquivalence(0, "Kg", lots);

    expect(result.usedHistoricalFallback).toBe(true);
    expect(result.dominantPackSize).toBe(5);
    expect(result.packCount).toBe(0);
    expect(result.displayText).toBe("0 kg");
  });

  it("resume chips de marcas apenas com lotes de saldo positivo", () => {
    const lots: PackLotInput[] = [
      { quantidade_restante: 10, marca: "Camil", unidade: "Kg" },
      { quantidade_restante: 5, marca: "Namorado", unidade: "Kg" },
      { quantidade_restante: 1, marca: "Tio João", unidade: "Kg" },
      { quantidade_restante: 0, marca: "Prato Fino", unidade: "Kg" },
    ];

    const summary = summarizeActiveBrandsFromLots(lots, "Kg");

    expect(summary).toEqual([
      { marca: "Camil", quantidade: 10, unidade: "Kg" },
      { marca: "Namorado", quantidade: 5, unidade: "Kg" },
      { marca: "Tio João", quantidade: 1, unidade: "Kg" },
    ]);
  });
});
