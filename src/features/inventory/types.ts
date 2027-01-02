import type { PurchaseDestination } from "../../domain/purchaseDestination";
import type { StockLotRecord } from "../../lib/webData";
import type { Unit } from "../../types/inventory.types";

export interface InventoryProduct extends InventoryProductBulkFlags {
  id: string;
  name: string;
  quantity: number;
  minStock: number;
  unit?: Unit;
  portionSize?: number;
  compositeUnit?: boolean;
  lastPurchaseDate?: string | null;
  categoryId: string;
  validityDate?: string | null;
  needsValidity?: boolean;
  /** True when the product was marked "Não se aplica" (non-perishable) */
  naoAplicaValidade?: boolean;
  packLabel?: string;
  packSize?: number;
  packUnit?: string;
  /** Marca opcional informada para o lote inicial na criação manual */
  brand?: string;
  /** Lotes físicos ordenados por FIFO */
  lots?: StockLotRecord[];
  /** Auto-consumption: whether to add to shopping list when below minimum */
  autoAddToList?: boolean;
  /** Auto-consumption: frequency ('daily', 'weekly', 'monthly') */
  consumeFrequency?: "daily" | "weekly" | "monthly";
  /** Auto-consumption: portions consumed per frequency cycle */
  consumeValue?: number;
  /** Auto-consumption: last auto-consumed timestamp */
  lastAutoConsumedAt?: string | null;
  /** Timestamp when the stock item was archived (null/undefined if active) */
  archivedAt?: string | null;
}

export interface InventoryCategory {
  id: string;
  name: string;
  order: number;
}

export interface InventoryProductBulkFlags {
  /** True when the stock item was marked "Não se aplica" (non-perishable) */
  naoAplicaValidade?: boolean;
}

export interface InventoryShoppingListItem {
  id: string;
  productId: string;
  quantity: number;
  checked: boolean;
  urgente?: boolean;
  /** Marca opcional informada no item da lista */
  marca?: string | null;
  /** Produto base sem marca quando disponível */
  produtoBase?: string | null;
  price?: number | null;
  isPriceStale?: boolean;
  pricePerUnit?: number | null;
  totalPrice?: number | null;
  validityDate?: string | null;
  naoAplicaValidade?: boolean;
  /** Embalagem informada no momento da compra (ex: "pacote", "caixa") */
  packLabel?: string | null;
  /** Rendimento por embalagem em unidade de estoque (ex: 5 para "5 kg") */
  packSize?: number | null;
  /** Unidade do rendimento (ex: "Kg", "g", "Un") — usa o tipo Unit */
  packUnit?: string | null;
  /** Destino ao finalizar a compra: stock (Estoque), freezer (Congelados) ou beverage (Adega) */
  destination?: PurchaseDestination;
  /** Desconto aplicado ao item em R$ */
  discount?: number | null;
}

export type InventoryTab = "stock" | "list" | "settings";
export type StockFilter = "low" | "out" | "expiring" | "archived";
