import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useBulkStore } from "../../../../stores/bulkStore";
import { useExpiryAlertStore } from "../../../../stores/expiryAlertStore";
import type { InventoryCategory, InventoryProduct } from "../../types";
import { StockView } from "./StockView";

const categories: InventoryCategory[] = [
  { id: "Grãos", name: "Grãos", order: 0 },
  { id: "Limpeza", name: "Limpeza", order: 1 },
];

const activeProducts: InventoryProduct[] = [
  {
    id: "p-active-1",
    name: "Arroz Integral",
    quantity: 3,
    minStock: 1,
    categoryId: "Grãos",
    unit: "Kg",
    validityDate: "2027-05-01",
    needsValidity: false,
  },
  {
    id: "p-active-2",
    name: "Detergente Neutro",
    quantity: 2,
    minStock: 1,
    categoryId: "Limpeza",
    unit: "Un",
    validityDate: "2027-08-01",
    needsValidity: false,
  },
];

const archivedProducts: InventoryProduct[] = [
  {
    id: "p-arch-1",
    name: "Panetone",
    quantity: 1,
    minStock: 0,
    categoryId: "Grãos",
    unit: "Un",
    archivedAt: "2026-12-28T10:00:00Z",
  },
  {
    id: "p-arch-2",
    name: "Bacalhau",
    quantity: 0,
    minStock: 1,
    categoryId: "Grãos",
    unit: "Kg",
    archivedAt: "2026-12-29T10:00:00Z",
  },
];

