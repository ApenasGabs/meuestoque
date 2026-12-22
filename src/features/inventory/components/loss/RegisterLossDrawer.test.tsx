import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as webData from "../../../../lib/webData";
import { useStockStore } from "../../../../stores/stockStore";
import { RegisterLossDrawer } from "./RegisterLossDrawer";

vi.mock("../../../../lib/webData", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../lib/webData")>();
  return {
    ...actual,
    getActiveStockLotsByStockItems: vi.fn(),
    getStockIncidents: vi.fn(),
  };
});

describe("RegisterLossDrawer", () => {
  const registerLossMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    useStockStore.setState({
      registerLoss: registerLossMock,
    } as unknown as Partial<ReturnType<typeof useStockStore.getState>>);

    vi.mocked(webData.getActiveStockLotsByStockItems).mockResolvedValue([
      {
        id: "lot-1",
        stock_item_id: "item-1",
        source_list_item_id: null,
        quantidade_inicial: 2,
        quantidade_restante: 2,
        unidade: "pct",
        custo_total: 26.9,
        custo_unitario: 13.45,
        fator_consumo: 1,
        data_compra: "2026-12-01",
        data_validade: "2027-01-01",
        created_by: null,
        created_at: "2026-12-01T10:00:00Z",
      },
      {
        id: "lot-2",
        stock_item_id: "item-2",
        source_list_item_id: null,
        quantidade_inicial: 3,
        quantidade_restante: 3,
        unidade: "pct",
        custo_total: 23.85,
        custo_unitario: 7.95,
        fator_consumo: 1,
        data_compra: "2026-12-02",
        data_validade: "2027-02-01",
        created_by: null,
        created_at: "2026-12-02T10:00:00Z",
      },
    ]);

    vi.mocked(webData.getStockIncidents).mockResolvedValue([
      {
        id: "inc-recent-1",
        group_id: "group-1",
        titulo: "Queda de energia",
        categoria: "energia",
        ocorrido_em: "2026-12-21T12:00:00Z",
        observacoes: null,
        custo_total_estimado: 35,
        criado_por: null,
        criado_em: "2026-12-21T12:00:00Z",
      },
    ]);

    registerLossMock.mockResolvedValue({
      incident_id: "inc-new-1",
      total_cost: 42.8,
      processed_items: 2,
      shopping_list_added: 1,
    });
  });

  it("inicia com perda total, recalcula prejuízo ao ajustar stepper e envia payload correto", async () => {
    const onSuccess = vi.fn();
    const onClose = vi.fn();

    render(
      <RegisterLossDrawer
        open
        onClose={onClose}
        groupId="group-1"
        createdBy="user-1"
        onSuccess={onSuccess}
        items={[
          { id: "item-1", name: "Arroz Integral", quantity: 2, unit: "pct" },
          { id: "item-2", name: "Farinha de Trigo", quantity: 3, unit: "pct" },
        ]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("loss-estimated-total")).toHaveTextContent("50,75");
    });

    // Reduce item-2 from 3 to 2 (3*7.95=23.85 -> 2*7.95=15.90, total = 26.90 + 15.90 = 42.80)
    fireEvent.click(screen.getByTestId("loss-item-dec-item-2"));
    expect(screen.getByTestId("loss-item-qty-item-2")).toHaveTextContent("2");
    expect(screen.getByTestId("loss-estimated-total")).toHaveTextContent("42,80");

    // Toggle item-2 off from shopping list
    fireEvent.click(screen.getByTestId("loss-item-list-toggle-item-2"));
    expect(screen.getByText(/Adicionar itens perdidos à Lista de Compras \(1\)/i)).toBeInTheDocument();

    // Select Vencido chip and confirm
    fireEvent.click(screen.getByTestId("loss-category-chip-vencimento"));
    fireEvent.click(screen.getByTestId("loss-confirm-btn"));

    await waitFor(() => {
      expect(registerLossMock).toHaveBeenCalledWith(
        expect.objectContaining({
          groupId: "group-1",
          createIncident: true,
          categoria: "vencimento",
          items: [
            expect.objectContaining({
              stockItemId: "item-1",
              quantidade: 2,
              tipo: "descarte",
              addToShoppingList: true,
            }),
            expect.objectContaining({
              stockItemId: "item-2",
              quantidade: 2,
              tipo: "descarte",
              addToShoppingList: false,
            }),
          ],
        }),
      );
    });

    expect(onSuccess).toHaveBeenCalledWith(
      expect.objectContaining({ total_cost: 42.8 }),
      1,
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("permite vincular a um incidente recente existente", async () => {
    render(
      <RegisterLossDrawer
        open
        onClose={vi.fn()}
        groupId="group-1"
        items={[{ id: "item-1", name: "Arroz Integral", quantity: 2, unit: "pct" }]}
      />,
    );

    fireEvent.click(screen.getByTestId("loss-mode-existing"));

    await waitFor(() => {
      expect(screen.getByTestId("loss-existing-incident-select")).toHaveValue("inc-recent-1");
    });

    fireEvent.click(screen.getByTestId("loss-confirm-btn"));

    await waitFor(() => {
      expect(registerLossMock).toHaveBeenCalledWith(
        expect.objectContaining({
          incidentId: "inc-recent-1",
          createIncident: false,
        }),
      );
    });
  });
});
