import { describe, expect, it } from "vitest";
import type { StockLotRecord } from "../lib/webData";
import {
  estimateFifoLossCost,
  formatCurrencyBRL,
  getIncidentCategoryLabel,
} from "./stockLoss";

const makeLot = (overrides: Partial<StockLotRecord> = {}): StockLotRecord => ({
  id: "lot-1",
  stock_item_id: "item-1",
  source_list_item_id: null,
  quantidade_inicial: 3,
  quantidade_restante: 3,
  unidade: "pct",
  custo_total: 30,
  custo_unitario: 10,
  fator_consumo: 1,
  data_compra: "2026-12-01",
  data_validade: "2026-12-30",
  created_by: null,
  created_at: "2026-12-01T10:00:00Z",
  ...overrides,
});

describe("stockLoss domain helpers", () => {
  it("computes FIFO loss cost respecting expiration and purchase order", () => {
    const lots: StockLotRecord[] = [
      makeLot({
        id: "lot-newer",
        quantidade_restante: 2,
        custo_unitario: 15,
        data_compra: "2026-12-10",
        data_validade: "2027-01-15",
      }),
      makeLot({
        id: "lot-older",
        quantidade_restante: 2,
        custo_unitario: 8.5,
        data_compra: "2026-12-01",
        data_validade: "2026-12-25",
      }),
    ];

    const partial = estimateFifoLossCost(lots, 3);
    expect(partial.hasCostData).toBe(true);
    // 2 * 8.50 + 1 * 15.00 = 32.00
    expect(partial.estimatedCost).toBe(32);
  });

  it("returns hasCostData=false when lots have no unit cost or lots are empty", () => {
    expect(estimateFifoLossCost([], 2)).toEqual({
      estimatedCost: 0,
      hasCostData: false,
    });

    const noCostLot = makeLot({ custo_unitario: null, custo_total: null });
    expect(estimateFifoLossCost([noCostLot], 1)).toEqual({
      estimatedCost: 0,
      hasCostData: false,
    });
  });

  it("maps incident categories to Portuguese labels and formats BRL", () => {
    expect(getIncidentCategoryLabel("praga")).toBe("Praga / Infestação");
    expect(getIncidentCategoryLabel("energia")).toBe("Queda energia");
    expect(formatCurrencyBRL(42.8)).toMatch(/R\$\s*42,80/);
  });
});
