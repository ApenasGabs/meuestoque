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

  it("exibe badge de validade no modal conforme limiar configurado e oculta quando quantidade <= 0", () => {
    const today = new Date();
    const in10Days = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 10);
    const validity10d = `${in10Days.getFullYear()}-${String(in10Days.getMonth() + 1).padStart(2, "0")}-${String(in10Days.getDate()).padStart(2, "0")}`;

    const { rerender } = render(
      <ProductFormModal
        open={true}
        product={{ ...baseProduct, quantity: 2, validityDate: validity10d, needsValidity: false }}
        categories={[{ id: "cat-1", name: "Grãos", order: 0 }]}
        expiryAlertWindow={{ days: 7, hours: null }}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onAddCategory={() => "cat-1"}
      />,
    );

    expect(screen.queryByTestId("product-form-expiry-badge")).not.toBeInTheDocument();
    expect(screen.getByTestId("product-form-expiry-window-hint")).toHaveTextContent(
      "Limiar de alerta ativo: 7d",
    );

    rerender(
      <ProductFormModal
        open={true}
        product={{ ...baseProduct, quantity: 2, validityDate: validity10d, needsValidity: false }}
        categories={[{ id: "cat-1", name: "Grãos", order: 0 }]}
        expiryAlertWindow={{ days: 14, hours: 48 }}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onAddCategory={() => "cat-1"}
      />,
    );

    expect(screen.getByTestId("product-form-expiry-badge")).toHaveTextContent("Vence em 10d");
    expect(screen.getByTestId("product-form-expiry-window-hint")).toHaveTextContent(
      "Limiar de alerta ativo: 14d · 48h urgente",
    );

    fireEvent.change(screen.getByTestId("product-quantity"), { target: { value: "0" } });
    expect(screen.queryByTestId("product-form-expiry-badge")).not.toBeInTheDocument();
  });

  it("permite cadastrar produto base sem marca com lote inicial opcional e embalagem (2 pct × 5 kg = 10 kg)", () => {
    const onSave = vi.fn();

    render(
      <ProductFormModal
        open={true}
        product={null}
        categories={[{ id: "cat-1", name: "Grãos", order: 0 }]}
        onClose={vi.fn()}
        onSave={onSave}
        onAddCategory={() => "cat-1"}
      />,
    );

    expect(screen.queryByText(/marca_preferida|Marca preferida/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Embalagem (Rendimento)")).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId("product-name"), {
      target: { value: "Arroz Tipo 1" },
    });
    fireEvent.change(screen.getByTestId("product-unit"), { target: { value: "Kg" } });
    fireEvent.change(screen.getByTestId("product-min"), { target: { value: "5" } });
    fireEvent.change(screen.getByTestId("product-lot-brand"), { target: { value: "Camil" } });
    fireEvent.change(screen.getByTestId("product-quantity"), { target: { value: "2" } });
    fireEvent.change(screen.getByTestId("product-pack-size"), { target: { value: "5" } });

    expect(screen.getByTestId("product-lot-total-preview")).toHaveTextContent(
      "Total: 10 kg · 2 pct de 5 kg",
    );

    fireEvent.click(screen.getByTestId("product-save-button"));

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Arroz Tipo 1",
        quantity: 10,
        minStock: 5,
        unit: "Kg",
        packSize: 5,
        packUnit: "Kg",
        packLabel: "pct",
        brand: "Camil",
      }),
      undefined,
    );
  });
});
