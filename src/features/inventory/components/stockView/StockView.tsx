import type { ReactElement } from "react";
import { useMemo, useState, useEffect } from "react";
import { Button } from "../../../../components/Button/Button";
import { Drawer } from "../../../../components/Drawer/Drawer";
import { ArchiveIcon } from "../../../../components/Icons/ArchiveIcon";
import { Input } from "../../../../components/Input/Input";
import type { InventoryCategory, InventoryProduct, StockFilter } from "../../types";
import {
  countStockAlerts,
  isStockItemExpiring,
  isStockLow,
  isStockOut,
  type ExpiryAlertWindow,
} from "../../../../utils/stockStatus";
import type { PriceAlarm } from "../../../../services/priceAlarmService";
import { ArchiveConfirmModal } from "../archiveConfirmModal/ArchiveConfirmModal";
import { CategorySection } from "../categorySection/CategorySection";
import { ConsumptionHistoryDrawer } from "../consumptionHistory/ConsumptionHistoryDrawer";
import { RegisterLossDrawer, type LossTargetItem } from "../loss/RegisterLossDrawer";
import { ProductCard } from "../productCard/ProductCard";
import { ProductFormModal } from "../productFormModal/ProductFormModal";
import { MergeByBrandModal } from "../mergeAssistant/MergeByBrandModal";
import { findDuplicateStockClusters } from "../../../../domain/stockDuplicateDetection";
import type {
  MergeStockItemsInput,
  MergeStockItemsResult,
  RegisterStockLossResult,
  StockLotRecord,
} from "../../../../lib/webData";
import { useAuthStore } from "../../../../stores/authStore";
import { useBulkStore } from "../../../../stores/bulkStore";
import { useExpiryAlertStore } from "../../../../stores/expiryAlertStore";
import { useGroupStore } from "../../../../stores/groupStore";
import { useRecipeStore } from "../../../../stores/recipeStore";
import { RecipesEntryBanner } from "../../../recipes/components/RecipesEntryBanner";
import { XOutlined, DeleteOutlined, MergeCellsOutlined, WarningOutlined } from "@ant-design/icons";

interface StockViewProps {
  products: InventoryProduct[];
  archivedProducts?: InventoryProduct[];
  categories: InventoryCategory[];
  search: string;
  filters: StockFilter[];
  onSearchChange: (value: string) => void;
  onToggleFilter: (value: StockFilter) => void;
  onClearFilters: () => void;
  onAddProduct: (product: Omit<InventoryProduct, "id">) => void;
  onUpdateProduct: (id: string, product: Omit<InventoryProduct, "id">) => void;
  onRemoveProduct: (id: string) => void;
  onArchiveProduct?: (id: string) => Promise<void> | void;
  onRestoreProduct?: (id: string) => Promise<void> | void;
  onConsumeProduct?: (product: InventoryProduct, portions?: number) => void;
  onConsumeLot?: (product: InventoryProduct, lot: StockLotRecord, amount: number) => void;
  onMergeDuplicates?: (input: MergeStockItemsInput) => Promise<MergeStockItemsResult>;
  onAddToShoppingList: (product: InventoryProduct) => void;
  onAddCategory: (name: string) => string;
  onBulkUpdateValidity?: (
    itemIds: string[],
    validityDate: string | null,
    naoAplica: boolean,
  ) => Promise<void>;
  onBulkArchive?: (itemIds: string[]) => Promise<void>;
  onBulkRemove?: (itemIds: string[]) => Promise<void>;
  onLossRegistered?: (result: RegisterStockLossResult, addedToListCount: number) => void;
  groupId?: string | null;
  scannedProductId?: string | null;
  onClearScannedProduct?: () => void;
  priceAlarms?: PriceAlarm[];
  onConfigureAlarm?: (product: InventoryProduct) => void;
  onOpenPriceAlarms?: () => void;
  onOpenRecipes?: () => void;
  triggeredAlarmsCount?: number;
  expiryAlertWindow?: Partial<ExpiryAlertWindow>;
}

