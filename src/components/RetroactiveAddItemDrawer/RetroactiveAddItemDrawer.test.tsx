import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RetroactiveAddItemDrawer } from "./RetroactiveAddItemDrawer";
import type { ShoppingListRecord } from "../../lib/webData";

const addItemToClosedListMock = vi.fn().mockResolvedValue({
  item_id: "new-item-1",
  list_id: "list-1",
  destino_estoque: "freezer",
  stock_item_id: null,
  freezer_item_id: "frz-1",
  beverage_item_id: null,
  lot_id: null,
  movement_id: null,
  nome: "Lasanha Congelada",
  quantidade_num: 2,
  unidade: "Un",
  categoria: "Congelados",
  preco_total: 32,
  preco_unitario: 16,
  desconto: 8,
  list_total: 132,
  purchase_date: "2026-12-30",
  updated_by: "user-1",
});

vi.mock("../../lib/webData", async () => {
  const actual = await vi.importActual<typeof import("../../lib/webData")>("../../lib/webData");
  return {
    ...actual,
    addItemToClosedList: (...args: unknown[]) => addItemToClosedListMock(...args),
  };
});

const mockList: ShoppingListRecord = {
  id: "list-1",
  ativa: false,
  finalizada_em: "2026-12-30T21:16:58Z",
  closed_purchase_date: "2026-12-30",
  total: 100,
  group_id: "group-1",
  items: [],
};

describe("RetroactiveAddItemDrawer", () => {
  it("infers Congelados -> freezer destination and submits item with percentage discount", async () => {
    const onAdded = vi.fn();
    const onClose = vi.fn();

    render(
      <RetroactiveAddItemDrawer open list={mockList} onClose={onClose} onAdded={onAdded} />,
    );

    fireEvent.change(screen.getByTestId("retroactive-add-name-input"), {
      target: { value: "Lasanha Congelada" },
    });
    fireEvent.change(screen.getByTestId("retroactive-add-quantity-input"), {
      target: { value: "2" },
    });
    fireEvent.change(screen.getByTestId("retroactive-add-category-select"), {
      target: { value: "Congelados" },
    });

    expect(
      (screen.getByTestId("retroactive-add-destination-select") as HTMLSelectElement).value,
    ).toBe("freezer");

    fireEvent.change(screen.getByTestId("retroactive-add-price-input"), {
      target: { value: "40.00" },
    });
    fireEvent.click(screen.getByTestId("retroactive-add-discount-mode-pct"));
    fireEvent.change(screen.getByTestId("retroactive-add-discount-input"), {
      target: { value: "20" },
    });

    expect(screen.getByTestId("retroactive-add-preview").textContent).toContain("32,00");
    expect(screen.getByTestId("retroactive-add-preview").textContent).toContain("132,00");

    fireEvent.click(screen.getByTestId("retroactive-add-submit"));

    await waitFor(() => {
      expect(addItemToClosedListMock).toHaveBeenCalledWith(
        expect.objectContaining({
          listId: "list-1",
          nome: "Lasanha Congelada",
          quantidadeNum: 2,
          categoria: "Congelados",
          destinoEstoque: "freezer",
          precoTotal: 40,
          desconto: 8,
        }),
      );
    });
    expect(onAdded).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
