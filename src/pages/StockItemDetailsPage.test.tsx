import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as webData from "../lib/webData";
import { useAuthStore } from "../stores/authStore";
import { useStockStore } from "../stores/stockStore";
import { StockItemDetailsPage } from "./StockItemDetailsPage";

const mockNavigate = vi.fn();

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const baseStockItem: webData.StockItemRecord = {
  id: "item-1",
  group_id: "group-1",
  nome: "Arroz Integral 5kg",
  categoria: "Grãos",
  unidade: "Kg",
  quantidade: 3,
  quantidade_minima: 1,
  tamanho_porcao: 1,
  na_lista: false,
  auto_adicionar_lista: false,
  consumo_frequencia: "weekly",
  consumo_valor: 0,
  data_compra: "2026-12-20",
  data_validade: "2027-06-01",
  data_validade_alerta: "2027-06-01",
  validade_nao_aplica: false,
  ultimo_consumo_auto_em: null,
  criado_em: "2026-12-20T10:00:00Z",
  atualizado_em: "2026-12-20T10:00:00Z",
  pack_label: null,
  pack_size: null,
  product_id: null,
  archived_at: null,
};

const renderPage = (): void => {
  render(
    <MemoryRouter initialEntries={["/stock/item/item-1"]}>
      <Routes>
        <Route path="/stock/item/:itemId" element={<StockItemDetailsPage />} />
      </Routes>
    </MemoryRouter>,
  );
};

describe("StockItemDetailsPage - Arquivar, Restaurar e Excluir", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockNavigate.mockReset();
    useAuthStore.setState({ userId: "user-1" });
    useStockStore.getState().clearStock();
    useStockStore.setState({ items: [baseStockItem], archivedItems: [] });

    const setDialogsOpen = (isOpen: boolean): void => {
      document.querySelectorAll("dialog").forEach((element) => {
        if (isOpen) {
          element.setAttribute("open", "");
        } else {
          element.removeAttribute("open");
        }
      });
    };
    HTMLDialogElement.prototype.showModal = vi.fn(() => {
      setDialogsOpen(true);
    });
    HTMLDialogElement.prototype.close = vi.fn(() => {
      setDialogsOpen(false);
    });

    vi.spyOn(webData, "getStockConsumptionSummary").mockResolvedValue({
      averageDaily: 0.2,
      averageWeekly: 1.4,
      averageMonthly: 6,
      consumedLast30Days: 6,
      runoutDays: 15,
    });
    vi.spyOn(webData, "getStockLotsByStockItem").mockResolvedValue([]);
    vi.spyOn(webData, "getStockMovements").mockResolvedValue([]);
  });

  it("exibe hierarquia de acoes, arquiva via modal de confirmacao e permite restaurar", async () => {
    const archivedRecord = { ...baseStockItem, archived_at: "2026-12-30T15:00:00Z" };
    const restoredRecord = { ...baseStockItem, archived_at: null };

    vi.spyOn(webData, "getStockItemById").mockResolvedValue(baseStockItem);
    const archiveSpy = vi.spyOn(webData, "archiveStockItem").mockResolvedValue(archivedRecord);
    const unarchiveSpy = vi
      .spyOn(webData, "unarchiveStockItem")
      .mockResolvedValue(restoredRecord);

    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId("item-details-archive-btn")).toBeInTheDocument();
    });

    expect(screen.getByTestId("item-details-consume-btn")).toBeEnabled();
    expect(screen.getByTestId("item-details-add-list-btn")).toBeEnabled();
    expect(screen.getByTestId("item-details-register-loss-btn")).toBeEnabled();
    expect(screen.getByTestId("item-details-delete-btn")).toBeEnabled();

    fireEvent.click(screen.getByTestId("item-details-archive-btn"));
    expect(screen.getByTestId("archive-confirm-modal")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("archive-confirm-submit-btn"));

    await waitFor(() => {
      expect(archiveSpy).toHaveBeenCalledWith("item-1");
      expect(screen.getByTestId("item-details-archived-badge")).toBeInTheDocument();
      expect(screen.getByTestId("item-details-restore-btn")).toBeInTheDocument();
    });

    expect(screen.getByTestId("item-details-consume-btn")).toBeDisabled();

    fireEvent.click(screen.getByTestId("item-details-restore-btn"));
    await waitFor(() => {
      expect(unarchiveSpy).toHaveBeenCalledWith("item-1");
      expect(screen.getByTestId("item-details-archive-btn")).toBeInTheDocument();
    });
  });

  it("permite excluir permanentemente pelo modal de confirmacao", async () => {
    vi.spyOn(webData, "getStockItemById").mockResolvedValue(baseStockItem);
    const deleteSpy = vi.spyOn(webData, "deleteStockItemById").mockResolvedValue();

    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId("item-details-delete-btn")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("item-details-delete-btn"));
    expect(screen.getByTestId("item-details-delete-modal")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("item-details-delete-confirm-btn"));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith("item-1");
      expect(mockNavigate).toHaveBeenCalledWith("/stock");
    });
  });
});
