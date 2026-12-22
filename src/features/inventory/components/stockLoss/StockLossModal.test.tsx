import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { StockLossModal } from "./StockLossModal";
import * as webData from "../../../../lib/webData";
import { useStockStore } from "../../../../stores/stockStore";

vi.mock("../../../../lib/webData", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../lib/webData")>();
  return {
    ...actual,
    getStockLotsByStockItem: vi.fn(),
    getStockIncidents: vi.fn(),
  };
});

describe("StockLossModal", () => {
  const registerLossMock = vi.fn();

  beforeEach(() => {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal() {
        this.open = true;
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close() {
        this.open = false;
      };
    }
    vi.clearAllMocks();
    useStockStore.setState({
      registerLoss: registerLossMock,
    } as never);

    vi.mocked(webData.getStockLotsByStockItem).mockImplementation(async (itemId) => {
      if (itemId === "item-1") {
        return [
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
            data_validade: "2026-12-30",
            created_by: null,
            created_at: "2026-12-01T10:00:00Z",
          },
        ];
      }
      return [];
    });

    vi.mocked(webData.getStockIncidents).mockResolvedValue([
      {
        id: "inc-1",
        group_id: "group-1",
        titulo: "Infestação de traças na despensa",
        categoria: "praga",
        ocorrido_em: "2026-12-20T12:00:00Z",
        observacoes: null,
        custo_total_estimado: 26.9,
        criado_por: null,
        criado_em: "2026-12-20T12:00:00Z",
      },
    ]);

    registerLossMock.mockResolvedValue({
      incident_id: "inc-new",
      total_cost: 13.45,
      processed_items: 2,
      shopping_list_added: 1,
    });
  });

  it("renders total loss by default, updates live FIFO cost on stepper, and submits", async () => {
    const onSuccess = vi.fn();
    const onClose = vi.fn();

    render(
      <StockLossModal
        open={true}
        onClose={onClose}
        groupId="group-1"
        items={[
          { id: "item-1", name: "Arroz Integral Camil 5kg", quantity: 2, unit: "pct" },
          { id: "item-2", name: "Aveia em Flocos 500g", quantity: 1, unit: "un" },
        ]}
        onSuccess={onSuccess}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("loss-total-cost").textContent).toMatch(/26,90/);
    });

    expect(screen.getByText(/1 item sem custo/i)).toBeInTheDocument();

    // Decrement item-1 from 2 to 1 (partial loss)
    fireEvent.click(screen.getByTestId("loss-item-qty-dec-item-1"));
    expect(screen.getByTestId("loss-item-qty-value-item-1")).toHaveTextContent("1");
    expect(screen.getByTestId("loss-total-cost").textContent).toMatch(/13,45/);

    // Toggle item-2 off shopping list
    fireEvent.click(screen.getByTestId("loss-item-list-toggle-item-2"));

    // Fill title and submit
    fireEvent.change(screen.getByTestId("loss-incident-title-input"), {
      target: { value: "Traças na despensa" },
    });
    fireEvent.click(screen.getByTestId("loss-modal-confirm-btn"));

    await waitFor(() => {
      expect(registerLossMock).toHaveBeenCalledWith(
        expect.objectContaining({
          groupId: "group-1",
          createIncident: true,
          titulo: "Traças na despensa",
          categoria: "praga",
          items: [
            expect.objectContaining({
              stockItemId: "item-1",
              quantidade: 1,
              addToShoppingList: true,
            }),
            expect.objectContaining({
              stockItemId: "item-2",
              quantidade: 1,
              addToShoppingList: false,
            }),
          ],
        }),
      );
    });

    expect(onSuccess).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("allows linking to a recent existing incident", async () => {
    render(
      <StockLossModal
        open={true}
        onClose={vi.fn()}
        groupId="group-1"
        items={[{ id: "item-1", name: "Arroz Integral", quantity: 2, unit: "pct" }]}
      />,
    );

    fireEvent.click(screen.getByTestId("loss-mode-existing-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("loss-existing-incident-card-inc-1")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("loss-modal-confirm-btn"));

    await waitFor(() => {
      expect(registerLossMock).toHaveBeenCalledWith(
        expect.objectContaining({
          incidentId: "inc-1",
          createIncident: false,
        }),
      );
    });
  });
});
