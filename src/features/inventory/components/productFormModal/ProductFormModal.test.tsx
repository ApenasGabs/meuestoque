import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as webData from "../../../../lib/webData";
import * as priceAlarmService from "../../../../services/priceAlarmService";
import { useGroupStore } from "../../../../stores/groupStore";
import { usePriceAlarmStore } from "../../../../stores/priceAlarmStore";
import { useStockStore } from "../../../../stores/stockStore";
import type { InventoryProduct } from "../../types";
import { ProductFormModal } from "./ProductFormModal";

const baseProduct: InventoryProduct = {
  id: "stock-1",
  name: "Arroz Camil 5kg",
  quantity: 2,
  minStock: 1,
  categoryId: "cat-1",
  unit: "pct",
};

describe("ProductFormModal - Alarme de Preço", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    usePriceAlarmStore.getState().resetStore();
    usePriceAlarmStore.getState().setIncludeTendaCheck(false);
    useGroupStore.setState({ groupId: "group-1", listId: "list-1", groupName: "Casa" });
    useStockStore.setState({ items: [] });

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

    vi.spyOn(webData, "getStockLotsByStockItem").mockResolvedValue([]);
    vi.spyOn(priceAlarmService, "upsertPriceAlarmInSupabase").mockResolvedValue(undefined);
    vi.spyOn(priceAlarmService, "deletePriceAlarmInSupabase").mockResolvedValue(undefined);
    vi.spyOn(priceAlarmService, "findBestPriceForAlarm").mockResolvedValue(null);
  });

  it("exibe erro de validacao e nao fecha o modal quando o limite de preco e invalido", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();

    render(
      <ProductFormModal
        open={true}
        product={baseProduct}
        categories={[{ id: "cat-1", name: "Grãos", order: 0 }]}
        onClose={onClose}
        onSave={onSave}
        onAddCategory={() => "cat-1"}
      />,
    );

    const alarmInput = screen.getByTestId("product-price-alarm-target");
    fireEvent.change(alarmInput, { target: { value: "0" } });
    fireEvent.click(screen.getByTestId("product-save-button"));

    expect(screen.getByTestId("product-price-alarm-error")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("salva o alarme e dispara checkAlarms imediatamente ao atualizar o limite", async () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    const checkAlarmsSpy = vi.spyOn(usePriceAlarmStore.getState(), "checkAlarms");

    render(
      <ProductFormModal
        open={true}
        product={baseProduct}
        categories={[{ id: "cat-1", name: "Grãos", order: 0 }]}
        onClose={onClose}
        onSave={onSave}
        onAddCategory={() => "cat-1"}
      />,
    );

    const alarmInput = screen.getByTestId("product-price-alarm-target");
    fireEvent.change(alarmInput, { target: { value: "23,50" } });
    fireEvent.click(screen.getByTestId("product-save-button"));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(usePriceAlarmStore.getState().alarms).toHaveLength(1);
      expect(usePriceAlarmStore.getState().alarms[0].targetPrice).toBe(23.5);
      expect(checkAlarmsSpy).toHaveBeenCalledWith(
        expect.objectContaining({ groupId: "group-1" }),
      );
    });
  });

  it("exibe acao secundaria discreta de Arquivar em item ativo e Restaurar em item arquivado", async () => {
    const onArchive = vi.fn().mockResolvedValue(undefined);
    const onRestore = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    const { rerender } = render(
      <ProductFormModal
        open={true}
        product={baseProduct}
        categories={[{ id: "cat-1", name: "Grãos", order: 0 }]}
        onClose={onClose}
        onSave={vi.fn()}
        onAddCategory={() => "cat-1"}
        onArchive={onArchive}
        onRestore={onRestore}
      />,
    );

    fireEvent.click(screen.getByTestId("product-form-archive-btn"));
    expect(screen.getByTestId("archive-confirm-modal")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("archive-confirm-submit-btn"));

    await waitFor(() => {
      expect(onArchive).toHaveBeenCalledWith("stock-1");
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    rerender(
      <ProductFormModal
        open={true}
        product={{ ...baseProduct, archivedAt: "2026-12-30T10:00:00Z" }}
        categories={[{ id: "cat-1", name: "Grãos", order: 0 }]}
        onClose={onClose}
        onSave={vi.fn()}
        onAddCategory={() => "cat-1"}
        onArchive={onArchive}
        onRestore={onRestore}
      />,
    );

    fireEvent.click(screen.getByTestId("product-form-restore-btn"));
    await waitFor(() => {
      expect(onRestore).toHaveBeenCalledWith("stock-1");
      expect(onClose).toHaveBeenCalledTimes(2);
    });
  });
});
