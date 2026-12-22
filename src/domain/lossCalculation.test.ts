import { describe, expect, it } from "vitest";
import type { StockLotRecord } from "../lib/webData";
import {
  computeConsumptionStats,
  computeMonthlyLossSummary,
  estimateFifoLossCost,
  formatBrl,
  getIncidentCategoryLabel,
  getLocalDateInputValue,
} from "./lossCalculation";

const makeLot = (overrides: Partial<StockLotRecord>): StockLotRecord => ({
  id: "lot-1",
  stock_item_id: "item-1",
  source_list_item_id: null,
  quantidade_inicial: 2,
  quantidade_restante: 2,
  unidade: "pct",
  custo_total: 20,
  custo_unitario: 10,
  fator_consumo: 1,
  data_compra: "2026-12-01",
  data_validade: "2027-01-01",
  created_by: null,
  created_at: "2026-12-01T10:00:00Z",
  ...overrides,
});

describe("lossCalculation", () => {
  it("calcula prejuízo FIFO em múltiplos lotes respeitando a ordem", () => {
    const lots = [
      makeLot({ id: "lot-1", quantidade_restante: 1, custo_unitario: 12 }),
      makeLot({ id: "lot-2", quantidade_restante: 3, custo_unitario: 15.5 }),
    ];

    const partial = estimateFifoLossCost(lots, 2);
    expect(partial).toEqual({ estimatedCost: 27.5, hasCostData: true });

    const full = estimateFifoLossCost(lots, 4);
    expect(full).toEqual({ estimatedCost: 58.5, hasCostData: true });
  });

  it("usa custo_total / quantidade_inicial quando custo_unitario for nulo", () => {
    const lots = [
      makeLot({
        custo_unitario: null,
        custo_total: 30,
        quantidade_inicial: 3,
        quantidade_restante: 2,
      }),
    ];

    expect(estimateFifoLossCost(lots, 2)).toEqual({
      estimatedCost: 20,
      hasCostData: true,
    });
  });

  it("indica hasCostData=false quando não há lotes ou custo cadastrado", () => {
    expect(estimateFifoLossCost([], 2)).toEqual({
      estimatedCost: 0,
      hasCostData: false,
    });
    expect(
      estimateFifoLossCost(
        [makeLot({ custo_unitario: null, custo_total: null })],
        1,
      ),
    ).toEqual({
      estimatedCost: 0,
      hasCostData: false,
    });
  });

  it("formata BRL, data local e rótulos de categoria", () => {
    expect(formatBrl(42.8)).toContain("42,80");
    expect(getLocalDateInputValue(new Date(2026, 11, 22))).toBe("2026-12-22");
    expect(getIncidentCategoryLabel("praga")).toBe("Praga / Infestação");
    expect(getIncidentCategoryLabel("acidente")).toBe("Acidente");
  });

  it("calcula resumo mensal separando perdas evitáveis de incidentes", () => {
    const refDate = new Date("2026-12-22T12:00:00Z");
    const summary = computeMonthlyLossSummary(
      [
        { total: 1000, closed_purchase_date: "2026-12-05", finalizada_em: "2026-12-05T10:00:00Z" },
        { total: 240, closed_purchase_date: "2026-12-15", finalizada_em: "2026-12-15T10:00:00Z" },
        { total: 500, closed_purchase_date: "2026-11-20", finalizada_em: "2026-11-20T10:00:00Z" },
      ],
      [
        { categoria: "vencimento", custo_total_estimado: 30, ocorrido_em: "2026-12-10T10:00:00Z" },
        { categoria: "armazenamento", custo_total_estimado: 16.5, ocorrido_em: "2026-12-12T10:00:00Z" },
        { categoria: "praga", custo_total_estimado: 42.8, ocorrido_em: "2026-12-20T10:00:00Z" },
        { categoria: "energia", custo_total_estimado: 29.2, ocorrido_em: "2026-12-14T10:00:00Z" },
        { categoria: "praga", custo_total_estimado: 99, ocorrido_em: "2026-11-01T10:00:00Z" },
      ],
      refDate,
    );

    expect(summary.monthLabel).toBe("Dez/2026");
    expect(summary.purchasedTotal).toBe(1240);
    expect(summary.avoidableLossTotal).toBe(46.5);
    expect(summary.incidentLossTotal).toBe(72);
    expect(summary.totalLoss).toBe(118.5);
    expect(summary.lossPercentage).toBe(9.6);
  });

  it("exclui movimentos de perda e descarte do cálculo de consumo e médias", () => {
    const refDate = new Date("2026-12-22T12:00:00Z");
    const stats = computeConsumptionStats(
      [
        { tipo: "saida", quantidade: 3, criado_em: "2026-12-12T10:00:00Z" },
        { tipo: "consumo_auto", quantidade: 1, criado_em: "2026-12-15T10:00:00Z" },
        { tipo: "perda", quantidade: 5, criado_em: "2026-12-20T10:00:00Z" },
        { tipo: "descarte", quantidade: 2, criado_em: "2026-12-21T10:00:00Z" },
        { tipo: "entrada", quantidade: 6, criado_em: "2026-12-03T10:00:00Z" },
      ],
      refDate,
    );

    expect(stats.totalConsumed).toBe(4);
    expect(stats.totalAdded).toBe(6);
    expect(stats.autoConsumedCount).toBe(1);
    expect(stats.hasLossMovements).toBe(true);
    expect(stats.avgMonthly).toBe(4);
  });
});
