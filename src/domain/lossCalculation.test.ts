import { describe, expect, it } from "vitest";
import type { StockLotRecord } from "../lib/webData";
import {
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
});
