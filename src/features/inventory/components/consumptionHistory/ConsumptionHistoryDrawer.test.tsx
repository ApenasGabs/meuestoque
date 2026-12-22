import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as webData from "../../../../lib/webData";
import { ConsumptionHistoryDrawer } from "./ConsumptionHistoryDrawer";

vi.mock("../../../../lib/webData", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../lib/webData")>();
  return {
    ...actual,
    getStockMovements: vi.fn(),
  };
});

describe("ConsumptionHistoryDrawer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exclui perda e descarte do consumo total e médias e exibe badge com incidente", async () => {
    const now = new Date().toISOString();
    vi.mocked(webData.getStockMovements).mockResolvedValue([
      {
        id: "mov-loss",
        item_id: "item-1",
        stock_item_id: "item-1",
        lot_id: null,
        incident_id: "inc-1",
        tipo: "perda",
        quantidade: 5,
        unidade: "pct",
        custo_unitario_ref: 13.45,
        observacao: null,
        origem: "loss_incident",
        source_list_id: null,
        source_list_item_id: null,
        criado_por: null,
        criado_em: now,
        stock_incidents: {
          titulo: "Infestação de traças",
          categoria: "praga",
        },
      },
      {
        id: "mov-discard",
        item_id: "item-1",
        stock_item_id: "item-1",
        lot_id: null,
        incident_id: null,
        tipo: "descarte",
        quantidade: 3,
        unidade: "pct",
        custo_unitario_ref: null,
        observacao: "Produto vencido",
        origem: "loss_incident",
        source_list_id: null,
        source_list_item_id: null,
        criado_por: null,
        criado_em: now,
      },
      {
        id: "mov-consume",
        item_id: "item-1",
        stock_item_id: "item-1",
        lot_id: null,
        incident_id: null,
        tipo: "saida",
        quantidade: 3,
        unidade: "pct",
        custo_unitario_ref: null,
        observacao: null,
        origem: "quick_consume",
        source_list_id: null,
        source_list_item_id: null,
        criado_por: null,
        criado_em: now,
      },
    ]);

    render(
      <ConsumptionHistoryDrawer
        open
        onClose={vi.fn()}
        stockItemId="item-1"
        productName="Arroz Integral 5kg"
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("consumption-history-loss-badge-mov-loss")).toBeInTheDocument();
    });

    // Consumido (30d) must be 3 (ignoring 5 perda + 3 descarte)
    expect(screen.getByTestId("consumption-history-avg-monthly")).toHaveTextContent("3.0/mês");
    expect(screen.getByTestId("consumption-history-avg-daily")).toHaveTextContent("0.1/dia");
    expect(screen.getByTestId("consumption-history-loss-excluded-note")).toHaveTextContent(
      "Perdas e descartes não entram na média.",
    );

    expect(screen.getByTestId("consumption-history-loss-badge-mov-loss")).toHaveTextContent(
      "Perda · Não é consumo",
    );
    expect(screen.getByText("Incidente: Infestação de traças")).toBeInTheDocument();
    expect(screen.getByTestId("consumption-history-loss-badge-mov-discard")).toHaveTextContent(
      "Descarte · Não é consumo",
    );
  });
});
