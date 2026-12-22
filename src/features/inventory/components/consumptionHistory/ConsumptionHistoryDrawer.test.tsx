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

  it("exibe badge de perda com incidente e exclui perdas/descartes do total e médias", async () => {
    const now = new Date();
    const recentIso = (daysAgo: number) => {
      const d = new Date(now);
      d.setDate(d.getDate() - daysAgo);
      return d.toISOString();
    };

    vi.mocked(webData.getStockMovements).mockResolvedValue([
      {
        id: "mv-loss-1",
        item_id: "item-1",
        stock_item_id: "item-1",
        lot_id: null,
        incident_id: "inc-1",
        tipo: "perda",
        quantidade: 2,
        unidade: "pct",
        custo_unitario_ref: 13.45,
        observacao: null,
        origem: "loss_incident",
        source_list_id: null,
        source_list_item_id: null,
        criado_por: null,
        criado_em: recentIso(1),
        stock_incidents: { titulo: "Infestação de traças" },
      },
      {
        id: "mv-saida-1",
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
        criado_em: recentIso(5),
      },
      {
        id: "mv-auto-1",
        item_id: "item-1",
        stock_item_id: "item-1",
        lot_id: null,
        incident_id: null,
        tipo: "consumo_auto",
        quantidade: 1,
        unidade: "pct",
        custo_unitario_ref: null,
        observacao: null,
        origem: null,
        source_list_id: null,
        source_list_item_id: null,
        criado_por: null,
        criado_em: recentIso(10),
      },
    ]);

    render(
      <ConsumptionHistoryDrawer
        open
        onClose={vi.fn()}
        stockItemId="item-1"
        productName="Arroz Integral Camil 5kg"
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("consumption-total-consumed")).toHaveTextContent("4");
    });

    expect(screen.getByTestId("consumption-loss-excluded-banner")).toHaveTextContent(
      "Perdas e descartes não entram na média.",
    );
    expect(screen.getByTestId("consumption-loss-excluded-banner")).toHaveTextContent("4.0/mês");

    expect(screen.getByTestId("movement-loss-badge-mv-loss-1")).toHaveTextContent(
      "Perda · Não é consumo",
    );
    expect(screen.getByText("Incidente: Infestação de traças")).toBeInTheDocument();
    expect(screen.getByText(/Prejuízo est\.: R\$ 26,90 · Excluído da média/)).toBeInTheDocument();
  });
});
