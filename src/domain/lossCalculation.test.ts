import { describe, expect, it } from "vitest";
import type {
  ShoppingListRecord,
  StockIncidentRecord,
  StockLotRecord,
} from "../lib/webData";
import {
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
    const refDate = new Date(2026, 11, 22); // Dec 2026
    const purchases: ShoppingListRecord[] = [
      {
        id: "list-1",
        group_id: "g1",
        ativa: false,
        total: 1000,
        finalizada_em: "2026-12-10T12:00:00Z",
        closed_purchase_date: "2026-12-10",
      },
      {
        id: "list-2",
        group_id: "g1",
        ativa: false,
        total: 500,
        finalizada_em: "2026-11-10T12:00:00Z",
        closed_purchase_date: "2026-11-10",
      },
    ];

    const incidents: StockIncidentRecord[] = [
      {
        id: "inc-1",
        group_id: "g1",
        titulo: "Vencido",
        categoria: "vencimento",
        ocorrido_em: "2026-12-12T10:00:00Z",
        observacoes: null,
        custo_total_estimado: 40,
        criado_por: null,
        criado_em: "2026-12-12T10:00:00Z",
      },
      {
        id: "inc-2",
        group_id: "g1",
        titulo: "Armazenamento",
        categoria: "armazenamento",
        ocorrido_em: "2026-12-15T10:00:00Z",
        observacoes: null,
        custo_total_estimado: 10,
        criado_por: null,
        criado_em: "2026-12-15T10:00:00Z",
      },
      {
        id: "inc-3",
        group_id: "g1",
        titulo: "Traça",
        categoria: "praga",
        ocorrido_em: "2026-12-20T10:00:00Z",
        observacoes: null,
        custo_total_estimado: 50,
        criado_por: null,
        criado_em: "2026-12-20T10:00:00Z",
      },
    ];

    const summary = computeMonthlyLossSummary(purchases, incidents, refDate);
    expect(summary.purchasedTotal).toBe(1000);
    expect(summary.avoidableLossTotal).toBe(50);
    expect(summary.incidentLossTotal).toBe(50);
    expect(summary.totalLoss).toBe(100);
    expect(summary.lossPercentage).toBe(10);
  });
});
