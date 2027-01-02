import { useMemo } from "react";
import type {
  InventoryCategory,
  InventoryProduct,
  InventoryShoppingListItem,
  StockFilter,
} from "./types";
import type { MergeStockItemsInput, MergeStockItemsResult, StockItemRecord, StockLotRecord } from "../../lib/webData";
import { useGroupStore } from "../../stores/groupStore";
import { useStockStore } from "../../stores/stockStore";
import { useAuthStore } from "../../stores/authStore";
import { toUnit } from "../../types/inventory.types";
import { countStockAlerts } from "../../utils/stockStatus";

/**
 * Bridge hook between new inventory UI and Supabase-backed stores.
 * Maps StockItemRecord from useStockStore to InventoryProduct interface.
 */
interface InventoryFeatureWebState {
  products: InventoryProduct[];
  archivedProducts: InventoryProduct[];
  categories: InventoryCategory[];
  shoppingList: InventoryShoppingListItem[];
  lowStockCount: number;
  outOfStockCount: number;
  uncheckedCount: number;
  checkedCount: number;
  loading: boolean;
  lastAutoAddedItemName: string | null;
}

interface InventoryFeatureWebActions {
  toggleFilter: (value: StockFilter) => void;
  clearFilters: () => void;
  addProduct: (product: Omit<InventoryProduct, "id">) => Promise<string>;
  updateProduct: (id: string, product: Omit<InventoryProduct, "id">) => Promise<void>;
  removeProduct: (id: string) => Promise<void>;
  removeProductsBulk: (itemIds: string[]) => Promise<void>;
  archiveProduct: (id: string) => Promise<void>;
  unarchiveProduct: (id: string) => Promise<void>;
  archiveProductsBulk: (itemIds: string[]) => Promise<void>;
  unarchiveProductsBulk: (itemIds: string[]) => Promise<void>;
  updateQuantity: (id: string, delta: number) => Promise<void>;
  consumeLot: (itemId: string, lotId: string, amount?: number) => Promise<void>;
  mergeProducts: (input: MergeStockItemsInput) => Promise<MergeStockItemsResult>;
  toggleInShoppingList: (id: string, include: boolean) => Promise<void>;
}

/**
 * Maps Supabase StockItemRecord to InventoryProduct format.
 */
const mapStockItemToProduct = (
  item: StockItemRecord,
  lots?: StockLotRecord[],
): InventoryProduct => ({
  id: item.id,
  name: item.nome,
  quantity: item.quantidade,
  minStock: item.quantidade_minima,
  unit: toUnit(item.unidade),
  portionSize: item.tamanho_porcao,
  compositeUnit: item.tamanho_porcao !== 1,
  lastPurchaseDate: item.data_compra,
  categoryId: item.categoria || "Outros",
  validityDate: item.data_validade,
  needsValidity: !item.data_validade && !item.validade_nao_aplica,
  naoAplicaValidade: item.validade_nao_aplica,
  packLabel: item.pack_label ?? undefined,
  packSize: item.pack_size ?? undefined,
  lots: lots ?? [],
  autoAddToList: item.auto_adicionar_lista,
  consumeFrequency: item.consumo_frequencia as "daily" | "weekly" | "monthly",
  consumeValue: item.consumo_valor,
  lastAutoConsumedAt: item.ultimo_consumo_auto_em,
  archivedAt: item.archived_at ?? null,
});

/**
 * Extracts unique categories from stock items in priority order.
 */
const extractCategories = (items: StockItemRecord[]): InventoryCategory[] => {
  const categoryMap = new Map<string, InventoryCategory>();
  let order = 0;

  const prioritized = [
    "Hortifruti",
    "Carnes",
    "Laticinios",
    "Limpeza",
    "Higiene",
    "Graos e secos",
    "Bebidas",
    "Pet",
    "Outros",
  ];

  prioritized.forEach((name) => {
    categoryMap.set(name, { id: name, name, order });
    order++;
  });

  items.forEach((item) => {
    const category = item.categoria || "Outros";
    if (!categoryMap.has(category)) {
      categoryMap.set(category, { id: category, name: category, order });
      order++;
    }
  });

  return Array.from(categoryMap.values()).sort((a, b) => a.order - b.order);
};

