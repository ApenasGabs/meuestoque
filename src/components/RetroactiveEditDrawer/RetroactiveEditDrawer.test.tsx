import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as webData from "../../lib/webData";
import type { ItemRecord, ShoppingListRecord } from "../../lib/webData";
import { RetroactiveEditDrawer } from "./RetroactiveEditDrawer";

vi.mock("../../lib/webData", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/webData")>();
  return {
    ...actual,
    adjustClosedListItem: vi.fn(),
  };
});

const baseList: ShoppingListRecord = {
  id: "list-1",
  group_id: "group-1",
  ativa: false,
  finalizada_em: "2026-12-15T20:15:00.000Z",
  closed_purchase_date: "2026-12-15",
  total: 87.5,
};

const baseItem: ItemRecord = {
  id: "item-1",
  list_id: "list-1",
  nome: "Leite Integral",
  quantidade: "2 un",
  quantidade_num: 2,
  unidade: "Un",
  categoria: "Laticínios",
  comprado: true,
  preco: 9.8,
  preco_unitario: 4.9,
  preco_total: 9.8,
  criado_por: "user-1",
  criado_em: "2026-12-15T20:00:00.000Z",
  atualizado_em: "2026-12-15T20:00:00.000Z",
  updated_by: null,
  updated_by_name: null,
};

describe("RetroactiveEditDrawer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("omite rastro quando não houve edição anterior e recalcula preview em tempo real", () => {
    render(
      <RetroactiveEditDrawer
        open
        list={baseList}
        item={baseItem}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    expect(screen.getByTestId("retroactive-edit-warning")).toBeInTheDocument();
    expect(screen.queryByTestId("retroactive-edit-audit-trail")).not.toBeInTheDocument();
    expect(screen.getByTestId("retroactive-edit-submit")).toBeDisabled();

    fireEvent.change(screen.getByTestId("retroactive-edit-quantity-input"), {
      target: { value: "4" },
    });
    fireEvent.change(screen.getByTestId("retroactive-edit-price-input"), {
      target: { value: "19.60" },
    });

    expect(screen.getByTestId("retroactive-edit-preview")).toHaveTextContent("R$ 4,90/Un");
    expect(screen.getByTestId("retroactive-edit-preview")).toHaveTextContent("R$ 97,30");
    expect(screen.getByTestId("retroactive-edit-submit")).not.toBeDisabled();
  });

  it("exibe rastro atualizado em e por nome resolvido quando item possui auditoria", () => {
    render(
      <RetroactiveEditDrawer
        open
        list={baseList}
        item={{
          ...baseItem,
          atualizado_em: "2026-12-28T14:32:00.000Z",
          updated_by: "user-2",
          updated_by_name: "Gabriel",
        }}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    const auditBox = screen.getByTestId("retroactive-edit-audit-trail");
    expect(auditBox).toHaveTextContent("Atualizado em");
    expect(auditBox).toHaveTextContent("por Gabriel");
  });

  it("exibe fallback amigável no rastro quando updated_by não tem nome ou é nulo", () => {
    render(
      <RetroactiveEditDrawer
        open
        list={baseList}
        item={{
          ...baseItem,
          atualizado_em: "2026-12-28T14:32:00.000Z",
          updated_by: "user-sem-profile",
          updated_by_name: null,
        }}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    expect(screen.getByTestId("retroactive-edit-audit-trail")).toHaveTextContent(
      "por Membro do grupo",
    );
  });

  it("chama adjustClosedListItem ao salvar e fecha o drawer", async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    const rpcResult: webData.AdjustClosedListItemResult = {
      item_id: "item-1",
      list_id: "list-1",
      stock_item_id: "stock-1",
      lot_id: "lot-1",
      movement_id: "mov-1",
      previous_quantidade_num: 2,
      new_quantidade_num: 3,
      unidade: "Un",
      previous_preco_total: 9.8,
      new_preco_total: 14.7,
      new_preco_unitario: 4.9,
      stock_quantity_delta: 1,
      new_stock_quantity: 5,
      list_total: 92.4,
      updated_by: "user-1",
    };
    vi.mocked(webData.adjustClosedListItem).mockResolvedValue(rpcResult);

    render(
      <RetroactiveEditDrawer
        open
        list={baseList}
        item={baseItem}
        onClose={onClose}
        onSaved={onSaved}
      />,
    );

    fireEvent.change(screen.getByTestId("retroactive-edit-quantity-input"), {
      target: { value: "3" },
    });
    fireEvent.change(screen.getByTestId("retroactive-edit-price-input"), {
      target: { value: "14.70" },
    });
    fireEvent.click(screen.getByTestId("retroactive-edit-submit"));

    await waitFor(() => {
      expect(webData.adjustClosedListItem).toHaveBeenCalledWith({
        itemId: "item-1",
        quantidadeNum: 3,
        precoBruto: 14.7,
        desconto: 0,
        precoTotal: 14.7,
      });
    });

    expect(onSaved).toHaveBeenCalledWith(rpcResult, "Leite Integral");
    expect(onClose).toHaveBeenCalled();
  });

  it("limpa o preço ao acionar Limpar preço e exibe erro da RPC quando lote já foi consumido", async () => {
    vi.mocked(webData.adjustClosedListItem).mockRejectedValueOnce(
      new Error("Não é possível reduzir a quantidade para 1 pois 2 já foi consumido deste lote"),
    );

    render(
      <RetroactiveEditDrawer
        open
        list={baseList}
        item={baseItem}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("retroactive-edit-clear-price"));
    expect(screen.getByTestId("retroactive-edit-price-input")).toHaveValue(null);

    fireEvent.click(screen.getByTestId("retroactive-edit-submit"));

    expect(await screen.findByTestId("retroactive-edit-error")).toHaveTextContent(
      "Não é possível reduzir a quantidade para 1 pois 2 já foi consumido deste lote",
    );
  });

  it("aplica desconto percentual e envia precoBruto, desconto e precoTotal líquidos", async () => {
    vi.mocked(webData.adjustClosedListItem).mockResolvedValueOnce({
      item_id: "item-1",
      list_id: "list-1",
      stock_item_id: "stock-1",
      lot_id: "lot-1",
      movement_id: "mv-1",
      previous_quantidade_num: 2,
      new_quantidade_num: 2,
      unidade: "Un",
      previous_preco_total: 9.8,
      new_preco_total: 7.84,
      new_preco_unitario: 3.92,
      previous_desconto: 0,
      new_desconto: 1.96,
      stock_quantity_delta: 0,
      new_stock_quantity: 2,
      list_total: 85.54,
      updated_by: "user-1",
    });

    render(
      <RetroactiveEditDrawer
        open
        list={baseList}
        item={baseItem}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("retroactive-edit-discount-mode-pct"));
    fireEvent.change(screen.getByTestId("retroactive-edit-discount-input"), {
      target: { value: "20" },
    });

    expect(screen.getByTestId("retroactive-edit-preview")).toHaveTextContent("R$ 7,84");
    fireEvent.click(screen.getByTestId("retroactive-edit-submit"));

    await waitFor(() => {
      expect(webData.adjustClosedListItem).toHaveBeenCalledWith({
        itemId: "item-1",
        quantidadeNum: 2,
        precoBruto: 9.8,
        desconto: 1.96,
        precoTotal: 7.84,
      });
    });
  });
});