/**
 * Main container for the Inventory/Stock feature.
 *
 * Features:
 * - Real-time product search and status filtering (All, Low, Out)
 * - Categorized product display with expandable sections
 * - "Pending Validity" priority section for items missing expiry dates
 * - Quick consumption actions and custom portion drawer
 * - Product creation and editing (via ProductFormModal)
 * - Direct "Add to Shopping List" integration
 * - Consumption history visualization
 *
 * @param props.products - List of inventory products
 * @param props.categories - List of categories for grouping
 * @param props.search - Current search query
 * @param props.filters - Active status filters
 * @param props.onSearchChange - Handler for search input
 * @param props.onToggleFilter - Handler for status filters
 * @param props.onClearFilters - Handler to reset filters
 * @param props.onAddProduct - Handler for new product persistence
 * @param props.onUpdateProduct - Handler for product updates
 * @param props.onRemoveProduct - Handler for product deletion
 * @param props.onConsumeProduct - Handler for item consumption
 * @param props.onAddToShoppingList - Handler to add item to shopping list
 */
export const StockView = ({
  products,
  archivedProducts = [],
  categories,
  search,
  filters,
  onSearchChange,
  onToggleFilter,
  onClearFilters,
  onAddProduct,
  onUpdateProduct,
  onRemoveProduct,
  onArchiveProduct,
  onRestoreProduct,
  onConsumeProduct = () => undefined,
  onConsumeLot,
  onMergeDuplicates,
  onAddToShoppingList,
  onAddCategory,
  onBulkUpdateValidity,
  onBulkArchive,
  onBulkRemove,
  onLossRegistered,
  groupId: groupIdProp,
  scannedProductId,
  onClearScannedProduct,
  priceAlarms = [],
  onConfigureAlarm,
  onOpenRecipes,
  expiryAlertWindow,
}: StockViewProps): ReactElement => {
  const [openForm, setOpenForm] = useState<boolean>(false);
  const [editingProduct, setEditingProduct] = useState<InventoryProduct | null>(null);
  const [pendingProduct, setPendingProduct] = useState<InventoryProduct | null>(null);
  const [pendingValidityDate, setPendingValidityDate] = useState<string>("");
  const [consumingProduct, setConsumingProduct] = useState<InventoryProduct | null>(null);
  const [customPortionCount, setCustomPortionCount] = useState<string>("1");
  const [historyProduct, setHistoryProduct] = useState<InventoryProduct | null>(null);
  const [mergeAssistantOpen, setMergeAssistantOpen] = useState<boolean>(false);

  const { isBulkMode, selectedItems, scope, exitBulkMode } = useBulkStore();
  // Only render inventory bulk UI when scope matches; prevents UI bleed if shopping list bulk-mode is active.
  const inventoryBulk = isBulkMode && scope === "inventory";
  const [bulkDateDrawerOpen, setBulkDateDrawerOpen] = useState(false);
  const [bulkWarningOpen, setBulkWarningOpen] = useState(false);
  const [bulkValidityDate, setBulkValidityDate] = useState("");
  const [bulkLossDrawerOpen, setBulkLossDrawerOpen] = useState(false);
  const [bulkArchiveConfirmOpen, setBulkArchiveConfirmOpen] = useState(false);

  const storeGroupId = useGroupStore((state) => state.groupId);
  const userId = useAuthStore((state) => state.userId);
  const storeAlertDays = useExpiryAlertStore((state) => state.expiryAlertDays);
  const storeAlertHours = useExpiryAlertStore((state) => state.expiryAlertHours);
  const resolvedAlertWindow = useMemo<ExpiryAlertWindow>(
    () => ({
      days: expiryAlertWindow?.days ?? storeAlertDays,
      hours:
        expiryAlertWindow?.hours !== undefined
          ? expiryAlertWindow.hours
          : storeAlertHours,
    }),
    [expiryAlertWindow, storeAlertDays, storeAlertHours],
  );
  const activeGroupId = groupIdProp ?? storeGroupId;
  const cachedRecipes = useRecipeStore((state) => state.recipes);
  const [overwriteConflictMode, setOverwriteConflictMode] = useState<
    "only_missing" | "overwrite_all"
  >("only_missing");

  useEffect(() => {
    if (scannedProductId) {
      const product = products.find((p) => p.id === scannedProductId);
      if (product) {
        setEditingProduct(product);
        setOpenForm(true);
      }
      onClearScannedProduct?.();
    }
  }, [scannedProductId, products, onClearScannedProduct]);

  const hasFilters = filters.length > 0;
  const isArchivedFilter = filters.includes("archived");

  useEffect(() => {
    if (isArchivedFilter && inventoryBulk) {
      exitBulkMode();
    }
  }, [isArchivedFilter, inventoryBulk, exitBulkMode]);

  const filteredArchivedProducts = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return archivedProducts.filter((product) => {
      return (
        normalizedSearch.length === 0 ||
        product.name.toLowerCase().includes(normalizedSearch)
      );
    });
  }, [archivedProducts, search]);

  const pendingProducts = useMemo(() => {
    const pending = products.filter((product) => product.needsValidity);
    if (!hasFilters) return pending;
    return pending.filter((product) => {
      const isLow = isStockLow(product.quantity, product.minStock);
      const isOut = isStockOut(product.quantity);
      const isExpiring = isStockItemExpiring(product, resolvedAlertWindow);
      return (
        (filters.includes("low") && isLow) ||
        (filters.includes("out") && isOut) ||
        (filters.includes("expiring") && isExpiring)
      );
    });
  }, [products, hasFilters, filters, resolvedAlertWindow]);

  const filteredProducts = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return products.filter((product) => {
      if (product.needsValidity) {
        return false;
      }

      const matchesName = product.name.toLowerCase().includes(normalizedSearch);
      const matchesBrand = (product.lots ?? []).some(
        (lot) =>
          (lot.marca ?? "").toLowerCase().includes(normalizedSearch) ||
          (lot.nome_original ?? "").toLowerCase().includes(normalizedSearch),
      );
      const matchesSearch = normalizedSearch.length === 0 || matchesName || matchesBrand;
      const isLow = isStockLow(product.quantity, product.minStock);
      const isOut = isStockOut(product.quantity);
      const isExpiring = isStockItemExpiring(product, resolvedAlertWindow);
      const matchesFilter =
        !hasFilters ||
        (filters.includes("low") && isLow) ||
        (filters.includes("out") && isOut) ||
        (filters.includes("expiring") && isExpiring);

      return matchesSearch && matchesFilter;
    });
  }, [filters, hasFilters, products, search, resolvedAlertWindow]);

  const groupedProducts = useMemo(() => {
    const grouped = new Map<string, InventoryProduct[]>();

    categories
      .slice()
      .sort((first, second) => first.order - second.order)
      .forEach((category) => {
        const categoryProducts = filteredProducts.filter(
          (product) => product.categoryId === category.id,
        );
        if (categoryProducts.length > 0) {
          grouped.set(category.id, categoryProducts);
        }
      });

    return grouped;
  }, [categories, filteredProducts]);

  const pendingGroupedProducts = useMemo(() => {
    const grouped = new Map<string, InventoryProduct[]>();

    categories
      .slice()
      .sort((first, second) => first.order - second.order)
      .forEach((category) => {
        const categoryProducts = pendingProducts.filter(
          (product) => product.categoryId === category.id,
        );

        if (categoryProducts.length > 0) {
          grouped.set(category.id, categoryProducts);
        }
      });

    return grouped;
  }, [categories, pendingProducts]);

  const { lowCount: lowStockCount, outCount: outOfStockCount } = useMemo(
    () => countStockAlerts(products),
    [products],
  );
  const duplicateClusters = useMemo(
    () =>
      findDuplicateStockClusters(
        products.map((p) => ({
          id: p.id,
          nome: p.name,
          quantidade: p.quantity,
          unidade: p.unit ?? "Un",
          packSize: p.packSize ?? null,
          packLabel: p.packLabel ?? null,
          lots: p.lots ?? [],
        })),
      ),
    [products],
  );
  const expiringCount = useMemo(
    () => products.filter((product) => isStockItemExpiring(product, resolvedAlertWindow)).length,
    [products, resolvedAlertWindow],
  );
  const activeIngredientCount = useMemo(
    () => products.filter((product) => product.quantity > 0).length,
    [products],
  );
  const recipesBannerSubtitle = useMemo(() => {
    if (cachedRecipes.length > 0) {
      const expiringMatches = cachedRecipes.filter((r) => r.usesExpiringIngredient).length;
      const expiringSuffix =
        expiringMatches > 0
          ? ` ${expiringMatches} ${expiringMatches === 1 ? "usa item" : "usam itens"} vencendo.`
          : "";
      return `${cachedRecipes.length} ${
        cachedRecipes.length === 1 ? "receita" : "receitas"
      } com o que você tem.${expiringSuffix}`;
    }
    if (activeIngredientCount > 0) {
      const expiringSuffix =
        expiringCount > 0
          ? ` ${expiringCount} ${expiringCount === 1 ? "vence" : "vencem"} em breve.`
          : "";
      return `Descubra receitas com os ${activeIngredientCount} ${
        activeIngredientCount === 1 ? "item" : "itens"
      } do estoque.${expiringSuffix}`;
    }
    return "Adicione itens ao estoque para receber sugestões de receitas.";
  }, [cachedRecipes, activeIngredientCount, expiringCount]);

  const selectedProductsDetails = useMemo(() => {
    return products.filter((p) => selectedItems.includes(p.id));
  }, [products, selectedItems]);

  const lossTargetItems = useMemo<LossTargetItem[]>(() => {
    return selectedProductsDetails.map((p) => ({
      id: p.id,
      name: p.name,
      quantity: p.quantity,
      unit: p.unit ?? "un",
      portionSize: p.portionSize,
    }));
  }, [selectedProductsDetails]);

  // Resolve category name from categoryId (UUID) via categories lookup.
  // Necessary because product.categoryId is a UUID, not a human-readable name.
  const getCategoryName = (categoryId?: string | null): string | null => {
    if (!categoryId) return null;
    const category = categories.find((c) => c.id === categoryId);
    return category?.name ?? null;
  };

  const isCleaningSuggested = useMemo(() => {
    if (selectedProductsDetails.length === 0) return false;
    // Spec: "Limpeza" only (not Higiene) - >= 80% threshold injects "Recomendado".
    const cleaningCount = selectedProductsDetails.filter((p) => {
      const name = getCategoryName(p.categoryId)?.toLowerCase() ?? "";
      return /\blimpeza\b/.test(name);
    }).length;
    return cleaningCount / selectedProductsDetails.length >= 0.8;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProductsDetails, categories]);

  const isIncompatibleCategories = useMemo(() => {
    if (selectedProductsDetails.length === 0) return false;
    const isFood = (name: string) =>
      /hortifruti|carnes|latic|graos|grãos|bebidas|padaria|comida|aliment/i.test(name);
    const isCleaning = (name: string) => /limpeza|higiene/i.test(name);
    const names = selectedProductsDetails
      .map((p) => getCategoryName(p.categoryId)?.toLowerCase() ?? "")
      .filter((n) => n.length > 0);
    const hasFood = names.some(isFood);
    const hasCleaning = names.some(isCleaning);
    return hasFood && hasCleaning;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProductsDetails, categories]);

  const existingDatesCount = selectedProductsDetails.filter((p) => p.validityDate).length;
  const missingDatesCount = selectedProductsDetails.length - existingDatesCount;

  const handleBulkSetDateClick = () => {
    if (existingDatesCount > 0) {
      setOverwriteConflictMode("only_missing");
      setBulkWarningOpen(true);
    } else {
      setBulkDateDrawerOpen(true);
    }
  };

  const handleBulkSetDate = () => {
    if (!bulkValidityDate) return;
    let finalItems = selectedItems;
    if (existingDatesCount > 0 && overwriteConflictMode === "only_missing") {
      finalItems = selectedProductsDetails.filter((p) => !p.validityDate).map((p) => p.id);
    }
    if (finalItems.length === 0) {
      setBulkDateDrawerOpen(false);
      setBulkValidityDate("");
      exitBulkMode();
      return;
    }
    onBulkUpdateValidity?.(finalItems, bulkValidityDate, false)
      .then(() => {
        setBulkDateDrawerOpen(false);
        setBulkValidityDate("");
        exitBulkMode();
      })
      .catch((err) => {
        console.error("Falha ao atualizar validade em lote:", err);
      });
  };

  const handleBulkNaoAplica = () => {
    onBulkUpdateValidity?.(selectedItems, null, true)
      .then(() => {
        exitBulkMode();
      })
      .catch((err) => {
        console.error("Falha ao marcar itens como não perecíveis:", err);
      });
  };

  const handleBulkRemove = () => {
    if (selectedItems.length === 0) return;
    if (
      window.confirm(
        `Tem certeza que deseja remover ${selectedItems.length} item(ns) permanentemente?`,
      )
    ) {
      void (onBulkRemove?.(selectedItems) ?? Promise.resolve())
        .then(() => {
          exitBulkMode();
        })
        .catch((err) => {
          console.error("Falha ao remover itens em lote:", err);
        });
    }
  };

  return (
    <div className="flex flex-col h-full max-w-6xl mx-auto w-full">
      <div className="px-4 py-3 border-b border-base-300 bg-base-100 space-y-3 md:sticky md:top-0 z-10">
        {inventoryBulk ? (
          <div className="flex items-center justify-between gap-3 h-10">
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={exitBulkMode}
                className="p-0 w-8 h-8 min-h-8"
                aria-label="Sair do modo de seleção"
              >
                <XOutlined />
              </Button>
              <h2 className="text-base font-semibold">{selectedItems.length} selecionados</h2>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h1 className="text-base font-semibold" data-testid="stock-heading">Estoque</h1>
                <p className="text-xs text-base-content/60">
                  {lowStockCount} {lowStockCount === 1 ? "baixo" : "baixos"} · {outOfStockCount}{" "}
                  {outOfStockCount === 1 ? "zerado" : "zerados"}
                  {expiringCount > 0 ? ` · ${expiringCount} vencendo` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {duplicateClusters.length > 0 && onMergeDuplicates && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="min-h-11 sm:min-h-9 border border-primary/40 text-primary hover:bg-primary/10 gap-1.5"
                    onClick={() => setMergeAssistantOpen(true)}
                    data-testid="open-merge-assistant-button"
                  >
                    <MergeCellsOutlined aria-hidden="true" />
                    <span className="sm:hidden">{`Unificar (${duplicateClusters.length})`}</span>
                    <span className="hidden sm:inline">{`Unificar marcas (${duplicateClusters.length})`}</span>
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  className="min-h-11 sm:min-h-9"
                  onClick={() => setOpenForm(true)}
                  data-testid="add-product-button"
                >
                  Novo produto
                </Button>
              </div>
            </div>

            {!isArchivedFilter && onOpenRecipes && (
              <RecipesEntryBanner
                source="stock"
                title="O que cozinhar hoje?"
                subtitle={recipesBannerSubtitle}
                onOpenRecipes={onOpenRecipes}
                testId="stock-recipes-cta"
                buttonTestId="stock-recipes-cta-button"
              />
            )}

            <div className="flex gap-2">
              <Input
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Buscar produto ou marca..."
                data-testid="stock-search"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant={hasFilters ? "ghost" : "primary"}
                size="sm"
                className={`rounded-full min-h-11 sm:min-h-8 px-3.5 ${hasFilters ? "border border-base-300" : ""}`}
                onClick={onClearFilters}
                data-testid="filter-all"
              >
                Todos
              </Button>
              <Button
                variant={filters.includes("low") ? "primary" : "ghost"}
                size="sm"
                className={`rounded-full min-h-11 sm:min-h-8 px-3.5 ${filters.includes("low") ? "" : "border border-base-300"}`}
                onClick={() => onToggleFilter("low")}
                data-testid="filter-low"
              >
                Baixos
              </Button>
              <Button
                variant={filters.includes("out") ? "primary" : "ghost"}
                size="sm"
                className={`rounded-full min-h-11 sm:min-h-8 px-3.5 ${filters.includes("out") ? "" : "border border-base-300"}`}
                onClick={() => onToggleFilter("out")}
                data-testid="filter-out"
              >
                Zerados
              </Button>
              <Button
                variant={filters.includes("expiring") ? "primary" : "ghost"}
                size="sm"
                className={`rounded-full min-h-11 sm:min-h-8 px-3.5 ${filters.includes("expiring") ? "" : "border border-base-300"}`}
                onClick={() => onToggleFilter("expiring")}
                data-testid="filter-expiring"
              >
                Vencendo{expiringCount > 0 ? ` (${expiringCount})` : ""}
              </Button>
              {archivedProducts.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className={`rounded-full min-h-11 sm:min-h-8 px-3.5 gap-1.5 ${
                    isArchivedFilter
                      ? "archive-chip border font-semibold"
                      : "border border-base-300"
                  }`}
                  onClick={() => onToggleFilter("archived")}
                  data-testid="filter-archived"
                  aria-pressed={isArchivedFilter}
                >
                  <ArchiveIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>Arquivados ({archivedProducts.length})</span>
                </Button>
              )}
            </div>
          </>
        )}
      </div>
      <div
        className="flex-1 overflow-y-auto p-2 sm:p-4 space-y-3 pb-40 max-w-6xl mx-auto w-full"
        data-testid="stock-items-container"
      >
        {isArchivedFilter ? (
          <>
            <div
              className="px-3.5 py-2.5 rounded-lg border archive-surface text-xs sm:text-sm font-medium flex items-center justify-between gap-2"
              data-testid="archived-filter-banner"
            >
              <span>
                {filteredArchivedProducts.length}{" "}
                {filteredArchivedProducts.length === 1 ? "item arquivado" : "itens arquivados"} ·
                Filtro ativo
              </span>
            </div>

            {filteredArchivedProducts.length === 0 ? (
              <div className="text-center text-sm text-base-content/60 py-12">
                Nenhum item arquivado encontrado.
              </div>
            ) : (
              <div
                className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3"
                data-testid="archived-products-grid"
              >
                {filteredArchivedProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    onEdit={() => undefined}
                    onAddToList={onAddToShoppingList}
                    onRemove={onRemoveProduct}
                    onRestore={
                      onRestoreProduct
                        ? (target) => onRestoreProduct(target.id)
                        : undefined
                    }
                    onViewHistory={(target) => setHistoryProduct(target)}
                  />
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            {pendingGroupedProducts.size > 0 && (
              <CategorySection
                name="Pendentes de Validade"
                products={pendingProducts}
                onEdit={(product) => {
                  setEditingProduct(product);
                  setOpenForm(true);
                }}
                onAddToList={onAddToShoppingList}
                onRemove={onRemoveProduct}
                onArchive={
                  onArchiveProduct ? (product) => onArchiveProduct(product.id) : undefined
                }
                onConsume={(product) => onConsumeProduct(product, 1)}
                onConsumeLot={onConsumeLot}
                onOpenCustomConsume={(product) => {
                  setConsumingProduct(product);
                  setCustomPortionCount("1");
                }}
                onCardClick={(product) => {
                  setPendingProduct(product);
                  setPendingValidityDate(product.validityDate ?? "");
                }}
                onViewHistory={(product) => setHistoryProduct(product)}
                priceAlarms={priceAlarms}
                onConfigureAlarm={onConfigureAlarm}
                expiryAlertWindow={resolvedAlertWindow}
              />
            )}

            {groupedProducts.size === 0 ? (
              <div className="text-center text-sm text-base-content/60 py-12">
                Nenhum produto encontrado.
              </div>
            ) : (
              Array.from(groupedProducts.entries()).map(([categoryId, categoryProducts]) => {
                const category = categories.find((entry) => entry.id === categoryId);

                if (!category) {
                  return null;
                }

                return (
                  <CategorySection
                    key={categoryId}
                    name={category.name}
                    products={categoryProducts}
                    onEdit={(product) => {
                      setEditingProduct(product);
                      setOpenForm(true);
                    }}
                    onAddToList={onAddToShoppingList}
                    onRemove={onRemoveProduct}
                    onArchive={
                      onArchiveProduct ? (product) => onArchiveProduct(product.id) : undefined
                    }
                    onConsume={(product) => onConsumeProduct(product, 1)}
                    onConsumeLot={onConsumeLot}
                    onOpenCustomConsume={(product) => {
                      setConsumingProduct(product);
                      setCustomPortionCount("1");
                    }}
                    onCardClick={(product) => {
                      setEditingProduct(product);
                      setOpenForm(true);
                    }}
                    onViewHistory={(product) => setHistoryProduct(product)}
                    priceAlarms={priceAlarms}
                    onConfigureAlarm={onConfigureAlarm}
                    expiryAlertWindow={resolvedAlertWindow}
                  />
                );
              })
            )}
          </>
        )}
      </div>
      {pendingProduct && (
        <Drawer
          open={Boolean(pendingProduct)}
          onClose={() => setPendingProduct(null)}
          title="Data de validade"
          subtitle={pendingProduct.name}
        >
          <div className="space-y-4">
            <div>
              <Input
                type="date"
                label="Data de validade"
                value={pendingValidityDate}
                onChange={(event) => setPendingValidityDate(event.target.value)}
              />
              <p className="text-xs text-base-content/60 mt-1">
                Assim que salvar, o item sai da área de pendentes e volta para a ordenação normal.
              </p>
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                className="flex-1"
                onClick={() => setPendingProduct(null)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="primary"
                className="flex-1"
                onClick={() => {
                  if (!pendingProduct || !pendingValidityDate.trim()) {
                    return;
                  }

                  onUpdateProduct(pendingProduct.id, {
                    ...pendingProduct,
                    validityDate: pendingValidityDate,
                    needsValidity: false,
                  });
                  setPendingProduct(null);
                  setPendingValidityDate("");
                }}
              >
                Salvar validade
              </Button>
            </div>
          </div>
        </Drawer>
      )}
      {consumingProduct && (
        <Drawer
          open={Boolean(consumingProduct)}
          onClose={() => setConsumingProduct(null)}
          title="Consumo customizado"
          subtitle={consumingProduct.name}
        >
          <div className="space-y-4">
            <div>
              <Input
                type="number"
                min="0.1"
                step="0.1"
                label="Quantidade em porções"
                value={customPortionCount}
                onChange={(event) => setCustomPortionCount(event.target.value)}
              />
              <p className="text-xs text-base-content/60 mt-1">
                1 porção = {consumingProduct.portionSize ?? 1} {consumingProduct.unit ?? "Un"}
              </p>
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                className="flex-1"
                onClick={() => setConsumingProduct(null)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="primary"
                className="flex-1"
                onClick={() => {
                  if (!consumingProduct) {
                    return;
                  }

                  const portions = Number.parseFloat(customPortionCount);
                  if (!Number.isFinite(portions) || portions <= 0) {
                    return;
                  }

                  onConsumeProduct(consumingProduct, portions);
                  setConsumingProduct(null);
                  setCustomPortionCount("1");
                }}
              >
                Consumir
              </Button>
            </div>
          </div>
        </Drawer>
      )}
      <ProductFormModal
        key={`${editingProduct?.id ?? "new"}-${openForm ? "open" : "closed"}`}
        open={openForm}
        product={editingProduct}
        categories={categories}
        onClose={() => {
          setOpenForm(false);
          setEditingProduct(null);
        }}
        onSave={(product, productId) => {
          if (productId) {
            onUpdateProduct(productId, product);
            return;
          }

          onAddProduct(product);
        }}
        onAddCategory={onAddCategory}
        onArchive={onArchiveProduct}
        onRestore={onRestoreProduct}
        expiryAlertWindow={resolvedAlertWindow}
      />
      {historyProduct && (
        <ConsumptionHistoryDrawer
          open={Boolean(historyProduct)}
          onClose={() => setHistoryProduct(null)}
          stockItemId={historyProduct.id}
          productName={historyProduct.name}
        />
      )}
      {mergeAssistantOpen && onMergeDuplicates && (
        <MergeByBrandModal
          open={mergeAssistantOpen}
          onClose={() => setMergeAssistantOpen(false)}
          clusters={duplicateClusters}
          onMergeCluster={onMergeDuplicates}
        />
      )}
      {inventoryBulk && (
        <div
          className="fixed bottom-0 left-0 right-0 px-4 py-3 bg-base-100 border-t border-base-300 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)] z-50 animate-slide-up"
          data-testid="bulk-action-bar"
        >
          <div className="max-w-md mx-auto space-y-2">
            <p className="text-xs font-medium text-base-content/70">
              {selectedItems.length} {selectedItems.length === 1 ? "item selecionado" : "itens selecionados"}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="primary"
                className="w-full min-h-11"
                onClick={handleBulkSetDateClick}
                disabled={selectedItems.length === 0}
                data-testid="bulk-set-validity-btn"
              >
                Definir Validade
              </Button>
              <div className="relative group">
                <Button
                  variant="secondary"
                  className="w-full min-h-11 relative"
                  onClick={handleBulkNaoAplica}
                  disabled={selectedItems.length === 0 || isIncompatibleCategories}
                  data-testid="bulk-nao-aplica-btn"
                >
                  Não se aplica
                  {isCleaningSuggested && !isIncompatibleCategories && (
                    <span className="absolute -top-2 -right-2 bg-info text-info-content text-[10px] font-bold px-1.5 py-0.5 rounded-full shadow-sm animate-pulse">
                      Recomendado
                    </span>
                  )}
                </Button>
                {isIncompatibleCategories && (
                  <div className="absolute bottom-full mb-2 hidden group-hover:block w-48 p-2 bg-base-300 text-xs rounded shadow-lg text-center left-1/2 -translate-x-1/2">
                    Selecione apenas itens do mesmo tipo (ex: só limpeza ou só alimentos).
                  </div>
                )}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              <Button
                variant="ghost"
                className="w-full min-h-11 px-2 border border-base-300 bg-base-200/70 text-base-content hover:bg-base-300 font-medium gap-1 text-xs sm:text-sm whitespace-nowrap"
                onClick={() => setBulkLossDrawerOpen(true)}
                disabled={selectedItems.length === 0 || !activeGroupId}
                data-testid="bulk-register-loss-btn"
              >
                <WarningOutlined />
                <span>Reg. Perda</span>
              </Button>
              <Button
                variant="ghost"
                className="w-full min-h-11 px-2 border archive-chip font-semibold gap-1 text-xs sm:text-sm whitespace-nowrap"
                onClick={() => setBulkArchiveConfirmOpen(true)}
                disabled={selectedItems.length === 0 || !onBulkArchive}
                data-testid="bulk-archive-btn"
              >
                <ArchiveIcon className="w-4 h-4 shrink-0" />
                <span>Arquivar ({selectedItems.length})</span>
              </Button>
              <Button
                variant="ghost"
                className="w-full min-h-11 px-2 border border-error/30 bg-error/5 text-error hover:bg-error hover:text-error-content gap-1 text-xs sm:text-sm whitespace-nowrap"
                onClick={handleBulkRemove}
                disabled={selectedItems.length === 0}
                aria-label="Remover selecionados"
                data-testid="bulk-remove-btn"
              >
                <DeleteOutlined />
                <span>Excluir</span>
              </Button>
            </div>
          </div>
        </div>
      )}
      {bulkArchiveConfirmOpen && onBulkArchive && (
        <ArchiveConfirmModal
          open={bulkArchiveConfirmOpen}
          onClose={() => setBulkArchiveConfirmOpen(false)}
          count={selectedItems.length}
          itemName={selectedProductsDetails[0]?.name}
          onConfirm={async () => {
            await onBulkArchive(selectedItems);
            exitBulkMode();
          }}
        />
      )}
      {activeGroupId && (
        <RegisterLossDrawer
          open={bulkLossDrawerOpen}
          onClose={() => setBulkLossDrawerOpen(false)}
          groupId={activeGroupId}
          items={lossTargetItems}
          createdBy={userId}
          onSuccess={(result, addedToListCount) => {
            exitBulkMode();
            onLossRegistered?.(result, addedToListCount);
          }}
        />
      )}
      {bulkDateDrawerOpen && (
        <Drawer
          open={bulkDateDrawerOpen}
          onClose={() => setBulkDateDrawerOpen(false)}
          title="Definir Validade"
          subtitle={`${selectedItems.length} itens selecionados`}
        >
          <div className="space-y-4">
            <Input
              type="date"
              label="Data de validade"
              value={bulkValidityDate}
              onChange={(e) => setBulkValidityDate(e.target.value)}
            />
            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                className="flex-1"
                onClick={() => setBulkDateDrawerOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="primary"
                className="flex-1"
                onClick={handleBulkSetDate}
                disabled={!bulkValidityDate}
              >
                Salvar validade
              </Button>
            </div>
          </div>
        </Drawer>
      )}
      {bulkWarningOpen && (
        <Drawer
          open={bulkWarningOpen}
          onClose={() => setBulkWarningOpen(false)}
          title="Atenção"
          subtitle="Itens com validade"
        >
          <div className="space-y-4">
            <p className="text-sm text-base-content/80">
              {existingDatesCount}{" "}
              {existingDatesCount === 1 ? "item já possui" : "itens já possuem"} uma data de
              validade definida.
            </p>
            <div className="flex flex-col gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="overwriteConflictMode"
                  className="radio radio-primary radio-sm"
                  checked={overwriteConflictMode === "only_missing"}
                  onChange={() => setOverwriteConflictMode("only_missing")}
                />
                <span className="text-sm">Aplicar apenas aos {missingDatesCount} sem data</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="overwriteConflictMode"
                  className="radio radio-primary radio-sm"
                  checked={overwriteConflictMode === "overwrite_all"}
                  onChange={() => setOverwriteConflictMode("overwrite_all")}
                />
                <span className="text-sm">
                  Substituir para todos os {selectedProductsDetails.length} itens
                </span>
              </label>
            </div>
            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                className="flex-1"
                onClick={() => setBulkWarningOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="primary"
                className="flex-1"
                onClick={() => {
                  setBulkWarningOpen(false);
                  setBulkDateDrawerOpen(true);
                }}
              >
                Continuar
              </Button>
            </div>
          </div>
        </Drawer>
      )}
    </div>
  );
};
