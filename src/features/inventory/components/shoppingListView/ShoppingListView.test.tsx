import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ShoppingListView } from "./ShoppingListView";
import { StockView } from "../stockView/StockView";
import { useBulkStore } from "../../../../stores/bulkStore";
import type { InventoryCategory, InventoryProduct, InventoryShoppingListItem } from "../../types";

const mockProducts: InventoryProduct[] = [
  {
    id: "prod-1",
    name: "Arroz Agulhinha 5kg",
    quantity: 2,
    minStock: 1,
    categoryId: "cat-1",
    unit: "Un",
  },
  {
    id: "prod-2",
    name: "Detergente Neutro",
    quantity: 1,
    minStock: 2,
    categoryId: "cat-1",
    unit: "Un",
  },
];

const mockCategories: InventoryCategory[] = [
  {
    id: "cat-1",
    name: "Grãos",
    order: 1,
  },
];

const mockShoppingList: InventoryShoppingListItem[] = [
  {
    id: "item-1",
    productId: "prod-1",
    quantity: 2,
    checked: true,
    price: 28.9,
  },
  {
    id: "item-2",
    productId: "prod-2",
    quantity: 1,
    checked: false,
    price: 2.99,
  },
];

describe("ShoppingListView e StockView - Barra de finalização e ações dos cards finais (Issue #48)", () => {
  beforeEach(() => {
    useBulkStore.getState().exitBulkMode();
  });

  it("exibe o botão Finalizar compra acionável quando há itens marcados e mantém o último card da lista interativo", () => {
    const onFinalize = vi.fn();
    const onToggle = vi.fn();

    render(
      <ShoppingListView
        products={mockProducts}
        shoppingList={mockShoppingList}
        checkedCount={1}
        uncheckedCount={1}
        onSmartAdd={vi.fn()}
        onToggle={onToggle}
        onRemove={vi.fn()}
        onGenerateSmartList={vi.fn()}
        onFinalizeShopping={onFinalize}
        smartInput=""
        onSmartInputChange={vi.fn()}
      />,
    );

    const lastCardCheckbox = screen.getByRole("checkbox", {
      name: /Marcar Detergente Neutro/i,
    });
    fireEvent.click(lastCardCheckbox);
    expect(onToggle).toHaveBeenCalledWith("item-2");

    const finalizeButton = screen.getByRole("button", { name: /Finalizar compra/i });
    expect(finalizeButton).toBeEnabled();
    fireEvent.click(finalizeButton);
    expect(onFinalize).toHaveBeenCalledTimes(1);
  });

  it("oculta o dock de Finalizar compra quando não há itens marcados e o exibe ao marcar o primeiro item", () => {
    const onFinalize = vi.fn();
    const uncheckedList = mockShoppingList.map((item) => ({ ...item, checked: false }));

    const { rerender } = render(
      <ShoppingListView
        products={mockProducts}
        shoppingList={uncheckedList}
        checkedCount={0}
        uncheckedCount={2}
        onSmartAdd={vi.fn()}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onGenerateSmartList={vi.fn()}
        onFinalizeShopping={onFinalize}
        smartInput=""
        onSmartInputChange={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /Finalizar compra/i })).not.toBeInTheDocument();

    rerender(
      <ShoppingListView
        products={mockProducts}
        shoppingList={mockShoppingList}
        checkedCount={1}
        uncheckedCount={1}
        onSmartAdd={vi.fn()}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onGenerateSmartList={vi.fn()}
        onFinalizeShopping={onFinalize}
        smartInput=""
        onSmartInputChange={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: /Finalizar compra/i })).toBeInTheDocument();
  });

  it("não renderiza o dock de Finalizar compra quando onFinalizeShopping não é fornecido ou quando o modo em lote está ativo", () => {
    const { rerender } = render(
      <ShoppingListView
        products={mockProducts}
        shoppingList={mockShoppingList}
        checkedCount={1}
        uncheckedCount={1}
        onSmartAdd={vi.fn()}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onGenerateSmartList={vi.fn()}
        smartInput=""
        onSmartInputChange={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /Finalizar compra/i })).not.toBeInTheDocument();

    act(() => {
      useBulkStore.getState().enterBulkMode("shopping_list", "item-1");
    });

    rerender(
      <ShoppingListView
        products={mockProducts}
        shoppingList={mockShoppingList}
        checkedCount={1}
        uncheckedCount={1}
        onSmartAdd={vi.fn()}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onGenerateSmartList={vi.fn()}
        onFinalizeShopping={vi.fn()}
        smartInput=""
        onSmartInputChange={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /Finalizar compra/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Definir Validade/i })).toBeInTheDocument();
  });

  it("mantém os botões de ação (Editar e Remover) do último card do estoque acessíveis e abre a confirmação de remoção", () => {
    render(
      <MemoryRouter>
        <StockView
          products={mockProducts}
          categories={mockCategories}
          search=""
          filters={[]}
          onSearchChange={vi.fn()}
          onToggleFilter={vi.fn()}
          onClearFilters={vi.fn()}
          onAddProduct={vi.fn()}
          onUpdateProduct={vi.fn()}
          onRemoveProduct={vi.fn()}
          onAddToShoppingList={vi.fn()}
          onAddCategory={vi.fn()}
        />
      </MemoryRouter>,
    );

    const removeLastCardBtn = screen.getByRole("button", {
      name: /Remover Detergente Neutro/i,
    });
    fireEvent.click(removeLastCardBtn);

    expect(screen.getByText("Remover produto")).toBeInTheDocument();
  });
});

