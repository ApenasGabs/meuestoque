import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useExpiryAlertStore } from "../../../../stores/expiryAlertStore";
import type { InventoryCategory, InventoryProduct } from "../../types";
import { StockView } from "./StockView";

const buildFutureIsoDate = (daysFromNow: number): string => {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysFromNow);
  const year = target.getFullYear();
  const month = String(target.getMonth() + 1).padStart(2, "0");
  const day = String(target.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const categories: InventoryCategory[] = [{ id: "Laticinios", name: "Laticinios", order: 0 }];

describe("StockView - Preferencias configuraveis de alerta de validade", () => {
  beforeEach(() => {
    useExpiryAlertStore.getState().clearPreferences();
  });

  it("atualiza contador, chip Vencendo e badges com janela da store mantendo filtro quantidade > 0", () => {
    const products: InventoryProduct[] = [
      {
        id: "p-10d",
        name: "Queijo Minas",
        quantity: 2,
        minStock: 1,
        categoryId: "Laticinios",
        validityDate: buildFutureIsoDate(10),
        needsValidity: false,
      },
      {
        id: "p-zero",
        name: "Leite Zerado",
        quantity: 0,
        minStock: 1,
        categoryId: "Laticinios",
        validityDate: buildFutureIsoDate(2),
        needsValidity: false,
      },
      {
        id: "p-na",
        name: "Sal Refinado",
        quantity: 3,
        minStock: 1,
        categoryId: "Laticinios",
        validityDate: buildFutureIsoDate(2),
        needsValidity: false,
        naoAplicaValidade: true,
      },
    ];

    useExpiryAlertStore.setState({ expiryAlertDays: 7, expiryAlertHours: null });

    const { rerender } = render(
      <MemoryRouter>
        <StockView
          products={products}
          categories={categories}
          search=""
          filters={[]}
          onSearchChange={vi.fn()}
          onToggleFilter={vi.fn()}
          onClearFilters={vi.fn()}
          onAddProduct={vi.fn()}
          onUpdateProduct={vi.fn()}
          onRemoveProduct={vi.fn()}
          onAddToShoppingList={vi.fn()}
          onAddCategory={() => "Laticinios"}
        />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("filter-expiring")).toHaveTextContent("Vencendo");
    expect(screen.queryByTestId("product-expiry-badge-p-10d")).not.toBeInTheDocument();
    expect(screen.queryByTestId("product-expiry-badge-p-zero")).not.toBeInTheDocument();
    expect(screen.queryByTestId("product-expiry-badge-p-na")).not.toBeInTheDocument();

    act(() => {
      useExpiryAlertStore.setState({ expiryAlertDays: 14, expiryAlertHours: null });
    });

    rerender(
      <MemoryRouter>
        <StockView
          products={products}
          categories={categories}
          search=""
          filters={["expiring"]}
          onSearchChange={vi.fn()}
          onToggleFilter={vi.fn()}
          onClearFilters={vi.fn()}
          onAddProduct={vi.fn()}
          onUpdateProduct={vi.fn()}
          onRemoveProduct={vi.fn()}
          onAddToShoppingList={vi.fn()}
          onAddCategory={() => "Laticinios"}
        />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("filter-expiring")).toHaveTextContent("Vencendo (1)");
    expect(screen.getByTestId("product-expiry-badge-p-10d")).toHaveTextContent("Vence em 10d");
    expect(screen.queryByText("Leite Zerado")).not.toBeInTheDocument();
    expect(screen.queryByText("Sal Refinado")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("filter-expiring"));
  });
});