export const useInventoryFeatureWeb = (): InventoryFeatureWebState & InventoryFeatureWebActions => {
  const groupId = useGroupStore((state) => state.groupId);
  const items = useStockStore((state) => state.items);
  const archivedItems = useStockStore((state) => state.archivedItems);
  const lotsByItemId = useStockStore((state) => state.lotsByItemId);
  const loading = useStockStore((state) => state.loading);
  const upsertItem = useStockStore((state) => state.upsertItem);
  const updateItemQuantity = useStockStore((state) => state.updateItemQuantity);
  const consumeLotStore = useStockStore((state) => state.consumeLot);
  const mergeItemsStore = useStockStore((state) => state.mergeItems);
  const removeItem = useStockStore((state) => state.removeItem);
  const archiveStockItem = useStockStore((state) => state.archiveStockItem);
  const unarchiveStockItem = useStockStore((state) => state.unarchiveStockItem);
  const archiveStockItemsBulk = useStockStore((state) => state.archiveStockItemsBulk);
  const unarchiveStockItemsBulk = useStockStore((state) => state.unarchiveStockItemsBulk);
  const toggleInShoppingListStore = useStockStore((state) => state.toggleInShoppingList);
  const lastAutoAddedItemName = useStockStore((state) => state.lastAutoAddedItemName);

  const products = useMemo(
    () => items.map((item) => mapStockItemToProduct(item, lotsByItemId[item.id])),
    [items, lotsByItemId],
  );
  const archivedProducts = useMemo(
    () => archivedItems.map((item) => mapStockItemToProduct(item, lotsByItemId[item.id])),
    [archivedItems, lotsByItemId],
  );

  const categories = useMemo(() => extractCategories(items), [items]);

  const { lowCount: lowStockCount, outCount: outOfStockCount } = useMemo(
    () => countStockAlerts(products),
    [products],
  );

  const shoppingList: InventoryShoppingListItem[] = [];
  const uncheckedCount = 0;
  const checkedCount = 0;

  const toggleFilter = (): void => {
    // Filtering is handled at page level
  };

  const clearFilters = (): void => {
    // Filtering is handled at page level
  };

  const addProduct = async (product: Omit<InventoryProduct, "id">): Promise<string> => {
    if (!groupId) {
      throw new Error("Grupo não selecionado");
    }

    const saved = await upsertItem({
      groupId,
      nome: product.name,
      categoria: product.categoryId,
      quantidade: product.quantity,
      quantidadeMinima: product.minStock,
      unidade: product.unit || "Un",
      tamanhoPorcao: Math.max(0.0001, product.portionSize ?? 1),
      autoAdicionarLista: product.autoAddToList ?? false,
      consumoFrequencia: product.consumeFrequency ?? "weekly",
      consumoValor: product.consumeValue ?? 0,
      dataValidade: product.validityDate || null,
      packLabel: product.packLabel,
      packSize: product.packSize,
      packUnit: product.packUnit ?? null,
      marca: product.brand ?? null,
    });

    return saved.id;
  };

  const updateProduct = async (
    id: string,
    product: Omit<InventoryProduct, "id">,
  ): Promise<void> => {
    if (!groupId) {
      throw new Error("Grupo não selecionado");
    }

    const currentItem = items.find((item) => item.id === id);
    if (!currentItem) {
      throw new Error("Item não encontrado para atualização");
    }

    await upsertItem({
      id,
      groupId,
      nome: product.name,
      categoria: product.categoryId,
      quantidade: product.quantity,
      quantidadeMinima: product.minStock,
      unidade: product.unit || "Un",
      tamanhoPorcao: Math.max(0.0001, product.portionSize ?? 1),
      autoAdicionarLista: product.autoAddToList ?? currentItem.auto_adicionar_lista,
      consumoFrequencia: product.consumeFrequency ?? currentItem.consumo_frequencia,
      consumoValor: product.consumeValue ?? currentItem.consumo_valor,
      dataValidade: product.validityDate || null,
      packLabel: product.packLabel,
      packSize: product.packSize,
      packUnit: product.packUnit ?? null,
    });
  };

  const removeProduct = async (id: string): Promise<void> => {
    await removeItem(id);
  };
  
  const removeProductsBulk = async (itemIds: string[]): Promise<void> => {
    await useStockStore.getState().removeItemsBulk(itemIds);
  };

  const archiveProduct = async (id: string): Promise<void> => {
    await archiveStockItem(id);
  };

  const unarchiveProduct = async (id: string): Promise<void> => {
    await unarchiveStockItem(id);
  };

  const archiveProductsBulk = async (itemIds: string[]): Promise<void> => {
    await archiveStockItemsBulk(itemIds);
  };

  const unarchiveProductsBulk = async (itemIds: string[]): Promise<void> => {
    await unarchiveStockItemsBulk(itemIds);
  };

  const updateQuantity = async (id: string, delta: number): Promise<void> => {
    await updateItemQuantity(id, delta, useAuthStore.getState().userId);
  };

  const consumeLot = async (itemId: string, lotId: string, amount = 1): Promise<void> => {
    await consumeLotStore(itemId, lotId, amount, useAuthStore.getState().userId);
  };

  const mergeProducts = async (input: MergeStockItemsInput): Promise<MergeStockItemsResult> => {
    if (!groupId) {
      throw new Error("Grupo não selecionado");
    }
    return mergeItemsStore(groupId, input);
  };

  const toggleInShoppingList = async (id: string, include: boolean): Promise<void> => {
    await toggleInShoppingListStore(id, include);
  };

  return {
    products,
    archivedProducts,
    categories,
    shoppingList,
    lowStockCount,
    outOfStockCount,
    uncheckedCount,
    checkedCount,
    loading,
    lastAutoAddedItemName,
    // Actions
    toggleFilter,
    clearFilters,
    addProduct,
    updateProduct,
    removeProduct,
    removeProductsBulk,
    archiveProduct,
    unarchiveProduct,
    archiveProductsBulk,
    unarchiveProductsBulk,
    updateQuantity,
    consumeLot,
    mergeProducts,
    toggleInShoppingList,
  };
};
