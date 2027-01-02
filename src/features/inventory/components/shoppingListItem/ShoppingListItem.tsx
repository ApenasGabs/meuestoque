import { memo, useMemo, useRef, useState } from "react";
import type { ReactElement } from "react";
import { Badge } from "../../../../components/Badge/Badge";
import { Card, CardBody } from "../../../../components/Card/Card";
import { Checkbox } from "../../../../components/Checkbox/Checkbox";
import {
  formatCurrencyBrl,
  isPriceBelowTarget,
  type PriceAlarm,
} from "../../../../services/priceAlarmService";
import {
  getPurchaseDestinationLabel,
  PURCHASE_DESTINATION_OPTIONS,
  type PurchaseDestination,
} from "../../../../domain/purchaseDestination";
import { useBulkStore } from "../../../../stores/bulkStore";
import type { InventoryProduct, InventoryShoppingListItem } from "../../types";
import { BellFilled, BellOutlined, InboxOutlined, TagOutlined } from "@ant-design/icons";
import { formatCompactUnit } from "../../../../domain/packEquivalence";

import { UNITS } from "../../../../types/inventory.types";
import type { Unit } from "../../../../types/inventory.types";
import { formatBrl, formatDecimalPtBr } from "../../../../utils/formatters";

interface ShoppingListItemProps {
  item: InventoryShoppingListItem;
  product: InventoryProduct;
  onToggle: (id: string) => void;
  onToggleUrgent?: (id: string) => void;
  onRemove: (id: string) => void;
  onUpdatePrice?: (id: string, value: number | null) => void;
  onUpdateUnitPrice?: (id: string, value: number | null) => void;
  onUpdateQuantity?: (id: string, value: number) => void;
  onUpdateUnit?: (id: string, unit: Unit) => void;
  onUpdateValidityDate?: (id: string, date: string | null, naoAplica?: boolean) => void;
  onUpdatePackSize?: (id: string, packLabel: string | null, packSize: number | null, packUnit: string | null) => void;
  onUpdateName?: (id: string, name: string) => void;
  onUpdateBrand?: (id: string, marca: string | null) => void;
  onUpdateDestination?: (id: string, destination: PurchaseDestination) => void;
  priceAlarm?: PriceAlarm | null;
  onConfigureAlarm?: (item: InventoryShoppingListItem, product: InventoryProduct) => void;
}

/**
 * Individual item card for the shopping list.
 * 
 * Features:
 * - Optimistic toggle for purchased state
 * - Dual price input: Total price or Unit price (auto-converts)
 * - Quantity adjustment with unit display
 * - Pack/Box conversion: × [size] [unit] = total (inline)
 * - Validity date input (appears when item is checked)
 * - Visual indicator for stale prices (older than 30 days)
 * 
 * @param props.item - The shopping list item record
 * @param props.product - The associated product record for unit/pack info
 * @param props.onToggle - Callback to toggle "purchased" state
 * @param props.onRemove - Callback to remove item from list
 * @param props.onUpdatePrice - Callback to update total price
 * @param props.onUpdateUnitPrice - Callback to update price per unit
 * @param props.onUpdateQuantity - Callback to update item quantity
 * @param props.onUpdatePackSize - Callback to update pack size info
 * @param props.onUpdateValidityDate - Callback to update item validity
 * @param props.onUpdateName - Callback to update item name
 */
