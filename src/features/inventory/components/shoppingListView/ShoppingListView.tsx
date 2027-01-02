import type { ReactElement } from "react";
import { useMemo, useState } from "react";
import { Badge } from "../../../../components/Badge/Badge";
import { Button } from "../../../../components/Button/Button";
import { Drawer } from "../../../../components/Drawer/Drawer";
import { Input } from "../../../../components/Input/Input";
import { Label } from "../../../../components/Label/Label";
import { Select } from "../../../../components/Select/Select";
import { useBulkStore } from "../../../../stores/bulkStore";
import {
  findMatchingAlarmForItem,
  type PriceAlarm,
} from "../../../../services/priceAlarmService";
import type { PurchaseDestination } from "../../../../domain/purchaseDestination";
import type { InventoryProduct, InventoryShoppingListItem } from "../../types";
import { ShoppingListItem } from "../shoppingListItem/ShoppingListItem";
import { toUnit, type Unit } from "../../../../types/inventory.types";
import { parseQuickShoppingInput } from "../../../../domain/quickShoppingParser";
import { formatCompactUnit } from "../../../../domain/packEquivalence";
import { formatBrl, formatDecimalPtBr } from "../../../../utils/formatters";
import { CameraOutlined, DeleteOutlined, MoreOutlined, TagOutlined, XOutlined } from "@ant-design/icons";

interface SmartShoppingDraft {
  name: string;
  brand?: string | null;
  quantity: number;
  price: number | null;
  hasQuantity: boolean;
  unit: Unit;
  category: string;
  /** Pack size parsed from '2x5kg' format (e.g., 5) */
  packSize: number | null;
  /** Pack unit parsed from '2x5kg' format (e.g., 'Kg') */
  packUnit: Unit | null;
  urgente: boolean;
}

interface ShoppingListViewProps {
  products: InventoryProduct[];
  shoppingList: InventoryShoppingListItem[];
  checkedCount: number;
  uncheckedCount: number;
  finalizing?: boolean;
  finalizeDisabled?: boolean;
  onSmartAdd: (draft: SmartShoppingDraft) => void;
  onToggle: (id: string) => void;
  onToggleUrgent?: (id: string) => void;
  onRemove: (id: string) => void;
  onGenerateSmartList: () => void;
  onFinalizeShopping?: () => void;
  onUpdateItemPrice?: (id: string, value: number | null) => void;
  onUpdateItemUnitPrice?: (id: string, value: number | null) => void;
  onUpdateItemQuantity?: (id: string, value: number) => void;
  onUpdateItemUnit?: (id: string, unit: Unit) => void;
  onUpdateItemName?: (id: string, name: string) => void;
  onUpdateItemBrand?: (id: string, marca: string | null) => void;
  onUpdateItemDestination?: (id: string, destination: PurchaseDestination) => void;
  onUpdateValidityDate?: (id: string, date: string | null, naoAplica?: boolean) => void;
  onUpdatePackSize?: (
    id: string,
    packLabel: string | null,
    packSize: number | null,
    packUnit: string | null,
  ) => void;
  onBulkUpdateValidity?: (
    itemIds: string[],
    validityDate: string | null,
    naoAplica: boolean,
  ) => Promise<void>;
  onBulkRemove?: (itemIds: string[]) => Promise<void>;
  onOpenTendaQuotes?: () => void;
  onOpenImportModal?: () => void;
  onOpenNfceScan?: () => void;
  onViewHistory?: () => void;
  onScannerOpen?: () => void;
  canUseScanner?: boolean;
  smartInput: string;
  onSmartInputChange: (value: string) => void;
  priceAlarms?: PriceAlarm[];
  onConfigureAlarm?: (item: InventoryShoppingListItem, product: InventoryProduct) => void;
  onOpenPriceAlarms?: () => void;
  triggeredAlarmsCount?: number;
}

/**
 * Container component for the Shopping List feature.
 *
 * Features:
 * - Smart input parser (Name, Qty, Price) for fast entry
 * - Categorized list view with tabs
 * - Automatic "Smart List" generation based on low stock
 * - Total value calculation
 * - Receipt import modal integration
 * - Sticky header with list stats
 *
 * @param props.products - Full list of products (for name matching)
 * @param props.shoppingList - Items currently in the active list
 * @param props.checkedCount - Number of items already in cart
 * @param props.uncheckedCount - Number of items still pending
 * @param props.finalizing - Loading state for finalization
 * @param props.finalizeDisabled - Validation state for the finalize button
 * @param props.onSmartAdd - Handler for the smart input parser
 * @param props.onToggle - Handler for item purchased state
 * @param props.onRemove - Handler for item deletion
 * @param props.onGenerateSmartList - Handler for the smart list engine
 * @param props.onFinalizeShopping - Handler for list completion workflow
 */