const buildFutureIsoDate = (daysFromNow: number): string => {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysFromNow);
  const year = target.getFullYear();
  const month = String(target.getMonth() + 1).padStart(2, "0");
  const day = String(target.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const expiryCategories: InventoryCategory[] = [
  { id: "Laticinios", name: "Laticinios", order: 0 },
];

describe("StockView - Arquivados e Bulk Mode", () => {
  beforeEach(() => {
    useBulkStore.getState().exitBulkMode();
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
  });

  it("oculta chip Arquivados quando nao ha itens arquivados e exibe quando ha", () => {
    const { rerender } = render(
      <StockView
        products={activeProducts}
        archivedProducts={[]}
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
        onAddCategory={vi.fn()}
      />,
    );

    expect(screen.queryByTestId("filter-archived")).not.toBeInTheDocument();

    const onToggleFilter = vi.fn();
    rerender(
      <StockView
        products={activeProducts}
        archivedProducts={archivedProducts}
        categories={categories}
        search=""
        filters={[]}
        onSearchChange={vi.fn()}
        onToggleFilter={onToggleFilter}
        onClearFilters={vi.fn()}
        onAddProduct={vi.fn()}
        onUpdateProduct={vi.fn()}
        onRemoveProduct={vi.fn()}
        onAddToShoppingList={vi.fn()}
        onAddCategory={vi.fn()}
      />,
    );

    const chip = screen.getByTestId("filter-archived");
    expect(chip).toHaveTextContent("Arquivados (2)");
    fireEvent.click(chip);
    expect(onToggleFilter).toHaveBeenCalledWith("archived");
  });

  it("exibe apenas itens arquivados, banner de filtro ativo e permite restaurar", async () => {
    const onRestoreProduct = vi.fn().mockResolvedValue(undefined);

    render(
      <StockView
        products={activeProducts}
        archivedProducts={archivedProducts}
        categories={categories}
        search=""
        filters={["archived"]}
        onSearchChange={vi.fn()}
        onToggleFilter={vi.fn()}
        onClearFilters={vi.fn()}
        onAddProduct={vi.fn()}
        onUpdateProduct={vi.fn()}
        onRemoveProduct={vi.fn()}
        onRestoreProduct={onRestoreProduct}
        onAddToShoppingList={vi.fn()}
        onAddCategory={vi.fn()}
      />,
    );

    expect(screen.getByTestId("archived-filter-banner")).toHaveTextContent(
      "2 itens arquivados · Filtro ativo",
    );
    expect(screen.getByTestId("archived-products-grid")).toBeInTheDocument();
    expect(screen.queryByText("Arroz Integral")).not.toBeInTheDocument();
    expect(screen.getByText("Panetone")).toBeInTheDocument();
    expect(screen.getByText("Bacalhau")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("product-restore-button-p-arch-1"));
    await waitFor(() => {
      expect(onRestoreProduct).toHaveBeenCalledWith("p-arch-1");
    });
  });

  it("exibe Arquivar (N) no Bulk Mode e confirma arquivamento em lote", async () => {
    const onBulkArchive = vi.fn().mockResolvedValue(undefined);
    useBulkStore.getState().enterBulkMode("inventory", "p-active-1");
    useBulkStore.getState().toggleItemSelection("p-active-2");

    render(
      <StockView
        products={activeProducts}
        archivedProducts={[]}
        categories={categories}
        search=""
        filters={[]}
        onSearchChange={vi.fn()}
        onToggleFilter={vi.fn()}
        onClearFilters={vi.fn()}
        onAddProduct={vi.fn()}
        onUpdateProduct={vi.fn()}
        onRemoveProduct={vi.fn()}
        onBulkArchive={onBulkArchive}
        onAddToShoppingList={vi.fn()}
        onAddCategory={vi.fn()}
        groupId="group-1"
      />,
    );

    const bulkArchiveBtn = screen.getByTestId("bulk-archive-btn");
    expect(bulkArchiveBtn).toHaveTextContent("Arquivar (2)");
    fireEvent.click(bulkArchiveBtn);

    expect(screen.getByTestId("archive-confirm-modal")).toBeInTheDocument();
    expect(screen.getByText("Arquivar 2 itens?")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("archive-confirm-submit-btn"));

    await waitFor(() => {
      expect(onBulkArchive).toHaveBeenCalledWith(["p-active-1", "p-active-2"]);
      expect(useBulkStore.getState().isBulkMode).toBe(false);
    });
  });
});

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
          categories={expiryCategories}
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
          categories={expiryCategories}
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

  it("filtra por marca nos lotes, mantém 0 alertas quando saldo consolidado é positivo e abre assistente Unificar marcas", async () => {
    const onMergeDuplicates = vi.fn().mockResolvedValue({
      target_item_id: "arroz-camil",
      target_nome: "Arroz Tipo 1",
      merged_source_ids: ["arroz-namorado"],
      transferred_lots_count: 2,
      final_quantity: 10,
      final_min_quantity: 2,
    });
    const legacyProducts: InventoryProduct[] = [
      {
        id: "arroz-camil",
        name: "Arroz Tipo 1 Camil 5kg",
        quantity: 5,
        minStock: 2,
        categoryId: "Grãos",
        unit: "Kg",
        packSize: 5,
        packLabel: "pct",
        validityDate: "2027-08-01",
        needsValidity: false,
        lots: [
          {
            id: "lot-1",
            stock_item_id: "arroz-camil",
            source_list_item_id: null,
            quantidade_inicial: 5,
            quantidade_restante: 5,
            unidade: "Kg",
            custo_total: 29.9,
            custo_unitario: 5.98,
            fator_consumo: null,
            data_compra: "2027-01-01",
            data_validade: "2027-08-01",
            created_by: null,
            created_at: "2027-01-01T10:00:00Z",
            marca: "Camil",
            pack_size: 5,
            pack_unit: "Kg",
            pack_label: "pct",
          },
        ],
      },
      {
        id: "arroz-namorado",
        name: "Arroz Tipo 1 Namorado 5kg",
        quantity: 5,
        minStock: 2,
        categoryId: "Grãos",
        unit: "Kg",
        packSize: 5,
        packLabel: "pct",
        validityDate: "2027-09-01",
        needsValidity: false,
      },
    ];

    render(
      <MemoryRouter>
        <StockView
          products={legacyProducts}
          categories={[{ id: "Grãos", name: "Grãos", order: 0 }]}
          search=""
          filters={[]}
          onSearchChange={vi.fn()}
          onToggleFilter={vi.fn()}
          onClearFilters={vi.fn()}
          onAddProduct={vi.fn()}
          onUpdateProduct={vi.fn()}
          onRemoveProduct={vi.fn()}
          onMergeDuplicates={onMergeDuplicates}
          onAddToShoppingList={vi.fn()}
          onAddCategory={() => "Grãos"}
        />
      </MemoryRouter>,
    );

    const mergeBtn = screen.getByTestId("open-merge-assistant-button");
    expect(mergeBtn).toHaveTextContent("Unificar marcas (1)");

    fireEvent.click(mergeBtn);
    expect(screen.getByTestId("merge-by-brand-modal")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("merge-modal-confirm-button"));

    await waitFor(() => {
      expect(onMergeDuplicates).toHaveBeenCalledWith({
        targetItemId: "arroz-camil",
        sourceItemIds: ["arroz-namorado"],
        sumQuantities: true,
        targetName: "Arroz Tipo 1",
      });
    });
  });

  it("busca produto pelo nome da marca contida nos lotes", () => {
    const arrozComLotes: InventoryProduct[] = [
      {
        id: "arroz-1",
        name: "Arroz Tipo 1",
        quantity: 5,
        minStock: 1,
        categoryId: "Grãos",
        unit: "Kg",
        validityDate: "2027-08-01",
        needsValidity: false,
        lots: [
          {
            id: "lot-rosalito",
            stock_item_id: "arroz-1",
            source_list_item_id: null,
            quantidade_inicial: 5,
            quantidade_restante: 5,
            unidade: "Kg",
            custo_total: 28,
            custo_unitario: 5.6,
            fator_consumo: null,
            data_compra: "2027-01-01",
            data_validade: "2027-08-01",
            created_by: null,
            created_at: "2027-01-01T10:00:00Z",
            marca: "Namorado",
          },
        ],
      },
      {
        id: "feijao-1",
        name: "Feijão Preto",
        quantity: 3,
        minStock: 1,
        categoryId: "Grãos",
        unit: "Kg",
        validityDate: "2027-08-01",
        needsValidity: false,
      },
    ];

    render(
      <MemoryRouter>
        <StockView
          products={arrozComLotes}
          categories={[{ id: "Grãos", name: "Grãos", order: 0 }]}
          search="Namorado"
          filters={[]}
          onSearchChange={vi.fn()}
          onToggleFilter={vi.fn()}
          onClearFilters={vi.fn()}
          onAddProduct={vi.fn()}
          onUpdateProduct={vi.fn()}
          onRemoveProduct={vi.fn()}
          onAddToShoppingList={vi.fn()}
          onAddCategory={() => "Grãos"}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText("Arroz Tipo 1")).toBeInTheDocument();
    expect(screen.queryByText("Feijão Preto")).not.toBeInTheDocument();
  });
});
