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
import type { InventoryProduct, InventoryShoppingListItem } from "../../types";
import { ShoppingListItem } from "../shoppingListItem/ShoppingListItem";
import { toUnit, type Unit } from "../../../../types/inventory.types";
import { BellOutlined, XOutlined, DeleteOutlined } from "@ant-design/icons";

interface SmartShoppingDraft {
  name: string;
  quantity: number;
  price: number | null;
  hasQuantity: boolean;
  unit: Unit;
  category: string;
  /** Pack size parsed from '2x5kg' format (e.g., 5) */
  packSize: number | null;
  /** Pack unit parsed from '2x5kg' format (e.g., 'Kg') */
  packUnit: Unit | null;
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
  onRemove: (id: string) => void;
  onGenerateSmartList: () => void;
  onFinalizeShopping?: () => void;
  onUpdateItemPrice?: (id: string, value: number | null) => void;
  onUpdateItemUnitPrice?: (id: string, value: number | null) => void;
  onUpdateItemQuantity?: (id: string, value: number) => void;
  onUpdateItemUnit?: (id: string, unit: Unit) => void;
  onUpdateItemName?: (id: string, name: string) => void;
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
  onRemove,
  onGenerateSmartList,
  onFinalizeShopping,
  onUpdateItemPrice,
  onUpdateItemUnitPrice,
  onUpdateItemQuantity,
  onUpdateItemUnit,
  onUpdateItemName,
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
  onOpenPriceAlarms,
  triggeredAlarmsCount = 0,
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
  const [selectedCategoryForDraft, setSelectedCategoryForDraft] = useState<string>("Outros");
  const [selectedCategory, setSelectedCategory] = useState<string>("Todos");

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
    const parts = smartInput
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);

    const name = parts[0] ?? "";
    const rawQty = parts[1] ?? "";
    const priceValue = parts[2] ? Number.parseFloat(parts[2].replace(",", ".")) : null;

    // Parse '2x5kg' or '2X5Kg' format — quantity × pack size
    const packMatch = rawQty.match(/^(\d+(?:[.,]\d+)?)\s*[xX]\s*(\d+(?:[.,]\d+)?)\s*([a-zA-Z]*)$/);
    let quantity = 1;
    let packSize: number | null = null;
    let packUnit: Unit | null = null;
    let hasQuantity = false;

    if (packMatch) {
      const qtyVal = Number.parseFloat(packMatch[1].replace(",", "."));
      const sizeVal = Number.parseFloat(packMatch[2].replace(",", "."));
      hasQuantity = Number.isFinite(qtyVal) && qtyVal > 0;
      quantity = hasQuantity ? qtyVal : 1;
      packSize = Number.isFinite(sizeVal) && sizeVal > 0 ? sizeVal : null;
      packUnit = packMatch[3] ? toUnit(packMatch[3]) : selectedUnit;
    } else {
      const quantityValue = rawQty ? Number.parseFloat(rawQty.replace(",", ".")) : 1;
      hasQuantity = parts.length >= 2 && !Number.isNaN(quantityValue) && quantityValue > 0;
      quantity = hasQuantity ? quantityValue : 1;
    }

    return {
      name,
      quantity,
      price: priceValue !== null && !Number.isNaN(priceValue) ? priceValue : null,
      hasQuantity,
      unit: selectedUnit,
      category: selectedCategoryForDraft,
      packSize,
      packUnit,
    };
  }, [selectedCategoryForDraft, selectedUnit, smartInput]);

  const handleSmartSubmit = (): void => {
    if (!parsedDraft.name.trim()) {
      return;
    }

    onSmartAdd(parsedDraft);
    onSmartInputChange("");
    setSelectedUnit("Un");
    setSelectedCategoryForDraft("Outros");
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

  const filteredList = useMemo(() => {
    if (selectedCategory === "Todos") return shoppingList;
    return shoppingList.filter((item) => {
      const product = products.find((p) => p.id === item.productId);
      const isOther = selectedCategory === "🍪 Outros";
      return product?.categoryId === selectedCategory || (isOther && !product?.categoryId);
    });
  }, [shoppingList, products, selectedCategory]);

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
    <div className="flex flex-col h-full max-w-4xl mx-auto w-full">
      <div className="px-4 py-3 border-b border-base-300 bg-base-100 sticky top-0 z-10 space-y-3">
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
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
              <div className="min-w-0">
                <h1
                  className="text-base font-semibold truncate"
                  data-testid="shopping-list-heading"
                >
                  Lista de Compras
                </h1>
                <p className="text-xs text-base-content/60 truncate">
                  {uncheckedCount} pendentes · {checkedCount} comprados
                  {totalValue > 0 && ` · R$ ${totalValue.toFixed(2).replace(".", ",")}`}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 sm:gap-2 shrink-0">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onGenerateSmartList}
                  data-testid="smart-list-button"
                  className="text-xs sm:text-sm"
                >
                  Lista inteligente
                </Button>
                {onOpenTendaQuotes && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onOpenTendaQuotes}
                    data-testid="tenda-quote-button"
                    className="border border-base-300 text-xs sm:text-sm"
                  >
                    Preços Tenda
                  </Button>
                )}
                {onOpenPriceAlarms && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onOpenPriceAlarms}
                    data-testid="list-price-alarms-button"
                    className="border border-base-300 text-xs sm:text-sm gap-1"
                  >
                    <BellOutlined />
                    <span>Alarmes</span>
                    {triggeredAlarmsCount > 0 && (
                      <Badge variant="success" size="sm">
                        {triggeredAlarmsCount}
                      </Badge>
                    )}
                  </Button>
                )}
                {onOpenImportModal && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onOpenImportModal}
                    className="text-xs sm:text-sm"
                  >
                    Importar
                  </Button>
                )}
                {onOpenNfceScan && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={onOpenNfceScan}
                    data-testid="scan-receipt-button"
                    className="text-xs sm:text-sm"
                  >
                    Escanear Nota
                  </Button>
                )}
                {onViewHistory && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onViewHistory}
                    className="text-xs sm:text-sm"
                  >
                    Histórico
                  </Button>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <Label htmlFor="smart-shopping-input">Adicionar item rápido</Label>
                <div className="flex gap-2">
                  <Input
                    id="smart-shopping-input"
                    value={smartInput}
                    onChange={(event) => onSmartInputChange(event.target.value)}
                    onKeyDown={handleSmartKeyDown}
                    placeholder="Nome, quantidade, valor"
                    data-testid="smart-shopping-input"
                    className="flex-1 min-h-11 h-11"
                  />
                  {canUseScanner && onScannerOpen && (
                    <Button
                      variant="ghost"
                      className="px-3 text-xl min-h-11"
                      onClick={onScannerOpen}
                      aria-label="Escanear código"
                      data-testid="camera-scan-button"
                    >
                      📸
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs text-base-content/70">
                <Badge
                  variant={parsedDraft.name ? "info" : "default"}
                  size="sm"
                  className="max-w-[120px] sm:max-w-none truncate"
                >
                  {parsedDraft.name || "Digite o nome"}
                </Badge>
                <Badge variant="secondary" size="sm">
                  Qtd {parsedDraft.quantity}
                </Badge>

                <Badge variant="warning" size="sm">
                  R$ {parsedDraft?.price?.toFixed(2).replace(".", ",") || 0}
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

              <div className="flex items-end">
                <Button
                  variant="primary"
                  className="w-full min-h-11"
                  onClick={handleSmartSubmit}
                  data-testid="add-item-button"
                >
                  Adicionar
                </Button>
              </div>
            </div>

            <div className="flex overflow-x-auto gap-2 pb-1 scrollbar-hide -mx-2 px-2">
              {categories.map((cat) => (
                <Button
                  key={cat}
                  variant={selectedCategory === cat ? "primary" : "ghost"}
                  size="sm"
                  className="whitespace-nowrap rounded-full font-medium"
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
        className={`flex-1 overflow-y-auto p-4 space-y-2 ${!listBulk && checkedCount > 0 && onFinalizeShopping ? "pb-40" : "pb-36"} max-w-4xl mx-auto w-full`}
        data-testid="shopping-list-items-container"
      >
        {filteredList.length === 0 ? (
          <div className="text-center text-sm text-base-content/60 py-12">
            Nenhum item encontrado.
          </div>
        ) : (
          filteredList.map((item) => {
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
                onRemove={onRemove}
                onUpdatePrice={onUpdateItemPrice}
                onUpdateUnitPrice={onUpdateItemUnitPrice}
                onUpdateQuantity={onUpdateItemQuantity}
                onUpdateUnit={onUpdateItemUnit}
                onUpdateName={onUpdateItemName}
                onUpdateValidityDate={onUpdateValidityDate}
                onUpdatePackSize={onUpdatePackSize}
                priceAlarm={matchingAlarm}
                onConfigureAlarm={onConfigureAlarm}
              />
            );
          })
        )}
      </div>

      {!listBulk && checkedCount > 0 && onFinalizeShopping && (
        <div
          className="fixed bottom-[calc(4rem_+_env(safe-area-inset-bottom))] left-0 right-0 z-20 bg-base-100/95 backdrop-blur border-t border-base-300 px-4 py-3 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.08)]"
          data-testid="finalize-shopping-container"
        >
          <div className="max-w-4xl mx-auto w-full">
            <Button
              variant="primary"
              className="w-full min-h-11"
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