export const ShoppingListView = ({
  products,
  shoppingList,
  checkedCount,
  uncheckedCount,
  finalizing = false,
  finalizeDisabled = false,
  onSmartAdd,
  onToggle,
  onToggleUrgent,
  onRemove,
  onGenerateSmartList,
  onFinalizeShopping,
  onUpdateItemPrice,
  onUpdateItemUnitPrice,
  onUpdateItemQuantity,
  onUpdateItemUnit,
  onUpdateItemName,
  onUpdateItemBrand,
  onUpdateItemDestination,
  onUpdateValidityDate,
  onUpdatePackSize,
  onBulkUpdateValidity,
  onBulkRemove,
  onOpenTendaQuotes,
  onOpenImportModal,
  onOpenNfceScan,
  onViewHistory,
  onScannerOpen,
  canUseScanner,
  smartInput,
  onSmartInputChange,
  priceAlarms = [],
  onConfigureAlarm,
}: ShoppingListViewProps): ReactElement => {
  // Bulk mode for shopping list (Spec Epic 1 + Epic 2). Mirrors the inventory action
  // bar but operates on shopping_list items via updateListItemValidityDate.
  const { isBulkMode, scope, selectedItems, exitBulkMode } = useBulkStore();
  const listBulk = isBulkMode && scope === "shopping_list";
  const [bulkDateOpen, setBulkDateOpen] = useState(false);
  const [bulkWarningOpen, setBulkWarningOpen] = useState(false);
  const [bulkValidityDate, setBulkValidityDate] = useState("");
  const [overwriteMode, setOverwriteMode] = useState<"only_missing" | "overwrite_all">(
    "only_missing",
  );
  const [selectedUnit, setSelectedUnit] = useState<Unit>("Un");
  const [smartBrand, setSmartBrand] = useState<string>("");
  const [selectedCategoryForDraft, setSelectedCategoryForDraft] = useState<string>("Outros");
  const [selectedCategory, setSelectedCategory] = useState<string>("Todos");
  const [urgentDraftToggle, setUrgentDraftToggle] = useState<boolean>(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState<boolean>(false);

  const categories = [
    "Todos",
    "🥦 Hortifruti",
    "🥩 Carnes",
    "🥛 Laticínios",
    "🧹 Limpeza",
    "🌾 Grãos",
    "🍪 Outros",
  ];

  const parsedDraft = useMemo<SmartShoppingDraft>(() => {
    const parsed = parseQuickShoppingInput(smartInput, selectedUnit);
    const resolvedUnit = parsed.packSize && selectedUnit === "Un" ? "pct" : selectedUnit;
    const trimmedBrand = smartBrand.trim();

    return {
      ...parsed,
      brand: trimmedBrand || null,
      unit: resolvedUnit,
      category: selectedCategoryForDraft,
      urgente: urgentDraftToggle || parsed.urgente,
    };
  }, [selectedCategoryForDraft, selectedUnit, smartBrand, smartInput, urgentDraftToggle]);

  const handleSmartSubmit = (): void => {
    if (!parsedDraft.name.trim()) {
      return;
    }

    onSmartAdd(parsedDraft);
    onSmartInputChange("");
    setSmartBrand("");
    setSelectedUnit("Un");
    setSelectedCategoryForDraft("Outros");
    setUrgentDraftToggle(false);
  };

  const handleSmartKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleSmartSubmit();
    }
  };

  const totalValue = useMemo(() => {
    return shoppingList.reduce((sum, item) => sum + (item.price || 0), 0);
  }, [shoppingList]);

  const checkedTotalValue = useMemo(() => {
    return shoppingList.reduce((sum, item) => sum + (item.checked ? item.price || 0 : 0), 0);
  }, [shoppingList]);

  const urgentPendingCount = useMemo(() => {
    return shoppingList.filter((item) => Boolean(item.urgente) && !item.checked).length;
  }, [shoppingList]);

  const filteredList = useMemo(() => {
    if (selectedCategory === "Todos") return shoppingList;
    if (selectedCategory === "Urgentes") {
      return shoppingList.filter((item) => Boolean(item.urgente) && !item.checked);
    }
    return shoppingList.filter((item) => {
      const product = products.find((p) => p.id === item.productId);
      const isOther = selectedCategory === "🍪 Outros";
      return product?.categoryId === selectedCategory || (isOther && !product?.categoryId);
    });
  }, [shoppingList, products, selectedCategory]);

  const urgentPendingItems = useMemo(
    () => filteredList.filter((item) => !item.checked && Boolean(item.urgente)),
    [filteredList],
  );

  const normalPendingItems = useMemo(
    () => filteredList.filter((item) => !item.checked && !item.urgente),
    [filteredList],
  );

  const checkedItems = useMemo(
    () => filteredList.filter((item) => item.checked),
    [filteredList],
  );

  const renderShoppingItem = (item: InventoryShoppingListItem): ReactElement | null => {
    const product = products.find((currentProduct) => currentProduct.id === item.productId);
    if (!product) {
      return null;
    }

    const matchingAlarm = findMatchingAlarmForItem(priceAlarms, {
      sourceType: "list",
      sourceItemId: item.id,
      itemName: product.name,
    });

    return (
      <ShoppingListItem
        key={item.id}
        item={item}
        product={product}
        onToggle={onToggle}
        onToggleUrgent={onToggleUrgent}
        onRemove={onRemove}
        onUpdatePrice={onUpdateItemPrice}
        onUpdateUnitPrice={onUpdateItemUnitPrice}
        onUpdateQuantity={onUpdateItemQuantity}
        onUpdateUnit={onUpdateItemUnit}
        onUpdateName={onUpdateItemName}
        onUpdateBrand={onUpdateItemBrand}
        onUpdateDestination={onUpdateItemDestination}
        onUpdateValidityDate={onUpdateValidityDate}
        onUpdatePackSize={onUpdatePackSize}
        priceAlarm={matchingAlarm}
        onConfigureAlarm={onConfigureAlarm}
      />
    );
  };

  // ----- Bulk action bar derivations -----
  const selectedListItems = useMemo(
    () => shoppingList.filter((item) => selectedItems.includes(item.id)),
    [shoppingList, selectedItems],
  );

  const existingDatesCount = selectedListItems.filter(
    (i) => i.validityDate || i.naoAplicaValidade,
  ).length;
  const missingDatesCount = selectedListItems.length - existingDatesCount;

  const selectedCategories = useMemo(() => {
    return selectedListItems
      .map((i) => {
        const product = products.find((p) => p.id === i.productId);
        return (product?.categoryId ?? "").toLowerCase();
      })
      .filter((c) => c.length > 0);
  }, [selectedListItems, products]);

  const isCleaningSuggested = useMemo(() => {
    if (selectedListItems.length === 0) return false;
    const cleaningCount = selectedCategories.filter((c) => /\blimpeza\b/.test(c)).length;
    return cleaningCount / selectedListItems.length >= 0.8;
  }, [selectedCategories, selectedListItems.length]);

  const isIncompatibleCategories = useMemo(() => {
    if (selectedListItems.length === 0) return false;
    const isFood = (c: string) =>
      /hortifruti|carnes|latic|graos|grãos|bebidas|padaria|comida|aliment/.test(c);
    const isCleaning = (c: string) => /limpeza|higiene/.test(c);
    return selectedCategories.some(isFood) && selectedCategories.some(isCleaning);
  }, [selectedCategories, selectedListItems.length]);

  const handleBulkSetDateClick = (): void => {
    if (existingDatesCount > 0) {
      setOverwriteMode("only_missing");
      setBulkWarningOpen(true);
    } else {
      setBulkDateOpen(true);
    }
  };

  const handleBulkSetDate = (): void => {
    if (!bulkValidityDate) return;
    let targetIds = selectedItems;
    if (existingDatesCount > 0 && overwriteMode === "only_missing") {
      targetIds = selectedListItems
        .filter((i) => !i.validityDate && !i.naoAplicaValidade)
        .map((i) => i.id);
    }
    if (targetIds.length === 0) {
      setBulkDateOpen(false);
      setBulkValidityDate("");
      exitBulkMode();
      return;
    }
    onBulkUpdateValidity?.(targetIds, bulkValidityDate, false)
      .then(() => {
        setBulkDateOpen(false);
        setBulkValidityDate("");
        exitBulkMode();
      })
      .catch((err) => {
        console.error("Falha ao atualizar validade em lote (lista):", err);
      });
  };

  const handleBulkNaoAplica = (): void => {
    onBulkUpdateValidity?.(selectedItems, null, true)
      .then(() => {
        exitBulkMode();
      })
      .catch((err) => {
        console.error("Falha ao marcar como não perecível (lista):", err);
      });
  };

  const handleBulkRemove = (): void => {
    if (selectedItems.length === 0) return;
    if (
      window.confirm(
        `Tem certeza que deseja remover ${selectedItems.length} item(ns) permanentemente da lista?`,
      )
    ) {
      onBulkRemove?.(selectedItems)
        .then(() => {
          exitBulkMode();
        })
        .catch((err) => {
          console.error("Falha ao remover itens em lote (lista):", err);
        });
    }
  };

  return (
    <div className="flex flex-col h-full max-w-6xl mx-auto w-full">
      <div className="px-4 py-3 border-b border-base-300 bg-base-100 sticky top-0 z-10 space-y-2.5 max-w-6xl mx-auto w-full">
        {listBulk && (
          <div className="flex items-center justify-between gap-3 h-10">
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={exitBulkMode}
                className="p-0 w-11 h-11 min-h-11 sm:w-8 sm:h-8 sm:min-h-8"
                aria-label="Cancelar seleção"
              >
                <XOutlined />
              </Button>
              <h2 className="text-base font-semibold">{selectedItems.length} selecionados</h2>
            </div>
          </div>
        )}
        {!listBulk && (
          <>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 md:gap-3">
              <div className="min-w-0">
                <h1
                  className="text-lg font-bold leading-tight text-base-content"
                  data-testid="shopping-list-heading"
                >
                  Lista de Compras
                </h1>
                <p className="text-xs text-base-content/70 tabular-nums" data-testid="shopping-list-subtitle">
                  {uncheckedCount} {uncheckedCount === 1 ? "pendente" : "pendentes"}
                  {urgentPendingCount > 0 && (
                    <>
                      {" · "}
                      <span className="text-error font-semibold" data-testid="urgent-pending-count">
                        {urgentPendingCount} {urgentPendingCount === 1 ? "urgente" : "urgentes"}
                      </span>
                    </>
                  )}
                  {" · "}
                  {checkedCount} {checkedCount === 1 ? "comprado" : "comprados"}
                  {totalValue > 0 && ` · ${formatBrl(totalValue)}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {onOpenNfceScan && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={onOpenNfceScan}
                    data-testid="scan-receipt-button"
                    className="text-xs sm:text-sm min-h-11 sm:min-h-8"
                  >
                    Escanear Nota
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onGenerateSmartList}
                  data-testid="smart-list-button"
                  className="border border-base-300 text-xs sm:text-sm min-h-11 sm:min-h-8"
                >
                  Lista inteligente
                </Button>
                {(onOpenTendaQuotes || onOpenImportModal || onViewHistory) && (
                  <>
                    <div className="hidden lg:flex items-center gap-1.5">
                      {onOpenTendaQuotes && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={onOpenTendaQuotes}
                          data-testid="tenda-quote-button"
                          className="border border-base-300 text-xs sm:text-sm min-h-8"
                        >
                          Preços Tenda
                        </Button>
                      )}
                      {onOpenImportModal && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={onOpenImportModal}
                          className="border border-base-300 text-xs sm:text-sm min-h-8"
                        >
                          Importar
                        </Button>
                      )}
                      {onViewHistory && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={onViewHistory}
                          className="border border-base-300 text-xs sm:text-sm min-h-8"
                        >
                          Histórico
                        </Button>
                      )}
                    </div>
                    <div className="relative lg:hidden">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="border border-base-300 text-xs min-h-11 sm:min-h-8 px-2.5 gap-1"
                        aria-expanded={moreActionsOpen}
                        aria-haspopup="menu"
                        data-testid="list-more-actions-button"
                        onClick={() => setMoreActionsOpen((previous) => !previous)}
                      >
                        <MoreOutlined aria-hidden="true" />
                        <span>Mais</span>
                      </Button>
                      {moreActionsOpen && (
                        <div
                          role="menu"
                          className="absolute right-0 mt-1 w-48 rounded-lg border border-base-300 bg-base-100 shadow-lg p-1 z-30 flex flex-col gap-0.5"
                          data-testid="list-more-actions-menu"
                        >
                          {onOpenTendaQuotes && (
                            <button
                              type="button"
                              role="menuitem"
                              data-testid="list-more-tenda-button"
                              className="btn btn-ghost btn-sm justify-start min-h-11 text-sm font-normal"
                              onClick={() => {
                                setMoreActionsOpen(false);
                                onOpenTendaQuotes();
                              }}
                            >
                              Preços Tenda
                            </button>
                          )}
                          {onOpenImportModal && (
                            <button
                              type="button"
                              role="menuitem"
                              data-testid="list-more-import-button"
                              className="btn btn-ghost btn-sm justify-start min-h-11 text-sm font-normal"
                              onClick={() => {
                                setMoreActionsOpen(false);
                                onOpenImportModal();
                              }}
                            >
                              Importar
                            </button>
                          )}
                          {onViewHistory && (
                            <button
                              type="button"
                              role="menuitem"
                              data-testid="list-more-history-button"
                              className="btn btn-ghost btn-sm justify-start min-h-11 text-sm font-normal"
                              onClick={() => {
                                setMoreActionsOpen(false);
                                onViewHistory();
                              }}
                            >
                              Histórico
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <Label htmlFor="smart-shopping-input">
                  Adicionar item rápido (produto base + marca opcional)
                </Label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="flex flex-col sm:flex-row gap-2 flex-1 min-w-0">
                    <div className="flex gap-2 flex-1 min-w-0">
                      <Input
                        id="smart-shopping-input"
                        value={smartInput}
                        onChange={(event) => onSmartInputChange(event.target.value)}
                        onKeyDown={handleSmartKeyDown}
                        placeholder="Ex: Arroz Tipo 1, 2x5kg, 59,80"
                        data-testid="smart-shopping-input"
                        className="flex-1 min-h-11 h-11"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        aria-pressed={parsedDraft.urgente}
                        onClick={() => setUrgentDraftToggle((previous) => !previous)}
                        data-testid="smart-urgent-toggle"
                        className={`min-h-11 h-11 px-3 shrink-0 text-xs font-semibold ${
                          parsedDraft.urgente
                            ? "border border-error bg-error/10 text-error hover:bg-error/20"
                            : "border border-base-300 text-base-content/80 hover:border-error/60 hover:text-error"
                        }`}
                      >
                        ! Urgente
                      </Button>
                      {canUseScanner && onScannerOpen && (
                        <Button
                          variant="ghost"
                          className="px-3 text-lg min-h-11 min-w-11 border border-base-300 text-base-content shrink-0"
                          onClick={onScannerOpen}
                          title="Escanear código de barras"
                          aria-label="Escanear código"
                          data-testid="camera-scan-button"
                        >
                          <CameraOutlined aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                    <Input
                      id="smart-brand-input"
                      value={smartBrand}
                      onChange={(event) => setSmartBrand(event.target.value)}
                      onKeyDown={handleSmartKeyDown}
                      placeholder="Marca (opcional): Camil"
                      aria-label="Marca (opcional)"
                      data-testid="smart-brand-input"
                      className="sm:w-52 min-h-11 h-11 shrink-0"
                    />
                  </div>
                  <Button
                    variant="primary"
                    className="w-full sm:w-auto sm:px-6 min-h-11 shrink-0"
                    onClick={handleSmartSubmit}
                    data-testid="add-item-button"
                  >
                    {parsedDraft.urgente ? "Adicionar Item Urgente" : "Adicionar"}
                  </Button>
                </div>
              </div>

              {(smartInput.trim().length > 0 || smartBrand.trim().length > 0) && (
                <div
                  className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs text-base-content/70"
                  data-testid="smart-draft-preview"
                >
                  {parsedDraft.urgente && (
                    <Badge variant="error" size="sm" data-testid="smart-draft-urgent-badge">
                      ! Urgente
                    </Badge>
                  )}
                  <Badge
                    variant="default"
                    size="sm"
                    className={`max-w-[160px] sm:max-w-none truncate ${
                      parsedDraft.name ? "primary-soft-surface border" : ""
                    }`}
                  >
                    {parsedDraft.name || "Digite o nome"}
                  </Badge>
                  {parsedDraft.brand && (
                    <Badge
                      variant="default"
                      size="sm"
                      className="gap-1 border border-base-300"
                      data-testid="smart-draft-brand-badge"
                    >
                      <TagOutlined aria-hidden="true" />
                      <span>{`Marca: ${parsedDraft.brand}`}</span>
                    </Badge>
                  )}
                  <Badge variant="secondary" size="sm">
                    {parsedDraft.packSize
                      ? `${formatDecimalPtBr(parsedDraft.quantity)} ${formatCompactUnit(parsedDraft.unit)} × ${formatDecimalPtBr(parsedDraft.packSize)} ${formatCompactUnit(parsedDraft.packUnit ?? parsedDraft.unit)}`
                      : `Qtd ${parsedDraft.quantity}`}
                  </Badge>

                  <Badge variant="warning" size="sm">
                    {parsedDraft?.price != null ? formatBrl(parsedDraft.price) : "R$ 0"}
                  </Badge>
                  {parsedDraft.hasQuantity && (
                    <div className="flex items-center gap-1.5">
                      <Label htmlFor="smart-unit" className="text-xs sr-only sm:not-sr-only">
                        Unidade
                      </Label>
                      <Select
                        id="smart-unit"
                        size="sm"
                        value={selectedUnit}
                        onChange={(event) => setSelectedUnit(toUnit(event.target.value))}
                        options={[
                          { value: "Kg", label: "Kg" },
                          { value: "L", label: "L" },
                          { value: "Un", label: "Un" },
                          { value: "cx", label: "cx" },
                          { value: "pct", label: "pct" },
                        ]}
                      />
                    </div>
                  )}

                  {(parsedDraft.hasQuantity || smartInput.includes(",")) && (
                    <div className="flex items-center gap-1.5">
                      <Label htmlFor="smart-category" className="text-xs sr-only sm:not-sr-only">
                        Categoria
                      </Label>
                      <Select
                        id="smart-category"
                        size="sm"
                        value={selectedCategoryForDraft}
                        onChange={(event) => setSelectedCategoryForDraft(event.target.value)}
                        options={categories
                          .filter((c) => c !== "Todos")
                          .map((c) => ({
                            value: c,
                            label: c,
                          }))}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex overflow-x-auto gap-2 pb-1 -mx-2 px-2">
              <Button
                key="Todos"
                variant={selectedCategory === "Todos" ? "primary" : "ghost"}
                size="sm"
                className="whitespace-nowrap rounded-full font-medium min-h-11 sm:min-h-8 px-3.5"
                onClick={() => setSelectedCategory("Todos")}
              >
                Todos
              </Button>
              <Button
                key="Urgentes"
                variant="ghost"
                size="sm"
                aria-pressed={selectedCategory === "Urgentes"}
                data-testid="filter-urgent-chip"
                className={`whitespace-nowrap rounded-full font-medium min-h-11 sm:min-h-8 px-3.5 ${
                  selectedCategory === "Urgentes"
                    ? "bg-error text-error-content border border-error hover:bg-error/90"
                    : "border border-error/50 text-error hover:bg-error/10"
                }`}
                onClick={() => setSelectedCategory("Urgentes")}
              >
                {`Urgentes (${urgentPendingCount})`}
              </Button>
              {categories
                .filter((cat) => cat !== "Todos")
                .map((cat) => (
                  <Button
                    key={cat}
                    variant={selectedCategory === cat ? "primary" : "ghost"}
                    size="sm"
                    className="whitespace-nowrap rounded-full font-medium min-h-11 sm:min-h-8 px-3.5"
                    onClick={() => setSelectedCategory(cat)}
                  >
                    {cat}
                  </Button>
                ))}
            </div>
          </>
        )}
      </div>

      <div
        className={`flex-1 overflow-y-auto p-4 space-y-2 ${!listBulk && checkedCount > 0 && onFinalizeShopping ? "pb-40 lg:pb-24" : "pb-36 lg:pb-12"} max-w-6xl mx-auto w-full`}
        data-testid="shopping-list-items-container"
      >
        {filteredList.length === 0 ? (
          selectedCategory === "Urgentes" ? (
            <div
              className="rounded-xl border border-base-300 bg-base-100 text-center py-10 px-4 space-y-1.5"
              data-testid="urgent-empty-state"
            >
              <p className="text-sm font-semibold text-base-content">
                Nenhum item urgente no momento.
              </p>
              <p className="text-xs text-base-content/60">
                Use o botão &apos;! Urgente&apos; ou digite &apos;! Nome&apos; para priorizar.
              </p>
            </div>
          ) : (
            <div className="text-center text-sm text-base-content/60 py-12">
              Nenhum item encontrado.
            </div>
          )
        ) : (
          <div className="space-y-4">
            {urgentPendingItems.length > 0 && (
              <section className="space-y-2" data-testid="section-urgent-items">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-error">
                  {`URGENTES (${urgentPendingItems.length})`}
                </h2>
                <div className="space-y-2">{urgentPendingItems.map(renderShoppingItem)}</div>
              </section>
            )}

            {normalPendingItems.length > 0 && (
              <section className="space-y-2" data-testid="section-normal-items">
                {(urgentPendingItems.length > 0 || checkedItems.length > 0) && (
                  <h2 className="text-[11px] font-bold uppercase tracking-wider text-base-content/60">
                    DEMAIS ITENS
                  </h2>
                )}
                <div className="space-y-2">{normalPendingItems.map(renderShoppingItem)}</div>
              </section>
            )}

            {checkedItems.length > 0 && (
              <section className="space-y-2" data-testid="section-checked-items">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-success">
                  {`NO CARRINHO (${checkedItems.length})`}
                </h2>
                <div className="space-y-2">{checkedItems.map(renderShoppingItem)}</div>
              </section>
            )}
          </div>
        )}
      </div>

      {!listBulk && checkedCount > 0 && onFinalizeShopping && (
        <div
          className="fixed bottom-[calc(4rem_+_env(safe-area-inset-bottom))] lg:bottom-0 left-0 right-0 z-20 bg-base-100 border-t border-base-300 px-4 py-3 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.08)]"
          data-testid="finalize-shopping-container"
        >
          <div className="max-w-6xl mx-auto w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4">
            <div className="hidden sm:flex flex-col min-w-0">
              <span className="text-sm font-semibold text-base-content tabular-nums">
                {checkedCount} {checkedCount === 1 ? "item no carrinho" : "itens no carrinho"}
              </span>
              {checkedTotalValue > 0 && (
                <span className="text-xs text-base-content/70 tabular-nums">
                  Subtotal no carrinho: {formatBrl(checkedTotalValue)}
                </span>
              )}
            </div>
            <Button
              variant="primary"
              className="w-full sm:w-auto sm:min-w-64 min-h-11"
              size="sm"
              onClick={onFinalizeShopping}
              disabled={finalizeDisabled}
              data-testid="finalize-shopping-button"
            >
              {finalizing ? "Finalizando..." : "Finalizar compra"}
            </Button>
          </div>
        </div>
      )}

      {listBulk && (
        <div className="fixed bottom-0 left-0 right-0 p-4 bg-base-100 border-t border-base-300 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)] z-50 animate-slide-up">
          <div className="flex items-center justify-between gap-2 max-w-md mx-auto">
            <div className="flex-1 relative group">
              <Button
                variant="secondary"
                className="w-full relative"
                onClick={handleBulkNaoAplica}
                disabled={selectedItems.length === 0 || isIncompatibleCategories}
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
            <Button
              variant="primary"
              className="flex-1"
              onClick={handleBulkSetDateClick}
              disabled={selectedItems.length === 0}
            >
              Definir Validade
            </Button>
            <Button
              variant="ghost"
              className="px-3 text-error hover:bg-error/10"
              onClick={handleBulkRemove}
              disabled={selectedItems.length === 0}
              aria-label="Remover selecionados"
            >
              <DeleteOutlined />
            </Button>
          </div>
        </div>
      )}

      {bulkDateOpen && (
        <Drawer
          open={bulkDateOpen}
          onClose={() => setBulkDateOpen(false)}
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
                onClick={() => setBulkDateOpen(false)}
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
              {existingDatesCount === 1 ? "item já possui" : "itens já possuem"} uma definição de
              validade.
            </p>
            <div className="flex flex-col gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="bulkOverwriteListMode"
                  className="radio radio-primary radio-sm"
                  checked={overwriteMode === "only_missing"}
                  onChange={() => setOverwriteMode("only_missing")}
                />
                <span className="text-sm">Aplicar apenas aos {missingDatesCount} sem data</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="bulkOverwriteListMode"
                  className="radio radio-primary radio-sm"
                  checked={overwriteMode === "overwrite_all"}
                  onChange={() => setOverwriteMode("overwrite_all")}
                />
                <span className="text-sm">
                  Substituir para todos os {selectedListItems.length} itens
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
                  setBulkDateOpen(true);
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