export const ShoppingListItem = memo(({
  item,
  product,
  onToggle,
  onToggleUrgent,
  onRemove,
  onUpdatePrice,
  onUpdateUnitPrice,
  onUpdateQuantity,
  onUpdateUnit,
  onUpdateValidityDate,
  onUpdatePackSize,
  onUpdateName,
  onUpdateBrand,
  onUpdateDestination,
  priceAlarm = null,
  onConfigureAlarm,
}: ShoppingListItemProps): ReactElement => {
  // ── Bulk mode plumbing for the shopping list (Spec Epic 1) ──
  const { isBulkMode, scope, isSelected, toggleItemSelection, enterBulkMode } = useBulkStore();
  const listBulk = isBulkMode && scope === "shopping_list";
  const selected = isSelected(item.id);
  const longPressTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef<boolean>(false);

  // ── Mobile expand state ──
  const [isExpanded, setIsExpanded] = useState(false);

  // ── Name edit state ──
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");

  const handleStartEditName = (): void => {
    setNameDraft(product.name);
    setIsEditingName(true);
  };

  const handleNameSave = (): void => {
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== product.name) {
      onUpdateName?.(item.id, trimmed);
    }
    setIsEditingName(false);
  };

  const handleNameCancel = (): void => {
    setIsEditingName(false);
  };

  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleNameSave();
    } else if (e.key === "Escape") {
      e.preventDefault();
      handleNameCancel();
    }
  };

  // ── Price mode: 'total' = user enters full price; 'unit' = user enters R$/unit ──
  const [priceMode, setPriceMode] = useState<"total" | "unit">(
    item.pricePerUnit != null ? "unit" : "total",
  );

  // ── Quantity draft ──
  const [prevQuantity, setPrevQuantity] = useState(item.quantity);
  const [quantityDraft, setQuantityDraft] = useState(String(item.quantity));
  if (item.quantity !== prevQuantity) {
    setPrevQuantity(item.quantity);
    setQuantityDraft(String(item.quantity));
  }

  // ── Brand draft ──
  const [prevBrand, setPrevBrand] = useState(item.marca ?? "");
  const [brandDraft, setBrandDraft] = useState(item.marca ?? "");
  if ((item.marca ?? "") !== prevBrand) {
    setPrevBrand(item.marca ?? "");
    setBrandDraft(item.marca ?? "");
  }

  const handleBrandBlur = (): void => {
    if (!onUpdateBrand) return;
    const trimmed = brandDraft.trim();
    const currentBrand = (item.marca ?? "").trim();
    if (trimmed !== currentBrand) {
      onUpdateBrand(item.id, trimmed || null);
    }
  };

  // ── Price draft — source depends on current mode ──
  const priceSource =
    priceMode === "unit" && item.pricePerUnit != null
      ? item.pricePerUnit
      : (item.price ?? null);

  const [prevPriceSource, setPrevPriceSource] = useState(priceSource);
  const [priceDraft, setPriceDraft] = useState(
    priceSource != null ? priceSource.toFixed(2).replace(".", ",") : "",
  );
  if (priceSource !== prevPriceSource) {
    setPrevPriceSource(priceSource);
    setPriceDraft(priceSource != null ? priceSource.toFixed(2).replace(".", ",") : "");
  }

  // ── Calculated total when in unit mode ──
  const calculatedTotal = useMemo(() => {
    if (priceMode !== "unit") return null;
    const u = Number.parseFloat(priceDraft.replace(",", "."));
    return Number.isFinite(u) && u > 0 ? Math.round(u * item.quantity * 100) / 100 : null;
  }, [priceMode, priceDraft, item.quantity]);

  // ── Toggle mode ──
  const togglePriceMode = (): void => {
    const next = priceMode === "total" ? "unit" : "total";
    setPriceMode(next);

    if (next === "unit") {
      // If switching to unit mode and we have a total, estimate per-unit
      const total = Number.parseFloat(priceDraft.replace(",", "."));
      if (Number.isFinite(total) && total > 0 && item.quantity > 0) {
        setPriceDraft((total / item.quantity).toFixed(2).replace(".", ","));
      } else {
        setPriceDraft("");
      }
    } else {
      // If switching to total mode, show the computed total
      if (calculatedTotal != null) {
        setPriceDraft(calculatedTotal.toFixed(2).replace(".", ","));
      } else {
        setPriceDraft(item.price != null ? item.price.toFixed(2).replace(".", ",") : "");
      }
    }
  };

  // ── Handlers ──
  const handleQuantityBlur = (): void => {
    if (!onUpdateQuantity) return;
    const parsed = Number.parseFloat(quantityDraft.replace(",", "."));
    if (Number.isFinite(parsed) && parsed > 0) {
      onUpdateQuantity(item.id, parsed);
    } else {
      setQuantityDraft(String(item.quantity));
    }
  };

  const handlePriceBlur = (): void => {
    const raw = priceDraft.trim();
    if (raw === "") {
      if (priceMode === "unit") onUpdateUnitPrice?.(item.id, null);
      else onUpdatePrice?.(item.id, null);
      return;
    }

    const parsed = Number.parseFloat(raw.replace(",", "."));
    if (Number.isNaN(parsed)) {
      // Reset draft to current stored value
      setPriceDraft(priceSource != null ? priceSource.toFixed(2).replace(".", ",") : "");
      return;
    }

    if (priceMode === "unit") {
      onUpdateUnitPrice?.(item.id, parsed);
    } else {
      onUpdatePrice?.(item.id, parsed);
    }
  };

  const baseUnit = product.unit ?? "Un";
  const displayUnit = product.packLabel || baseUnit;
  const hasPack = Boolean(product.packLabel && product.packSize);

  // ── Pack size draft (embalagem × rendimento) ──
  const [packSizeDraft, setPackSizeDraft] = useState(
    item.packSize != null ? String(item.packSize) : "",
  );
  const [packUnitDraft, setPackUnitDraft] = useState<Unit>(
    (item.packUnit as Unit) ?? baseUnit,
  );
  const [showPackFields, setShowPackFields] = useState(
    item.packSize != null && item.packSize > 0,
  );

  // ── Calculated stock quantity (qty × pack size) ──
  const calculatedStockQty = useMemo(() => {
    const packNum = Number.parseFloat(packSizeDraft.replace(",", "."));
    if (!showPackFields || !Number.isFinite(packNum) || packNum <= 0) return null;
    return Math.round(item.quantity * packNum * 1000) / 1000;
  }, [showPackFields, packSizeDraft, item.quantity]);

  const handlePackSizeBlur = (): void => {
    if (!onUpdatePackSize) return;
    const packNum = Number.parseFloat(packSizeDraft.replace(",", "."));
    const validPack = Number.isFinite(packNum) && packNum > 0 ? packNum : null;
    // Use the item quantity unit as packLabel when no dedicated label
    const packLabel = validPack ? "pacote" : null;
    onUpdatePackSize(item.id, packLabel, validPack, validPack ? packUnitDraft : null);
  };

  const handlePackUnitChange = (unit: Unit): void => {
    setPackUnitDraft(unit);
    if (!onUpdatePackSize) return;
    const packNum = Number.parseFloat(packSizeDraft.replace(",", "."));
    const validPack = Number.isFinite(packNum) && packNum > 0 ? packNum : null;
    if (validPack) {
      onUpdatePackSize(item.id, "pacote", validPack, unit);
    }
  };

  const handleLongPressStart = (): void => {
    longPressTriggeredRef.current = false;
    longPressTimeoutRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      if (!isBulkMode) {
        enterBulkMode("shopping_list", item.id);
      }
    }, 500);
  };
  const handleLongPressEnd = (): void => {
    if (longPressTimeoutRef.current) {
      clearTimeout(longPressTimeoutRef.current);
      longPressTimeoutRef.current = null;
    }
  };

  const isUrgent = Boolean(item.urgente);
  const isPendingUrgent = isUrgent && !item.checked;
  const itemDestination: PurchaseDestination = item.destination ?? "stock";
  const showDestinationBadge = itemDestination !== "stock";

  return (
    <Card
      className={`shadow-none ${
        selected
          ? "border-primary bg-primary/5"
          : item.checked
            ? "bg-base-200/50 border-base-300"
            : isPendingUrgent
              ? "border-error/60 border-l-4 border-l-error bg-error/5"
              : "border-base-300"
      }`}
      onPointerDown={handleLongPressStart}
      onPointerUp={handleLongPressEnd}
      onPointerCancel={handleLongPressEnd}
      onContextMenu={(e: React.MouseEvent) => {
        e.preventDefault();
        if (!isBulkMode) {
          enterBulkMode("shopping_list", item.id);
        }
      }}
    >
      <CardBody
        className="p-2 sm:p-3"
        onClick={() => {
          if (longPressTriggeredRef.current) {
            longPressTriggeredRef.current = false;
            return;
          }
          if (listBulk) {
            toggleItemSelection(item.id);
          }
        }}
      >
        {/* Linha 1: Checkbox + Nome + Info compacta (mobile) + Expand/Acoes */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2">
          {listBulk ? (
            <Checkbox
              checked={selected}
              onChange={() => toggleItemSelection(item.id)}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Selecionar ${product.name}`}
              className="shrink-0"
            />
          ) : (
            <Checkbox
              checked={item.checked}
              onChange={() => onToggle(item.id)}
              aria-label={`Marcar ${product.name}`}
              data-testid={`shopping-item-checkbox-${product.name.toLowerCase().replace(/\s+/g, "-")}`}
              className="shrink-0"
            />
          )}

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
              {isEditingName ? (
                <div
                  className="flex items-center gap-1 w-full max-w-xs"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onKeyDown={handleNameKeyDown}
                    onBlur={handleNameSave}
                    className="input input-bordered input-xs h-11 min-h-11 sm:h-7 sm:min-h-0 text-sm font-medium w-full"
                    data-testid="shopping-item-name-input"
                    aria-label="Editar nome do produto"
                    autoFocus
                  />
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleNameSave();
                    }}
                    className="btn btn-ghost btn-xs text-success p-1 min-h-11 min-w-11 h-11 w-11 sm:min-h-0 sm:min-w-0 sm:h-6 sm:w-6 shrink-0"
                    title="Salvar"
                    aria-label="Salvar nome"
                    data-testid="save-item-name-button"
                  >
                    ✓
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleNameCancel();
                    }}
                    className="btn btn-ghost btn-xs text-error p-1 min-h-11 min-w-11 h-11 w-11 sm:min-h-0 sm:min-w-0 sm:h-6 sm:w-6 shrink-0"
                    title="Cancelar"
                    aria-label="Cancelar edicao"
                    data-testid="cancel-item-name-button"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <>
                  <span
                    className={`text-sm font-semibold sm:font-medium break-words min-w-0 ${item.checked ? "line-through text-base-content/70" : ""}`}
                    title={product.name}
                    data-testid={`shopping-item-name-${item.id}`}
                  >
                    {product.name}
                  </span>
                  {item.marca && (
                    <Badge
                      variant="default"
                      size="sm"
                      className="gap-1 shrink-0 primary-soft-surface border"
                      data-testid={`shopping-item-brand-badge-${item.id}`}
                    >
                      <TagOutlined className="text-[10px]" aria-hidden="true" />
                      <span>{item.marca}</span>
                    </Badge>
                  )}
                </>
              )}
            </div>
            {(item.checked || isUrgent || priceAlarm || showDestinationBadge) && !isEditingName && (
              <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                {item.checked && (
                  <Badge variant="success" size="sm" className="shrink-0 text-[11px] h-5">
                    No carrinho
                  </Badge>
                )}
                {showDestinationBadge && (
                  <Badge
                    variant={itemDestination === "freezer" ? "info" : "secondary"}
                    size="sm"
                    className="shrink-0 text-xs h-5"
                    data-testid={`shopping-item-destination-badge-${item.id}`}
                  >
                    {getPurchaseDestinationLabel(itemDestination, true)}
                  </Badge>
                )}
                {isUrgent && (
                  <Badge
                    variant="error"
                    size="sm"
                    className="shrink-0 text-[11px] h-5"
                    data-testid={`shopping-item-urgent-badge-${item.id}`}
                  >
                    Urgente
                  </Badge>
                )}
                {priceAlarm && (
                  <Badge
                    variant={
                      priceAlarm.active &&
                      isPriceBelowTarget(
                        priceAlarm.lastCheckedPrice ?? item.pricePerUnit ?? item.price ?? null,
                        priceAlarm.targetPrice,
                      )
                        ? "success"
                        : "info"
                    }
                    size="sm"
                    className="shrink-0 text-[11px] h-5"
                  >
                    {`Alarme < ${formatCurrencyBrl(priceAlarm.targetPrice)}`}
                  </Badge>
                )}
              </div>
            )}
            {/* Mobile: info compacta quando colapsado */}
            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 mt-0.5 sm:hidden">
              {!isExpanded && (
                <>
                  <span className="text-xs text-base-content/70 tabular-nums">
                    {formatDecimalPtBr(item.quantity)} {formatCompactUnit(baseUnit)}
                    {item.packSize != null && item.packSize > 0
                      ? ` · × ${formatDecimalPtBr(item.packSize)} ${formatCompactUnit(item.packUnit ?? baseUnit)} = ${formatDecimalPtBr(item.quantity * item.packSize)} ${formatCompactUnit(item.packUnit ?? baseUnit)}`
                      : ""}
                  </span>
                  {item.pricePerUnit != null ? (
                    <span className="text-xs text-base-content/75 tabular-nums">
                      {formatBrl(item.pricePerUnit)}/{baseUnit.toLowerCase()}
                      {calculatedTotal != null && (
                        <strong className="ml-1.5 font-semibold text-base-content">
                          = {formatBrl(calculatedTotal)}
                        </strong>
                      )}
                    </span>
                  ) : (
                    item.price != null && (
                      <span className="text-xs font-semibold text-base-content tabular-nums">
                        {formatBrl(item.price)}
                      </span>
                    )
                  )}
                </>
              )}
            </div>
          </div>

          {/* Mobile: botao expandir (mantido na 1a linha junto ao titulo) */}
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setIsExpanded(!isExpanded); }}
            className="btn btn-ghost btn-xs p-1 min-h-11 min-w-11 h-11 w-11 sm:min-h-0 sm:min-w-0 sm:h-6 sm:w-6 shrink-0 sm:hidden"
            aria-label={isExpanded ? "Recolher" : "Expandir"}
          >
            <svg
              className={`w-4 h-4 text-base-content/50 transition-transform ${isExpanded ? "rotate-180" : ""}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          {/* Acoes secundarias: inline no desktop; visiveis no mobile em barra propria ao expandir */}
          <div
            className={`${isExpanded ? "flex" : "hidden sm:flex"} basis-full sm:basis-auto items-center justify-end gap-1 sm:gap-1.5 shrink-0`}
          >
            {Boolean(onUpdateName) && !listBulk && !isEditingName && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleStartEditName();
                }}
                className="btn btn-ghost btn-xs p-1 min-h-11 min-w-11 h-11 w-11 sm:min-h-0 sm:min-w-0 sm:h-6 sm:w-6 opacity-65 hover:opacity-100 shrink-0"
                title="Editar nome"
                aria-label={`Editar nome de ${product.name}`}
                data-testid={`edit-item-name-${item.id}`}
              >
                <svg className="w-4 h-4 sm:w-3.5 sm:h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </button>
            )}

            {onToggleUrgent && !listBulk && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleUrgent(item.id);
                }}
                aria-pressed={isUrgent}
                aria-label={
                  isUrgent
                    ? `Remover urgência de ${product.name}`
                    : `Marcar ${product.name} como urgente`
                }
                title={isUrgent ? "Remover urgência" : "Marcar como urgente"}
                data-testid={`shopping-item-urgent-${item.id}`}
                className={`btn btn-xs p-1 min-h-11 min-w-11 h-11 w-11 sm:min-h-0 sm:min-w-0 sm:h-6 sm:w-6 shrink-0 font-bold hidden sm:inline-flex ${
                  isUrgent
                    ? "border border-error bg-error/10 text-error hover:bg-error/20"
                    : "btn-ghost text-base-content/50 hover:text-error"
                }`}
              >
                !
              </button>
            )}

            {onConfigureAlarm && !listBulk && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onConfigureAlarm(item, product);
                }}
                className={`btn btn-ghost btn-xs p-1 min-h-11 min-w-11 h-11 w-11 sm:min-h-0 sm:min-w-0 sm:h-6 sm:w-6 shrink-0 ${
                  priceAlarm?.active
                    ? isPriceBelowTarget(
                        priceAlarm.lastCheckedPrice ?? item.pricePerUnit ?? item.price ?? null,
                        priceAlarm.targetPrice,
                      )
                      ? "text-success"
                      : "text-warning"
                    : "text-base-content/60 hover:text-primary"
                }`}
                title="Alarme de preço"
                aria-label={`Configurar alarme de preço para ${product.name}`}
                data-testid={`shopping-item-alarm-${item.id}`}
              >
                {priceAlarm?.active ? <BellFilled /> : <BellOutlined />}
              </button>
            )}

            <button
              type="button"
              onClick={() => onRemove(item.id)}
              data-testid="remove-item-button"
              className="btn btn-ghost btn-xs p-1 min-h-11 min-w-11 h-11 w-11 sm:min-h-0 sm:min-w-0 sm:h-6 sm:w-6 shrink-0"
              title="Excluir"
              aria-label={`Excluir ${product.name}`}
            >
              <svg className="w-4 h-4 text-base-content/50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>
        </div>

        {/* Linha 2: Controles - sempre visivel no desktop, apenas quando expandido no mobile */}
        <div className={`flex flex-col gap-2 mt-2 ml-6 sm:ml-7 ${isExpanded ? "" : "hidden sm:flex"}`}>
          {onUpdateBrand && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
              <label
                htmlFor={`shopping-item-brand-${item.id}`}
                className="text-xs font-medium text-base-content/70 shrink-0"
              >
                Marca (opcional)
              </label>
              <input
                id={`shopping-item-brand-${item.id}`}
                value={brandDraft}
                onChange={(e) => setBrandDraft(e.target.value)}
                onBlur={handleBrandBlur}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleBrandBlur();
                    e.currentTarget.blur();
                  }
                }}
                onClick={(e) => e.stopPropagation()}
                placeholder="Ex: Camil, Rosalito..."
                aria-label={`Marca de ${product.name}`}
                data-testid={`shopping-item-brand-input-${item.id}`}
                className="input input-bordered input-sm w-full sm:max-w-xs h-11 min-h-11 sm:h-7 sm:min-h-7 text-xs"
              />
            </div>
          )}
          <div className="flex items-center gap-1.5 flex-wrap">
          {/* Qtd + unidade */}
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[10px] uppercase font-bold text-base-content/70">Qtd</span>
            <input
              value={quantityDraft}
              onChange={(e) => setQuantityDraft(e.target.value)}
              onFocus={(e) => e.target.select()}
              onBlur={handleQuantityBlur}
              inputMode="decimal"
              className="input input-bordered input-sm w-12 h-11 min-h-11 sm:h-7 sm:min-h-7 px-1 text-center tabular-nums"
              data-testid="shopping-item-quantity"
            />
            <select
              className="select select-bordered select-sm h-11 min-h-11 sm:h-7 sm:min-h-7 min-w-[5.25rem] pl-2 pr-7 text-xs uppercase font-bold"
              value={baseUnit}
              onChange={(event) => {
                event.stopPropagation();
                onUpdateUnit?.(item.id, event.target.value as Unit);
              }}
              onClick={(event) => event.stopPropagation()}
              aria-label="Alterar unidade"
              data-testid="shopping-item-unit"
            >
              {UNITS.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
              {baseUnit && !UNITS.includes(baseUnit as Unit) && (
                <option value={baseUnit}>{baseUnit}</option>
              )}
            </select>
          </div>

          {/* Embalagem toggle */}
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setShowPackFields((prev) => !prev); }}
            title={showPackFields ? "Ocultar rendimento" : "Informar rendimento"}
            className={`btn btn-sm h-11 min-h-11 sm:h-7 sm:min-h-7 px-1.5 ${showPackFields ? "btn-primary btn-outline" : "btn-ghost"}`}
          >
             <InboxOutlined className="text-sm" aria-hidden="true" />
          </button>

          {/* Pack size inline (se ativo) */}
          {showPackFields && (
            <div className="flex items-center gap-1 shrink-0">
              <span className="text-xs text-base-content/70">x</span>
              <input
                value={packSizeDraft}
                onChange={(e) => setPackSizeDraft(e.target.value)}
                onFocus={(e) => e.target.select()}
                onBlur={handlePackSizeBlur}
                placeholder="0"
                inputMode="decimal"
                className="input input-bordered input-sm w-10 h-11 min-h-11 sm:h-7 sm:min-h-7 px-1 text-center tabular-nums"
                aria-label="Rendimento por embalagem"
              />
              <select
                className="select select-bordered select-sm h-11 min-h-11 sm:h-7 sm:min-h-7 min-w-[5.25rem] pl-2 pr-7 text-xs uppercase font-bold"
                value={packUnitDraft}
                onChange={(e) => { e.stopPropagation(); handlePackUnitChange(e.target.value as Unit); }}
                onClick={(e) => e.stopPropagation()}
                aria-label="Unidade do rendimento"
                data-testid="shopping-item-pack-unit"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
              {calculatedStockQty !== null && (
                <span className="text-xs font-semibold text-base-content tabular-nums whitespace-nowrap">
                  = {calculatedStockQty}
                </span>
              )}
            </div>
          )}

          {/* Separador visual */}
          <span className="text-base-content/20 hidden sm:inline">|</span>

          {/* Preco */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={togglePriceMode}
              title={priceMode === "total" ? `Mudar para R$/${displayUnit}` : "Mudar para total"}
              className="btn btn-ghost btn-sm h-11 min-h-11 sm:h-7 sm:min-h-7 px-1.5 text-[10px] font-bold uppercase"
            >
              {priceMode === "total" ? "R$ Total" : `R$/${displayUnit}`}
            </button>
            <input
              value={priceDraft}
              onChange={(e) => setPriceDraft(e.target.value)}
              onFocus={(e) => e.target.select()}
              onBlur={handlePriceBlur}
              placeholder="0,00"
              inputMode="decimal"
              className="input input-bordered input-sm w-16 h-11 min-h-11 sm:h-7 sm:min-h-7 px-1 text-center tabular-nums"
              data-testid="shopping-item-price"
            />
            {priceMode === "unit" && calculatedTotal != null && (
              <span className="text-xs font-semibold text-base-content/85 tabular-nums whitespace-nowrap">
                = R$ {calculatedTotal.toFixed(2).replace(".", ",")}
              </span>
            )}
            {item.isPriceStale && (
              <Badge variant="warning" size="sm" className="text-[10px] h-5 min-h-0">
                Antigo
              </Badge>
            )}
          </div>

          {/* Validade (quando checked) */}
          {item.checked && (
            <div className="flex items-center gap-1 shrink-0 border-l border-base-300 pl-2">
              <span className="text-[10px] uppercase font-bold text-base-content/70">Val:</span>
              <input
                type="date"
                value={item.validityDate || ""}
                onChange={(e) => onUpdateValidityDate?.(item.id, e.target.value || null, item.naoAplicaValidade)}
                className="input input-bordered input-sm w-[110px] h-11 min-h-11 sm:h-7 sm:min-h-7 px-1 text-xs"
                disabled={item.naoAplicaValidade}
              />
              <label className="flex items-center gap-1 cursor-pointer">
                <Checkbox
                  className="checkbox-xs"
                  checked={item.naoAplicaValidade || false}
                  onChange={(e) => onUpdateValidityDate?.(item.id, item.validityDate || null, e.target.checked)}
                />
                <span className="text-[10px] uppercase font-bold text-base-content/70">N/A</span>
              </label>
            </div>
          )}

          {onUpdateDestination && !listBulk && (
            <div className="flex items-center gap-1 shrink-0 border-l border-base-300 pl-2">
              <label htmlFor={`dest-${item.id}`} className="text-xs uppercase font-bold text-base-content/70">
                Destino:
              </label>
              <select
                id={`dest-${item.id}`}
                value={itemDestination}
                onChange={(e) =>
                  onUpdateDestination(item.id, e.target.value as PurchaseDestination)
                }
                aria-label={`Destino de ${product.name}`}
                data-testid={`shopping-item-destination-select-${item.id}`}
                className="select select-bordered select-xs h-11 min-h-11 sm:h-7 sm:min-h-7 text-xs"
              >
                {PURCHASE_DESTINATION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.shortLabel}
                  </option>
                ))}
              </select>
            </div>
          )}
          </div>
        </div>

        {/* Badges de validade pre-definida (abaixo da barra, so se tiver) - visivel apenas quando expandido no mobile */}
        {(item.naoAplicaValidade || (!item.naoAplicaValidade && item.validityDate && !item.checked)) && (
          <div className={`flex items-center gap-1.5 mt-1.5 ml-6 sm:ml-7 ${isExpanded ? "" : "hidden sm:flex"}`}>
            {item.naoAplicaValidade && (
              <Badge variant="info" size="sm" className="text-[10px] h-5">
                Sem validade
              </Badge>
            )}
            {!item.naoAplicaValidade && item.validityDate && !item.checked && (
              <Badge variant="info" size="sm" className="text-[10px] h-5">
                {new Date(item.validityDate + "T00:00:00").toLocaleDateString("pt-BR")}
              </Badge>
            )}
          </div>
        )}

        {/* Pack info hint quando ha rendimento definido no produto */}
        {hasPack && !showPackFields && (
          <div className={`mt-1 ml-6 sm:ml-7 ${isExpanded ? "" : "hidden sm:block"}`}>
            <span className="text-[10px] text-base-content/70">
              (rende {product.packSize} {baseUnit})
            </span>
          </div>
        )}

        {onToggleUrgent && !listBulk && isExpanded && (
          <div className="sm:hidden mt-2 ml-6">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleUrgent(item.id);
              }}
              aria-pressed={isUrgent}
              data-testid={`shopping-item-urgent-mobile-${item.id}`}
              className={`btn btn-sm w-full min-h-11 h-11 justify-start text-xs font-semibold ${
                isUrgent
                  ? "border border-error bg-error/10 text-error hover:bg-error/20"
                  : "btn-ghost border border-base-300 text-base-content/80"
              }`}
            >
              {isUrgent ? "! Urgente ativado (toque para remover)" : "! Marcar como urgente"}
            </button>
          </div>
        )}
      </CardBody>
    </Card>
  );
});