describe("ShoppingListView - Flag Urgente (GH #121)", () => {
  beforeEach(() => {
    useBulkStore.getState().exitBulkMode();
  });

  it("ordena urgentes pendentes primeiro, exibe contador e filtra por Urgentes (N)", () => {
    const products: InventoryProduct[] = [
      { id: "p1", name: "Banana Prata", quantity: 1, minStock: 1, categoryId: "🥦 Hortifruti", unit: "Kg" },
      { id: "p2", name: "Leite Integral", quantity: 2, minStock: 1, categoryId: "🥛 Laticínios", unit: "Un" },
      { id: "p3", name: "Pao de Forma", quantity: 1, minStock: 1, categoryId: "🍪 Outros", unit: "Un" },
    ];
    const items: InventoryShoppingListItem[] = [
      { id: "i1", productId: "p1", quantity: 1, checked: false, urgente: false, price: 6.9 },
      { id: "i2", productId: "p2", quantity: 2, checked: false, urgente: true, price: 9.98 },
      { id: "i3", productId: "p3", quantity: 1, checked: true, urgente: true, price: 9.8 },
    ];

    render(
      <ShoppingListView
        products={products}
        shoppingList={items}
        checkedCount={1}
        uncheckedCount={2}
        onSmartAdd={vi.fn()}
        onToggle={vi.fn()}
        onToggleUrgent={vi.fn()}
        onRemove={vi.fn()}
        onGenerateSmartList={vi.fn()}
        smartInput=""
        onSmartInputChange={vi.fn()}
      />,
    );

    expect(screen.getByTestId("urgent-pending-count")).toHaveTextContent("1 urgente");
    expect(screen.getByTestId("section-urgent-items")).toHaveTextContent("URGENTES (1)");
    expect(screen.getByTestId("section-normal-items")).toHaveTextContent("DEMAIS ITENS");
    expect(screen.getByTestId("section-checked-items")).toHaveTextContent("NO CARRINHO (1)");

    const urgentChip = screen.getByTestId("filter-urgent-chip");
    expect(urgentChip).toHaveTextContent("Urgentes (1)");
    fireEvent.click(urgentChip);

    expect(screen.getByTestId("shopping-item-name-i2")).toBeInTheDocument();
    expect(screen.queryByTestId("shopping-item-name-i1")).not.toBeInTheDocument();
    expect(screen.queryByTestId("shopping-item-name-i3")).not.toBeInTheDocument();
  });

  it("exibe empty state ao filtrar Urgentes quando nao ha itens urgentes pendentes", () => {
    render(
      <ShoppingListView
        products={mockProducts}
        shoppingList={mockShoppingList}
        checkedCount={1}
        uncheckedCount={1}
        onSmartAdd={vi.fn()}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onGenerateSmartList={vi.fn()}
        smartInput=""
        onSmartInputChange={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("filter-urgent-chip"));
    expect(screen.getByTestId("urgent-empty-state")).toBeInTheDocument();
    expect(screen.getByText("Nenhum item urgente no momento.")).toBeInTheDocument();
  });

  it("reflete atalho ! no smart-draft-preview e envia urgente=true ao adicionar", () => {
    const onSmartAdd = vi.fn();

    render(
      <ShoppingListView
        products={mockProducts}
        shoppingList={mockShoppingList}
        checkedCount={1}
        uncheckedCount={1}
        onSmartAdd={onSmartAdd}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onGenerateSmartList={vi.fn()}
        smartInput="! Leite, 2, 11,90"
        onSmartInputChange={vi.fn()}
      />,
    );

    expect(screen.getByTestId("smart-urgent-toggle")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("smart-draft-urgent-badge")).toHaveTextContent("! Urgente");

    fireEvent.click(screen.getByTestId("add-item-button"));
    expect(onSmartAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Leite",
        quantity: 2,
        price: 11.9,
        urgente: true,
      }),
    );
  });

  it("permite informar Marca opcional na adição rápida com embalagem (2x5kg) e envia brand + packSize", () => {
    const onSmartAdd = vi.fn();

    render(
      <ShoppingListView
        products={mockProducts}
        shoppingList={mockShoppingList}
        checkedCount={1}
        uncheckedCount={1}
        onSmartAdd={onSmartAdd}
        onToggle={vi.fn()}
        onRemove={vi.fn()}
        onGenerateSmartList={vi.fn()}
        smartInput="Arroz Tipo 1, 2x5kg, 59,80"
        onSmartInputChange={vi.fn()}
      />,
    );

    const brandInput = screen.getByTestId("smart-brand-input");
    fireEvent.change(brandInput, { target: { value: "Camil" } });

    expect(screen.getByTestId("smart-draft-brand-badge")).toHaveTextContent("Marca: Camil");
    expect(screen.getByTestId("smart-draft-preview")).toHaveTextContent("2 pct × 5 kg");

    fireEvent.click(screen.getByTestId("add-item-button"));
    expect(onSmartAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Arroz Tipo 1",
        brand: "Camil",
        quantity: 2,
        unit: "pct",
        packSize: 5,
        packUnit: "Kg",
        price: 59.8,
      }),
    );
  });
});
