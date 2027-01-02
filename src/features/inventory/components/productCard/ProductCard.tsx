import type { ReactElement } from "react";
import { useRef, useState } from "react";
import { Badge } from "../../../../components/Badge/Badge";
import { Button } from "../../../../components/Button/Button";
import { Card, CardBody } from "../../../../components/Card/Card";
import { Drawer } from "../../../../components/Drawer/Drawer";
import {
  computeDominantPackEquivalence,
  formatCompactPackLabel,
  formatCompactUnit,
  summarizeActiveBrandsFromLots,
  summarizeDepletedBrandsFromLots,
} from "../../../../domain/packEquivalence";
import type { StockLotRecord } from "../../../../lib/webData";
import type { InventoryProduct } from "../../types";
import {
  BarChartOutlined,
  BellFilled,
  BellOutlined,
  DeleteOutlined,
  DownOutlined,
  EditOutlined,
  ShoppingCartOutlined,
  TagOutlined,
} from "@ant-design/icons";
import { formatDecimalPtBr } from "../../../../utils/formatters";
import {
  getStockExpiryBadgeInfo,
  getStockPercent,
  getStockProgressColor,
  isStockLow,
  isStockOut,
  type ExpiryAlertWindow,
} from "../../../../utils/stockStatus";
import { ArchiveIcon } from "../../../../components/Icons/ArchiveIcon";
import { ArchiveRestoreIcon } from "../../../../components/Icons/ArchiveRestoreIcon";
import { ArchiveConfirmModal } from "../archiveConfirmModal/ArchiveConfirmModal";
import { useBulkStore } from "../../../../stores/bulkStore";
import { useExpiryAlertStore } from "../../../../stores/expiryAlertStore";
import { Checkbox } from "../../../../components/Checkbox/Checkbox";
import {
  formatCurrencyBrl,
  isPriceBelowTarget,
  type PriceAlarm,
} from "../../../../services/priceAlarmService";

interface ProductCardProps {
  product: InventoryProduct;
  onEdit: (product: InventoryProduct) => void;
  onAddToList: (product: InventoryProduct) => void;
  onRemove: (id: string) => void;
  onArchive?: (product: InventoryProduct) => Promise<void> | void;
  onRestore?: (product: InventoryProduct) => Promise<void> | void;
  onConsume?: (product: InventoryProduct) => void;
  onConsumeLot?: (product: InventoryProduct, lot: StockLotRecord, amount: number) => void;
  onOpenCustomConsume?: (product: InventoryProduct) => void;
  onCardClick?: (product: InventoryProduct) => void;
  onViewHistory?: (product: InventoryProduct) => void;
  priceAlarm?: PriceAlarm | null;
  onConfigureAlarm?: (product: InventoryProduct) => void;
  expiryAlertWindow?: Partial<ExpiryAlertWindow>;
}

/**
 * Interactive card component for inventory products.
 *
 * Features:
 * - Quick consumption button (-portion) with long-press for custom amount
 * - Contextual badges: Low stock, Out of stock, Expiring soon, Auto-consume enabled
 * - Stock level progress bar based on min_stock ratio
 * - Auto-consumption runout prediction display
 * - Pack/Box conversion display (e.g. "X units (Y packs)")
 * - Action buttons: Edit, Delete, Add to Cart, View History
 * - Swipe/Mobile-friendly long-press interactions
 *
 * @param props.product - The product data to display
 * @param props.onEdit - Callback to open edit form
 * @param props.onAddToList - Callback to add item to shopping list
 * @param props.onRemove - Callback to initiate deletion
 * @param props.onConsume - Callback for quick consumption (click)
 * @param props.onOpenCustomConsume - Callback for custom consumption (long-press)
 */
export const ProductCard = ({
  product,
  onEdit,
  onAddToList,
  onRemove,
  onArchive,
  onRestore,
  onConsume = () => undefined,
  onConsumeLot,
  onOpenCustomConsume = () => undefined,
  onCardClick,
  onViewHistory,
  priceAlarm = null,
  onConfigureAlarm,
  expiryAlertWindow,
}: ProductCardProps): ReactElement => {
  const longPressTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef<boolean>(false);
  const cardLongPressTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardLongPressTriggeredRef = useRef<boolean>(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState<boolean>(false);
  const [confirmArchiveOpen, setConfirmArchiveOpen] = useState<boolean>(false);
  const [restoring, setRestoring] = useState<boolean>(false);
  const [lotsExpanded, setLotsExpanded] = useState<boolean>(false);

  const { isBulkMode, isSelected, toggleItemSelection, enterBulkMode } = useBulkStore();
  const isArchived = Boolean(product.archivedAt);
  const storeAlertDays = useExpiryAlertStore((state) => state.expiryAlertDays);
  const storeAlertHours = useExpiryAlertStore((state) => state.expiryAlertHours);
  const selected = !isArchived && isSelected(product.id);

  const isOut = isStockOut(product.quantity);
  const isLow = isStockLow(product.quantity, product.minStock);
  const isPendingValidity = !isArchived && Boolean(product.needsValidity);

  const resolvedAlertWindow: ExpiryAlertWindow = {
    days: expiryAlertWindow?.days ?? storeAlertDays,
    hours:
      expiryAlertWindow?.hours !== undefined
        ? expiryAlertWindow.hours
        : storeAlertHours,
  };

  const expiryInfo = isArchived
    ? null
    : getStockExpiryBadgeInfo(
        {
          quantity: product.quantity,
          validityDate: product.validityDate,
          validadeNaoAplica: product.naoAplicaValidade,
        },
        resolvedAlertWindow,
      );

  const handleConsumePointerDown = (): void => {
    longPressTriggeredRef.current = false;
    longPressTimeoutRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      onOpenCustomConsume(product);
    }, 500);
  };

  const clearLongPress = (): void => {
    if (longPressTimeoutRef.current) {
      clearTimeout(longPressTimeoutRef.current);
      longPressTimeoutRef.current = null;
    }
  };

  const handleConsumeClick = (): void => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }

    onConsume(product);
  };

  const handleConfirmDelete = (): void => {
    setConfirmDeleteOpen(false);
    onRemove(product.id);
  };

  // Auto-consumption info
  const hasAutoConsume = (product.consumeValue ?? 0) > 0;
  const autoConsumeLabel = (() => {
    if (!hasAutoConsume) return null;
    const val = product.consumeValue ?? 0;
    const freq = product.consumeFrequency ?? "daily";
    const suffix = freq === "daily" ? "/dia" : freq === "weekly" ? "/sem" : "/mês";
    return `⏰ -${val}${suffix}`;
  })();

  // Runout prediction
  const runoutDays = (() => {
    if (!hasAutoConsume || product.quantity <= 0) return null;
    const val = product.consumeValue ?? 0;
    const freq = product.consumeFrequency ?? "daily";
    const ps = product.portionSize ?? 1;
    const daily =
      freq === "daily" ? val * ps : freq === "weekly" ? (val * ps) / 7 : (val * ps) / 30;
    if (daily <= 0) return null;
    return Math.floor(product.quantity / daily);
  })();

  // Progress bar percentage (quantity vs minStock)
  const stockPercent = getStockPercent(product.quantity, product.minStock);
  const progressColor = getStockProgressColor(product.quantity, product.minStock);

  const productLots = product.lots ?? [];
  const activeLots = productLots.filter((lot) => lot.quantidade_restante > 0);
  const equivalence = computeDominantPackEquivalence(
    product.quantity,
    product.unit ?? "Un",
    productLots,
    {
      packSize: product.packSize,
      packUnit: product.packUnit ?? product.unit ?? "Un",
      packLabel: product.packLabel,
    },
  );
  const activeBrands = summarizeActiveBrandsFromLots(productLots, product.unit ?? "un");
  const depletedBrands =
    product.quantity > 0
      ? summarizeDepletedBrandsFromLots(productLots, activeBrands, product.unit ?? "un")
      : [];
  const showConsolidatedOkBadge =
    !isArchived &&
    !isOut &&
    !isLow &&
    !isPendingValidity &&
    depletedBrands.length > 0 &&
    activeBrands.length > 0;

  return (
    <Card
      className={`shadow-none ${!isArchived && (onCardClick || isBulkMode) ? "cursor-pointer" : ""} ${isArchived ? "border-base-300 bg-base-200/70" : selected ? "border-primary bg-primary/5" : isPendingValidity ? "border-error/60 bg-error/5" : isOut ? "border-error/50 bg-error/5" : isLow ? "border-warning/50 bg-warning/5" : expiryInfo?.variant === "error" ? "border-error/50 bg-error/5" : expiryInfo?.variant === "warning" ? "border-warning/50 bg-warning/5" : "border-base-300"}`}
      testId={`product-card-${product.id}`}
    >
      <CardBody
        className="p-1.5 overflow-hidden"
        onClick={() => {
          if (isArchived) return;
          if (cardLongPressTriggeredRef.current) {
            cardLongPressTriggeredRef.current = false;
            return;
          }
          if (isBulkMode) {
            toggleItemSelection(product.id);
          } else if (onCardClick) {
            onCardClick(product);
          }
        }}
        onPointerDown={() => {
          if (isArchived) return;
          cardLongPressTriggeredRef.current = false;
          cardLongPressTimeoutRef.current = setTimeout(() => {
            cardLongPressTriggeredRef.current = true;
            if (!isBulkMode) {
              enterBulkMode("inventory", product.id);
            }
          }, 500);
        }}
        onPointerUp={() => {
          if (cardLongPressTimeoutRef.current) clearTimeout(cardLongPressTimeoutRef.current);
        }}
        onPointerCancel={() => {
          if (cardLongPressTimeoutRef.current) clearTimeout(cardLongPressTimeoutRef.current);
        }}
        onContextMenu={(e) => {
          if (isArchived) return;
          e.preventDefault();
          if (!isBulkMode) {
            enterBulkMode("inventory", product.id);
          }
        }}
      >
        <div className="flex flex-col gap-1.5">
          {/* Row 1: Name and Status Badges */}
          <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1 min-w-0">
            <div className="flex items-start gap-1.5 min-w-[140px] flex-1">
              {!isArchived && isBulkMode && (
                <Checkbox
                  checked={selected}
                  onChange={() => toggleItemSelection(product.id)}
                  onClick={(e) => e.stopPropagation()}
                />
              )}
              <p
                className={`text-sm font-bold line-clamp-2 break-words ${
                  isArchived ? "text-base-content/65" : ""
                }`}
                title={product.name}
              >
                {product.name}
              </p>
            </div>
            <div className="flex flex-wrap gap-1 justify-end max-w-full">
              {isArchived ? (
                <Badge
                  variant="default"
                  size="sm"
                  className="archive-surface border font-medium"
                  data-testid={`product-archived-badge-${product.id}`}
                >
                  Arquivado
                </Badge>
              ) : (
                <>
                  {isPendingValidity && (
                    <Badge variant="error" size="sm">
                      Validade?
                    </Badge>
                  )}
                  {isOut && (
                    <Badge variant="error" size="sm">
                      Zerado
                    </Badge>
                  )}
                  {isLow && !isOut && (
                    <Badge variant="warning" size="sm">
                      Baixo
                    </Badge>
                  )}
                  {showConsolidatedOkBadge && (
                    <Badge
                      variant="success"
                      size="sm"
                      data-testid={`product-consolidated-ok-badge-${product.id}`}
                    >
                      {`${depletedBrands[0].marca} zerado · Saldo OK`}
                    </Badge>
                  )}
                  {expiryInfo && !isPendingValidity && (
                    <Badge
                      variant={expiryInfo.variant}
                      size="sm"
                      data-testid={`product-expiry-badge-${product.id}`}
                    >
                      {expiryInfo.label}
                    </Badge>
                  )}
                  {priceAlarm && (
                    <Badge
                      variant={
                        priceAlarm.active &&
                        isPriceBelowTarget(priceAlarm.lastCheckedPrice, priceAlarm.targetPrice)
                          ? "success"
                          : "info"
                      }
                      size="sm"
                    >
                      {`Alarme < ${formatCurrencyBrl(priceAlarm.targetPrice)}`}
                    </Badge>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Row 2: Simple Thin Progress Bar */}
          {product.minStock > 0 && !isPendingValidity && (
            <div
              className={`w-full h-1 bg-base-300/30 rounded-full overflow-hidden ${
                isArchived ? "opacity-40" : ""
              }`}
            >
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  isArchived ? "bg-base-content/40" : progressColor
                }`}
                style={{ width: `${Math.min(stockPercent, 100)}%` }}
              />
            </div>
          )}

          {/* Row 3: Quantity, Equivalence, Brand Chips, and Actions */}
          <div
            className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 -mt-1 relative"
            data-testid={`product-card-footer-${product.id}`}
          >
            <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 min-w-0">
              <span
                className="text-sm font-bold text-base-content tabular-nums"
                data-testid={`product-quantity-equivalence-${product.id}`}
              >
                {formatDecimalPtBr(equivalence.totalQuantity, 2)} {equivalence.formattedUnit}
                {equivalence.packCount !== null &&
                  equivalence.dominantPackSize !== null &&
                  product.quantity > 0 && (
                    <>
                      {" · "}
                      <span className="text-primary font-semibold">
                        {equivalence.isApproximate ? "≈ " : ""}
                        {formatDecimalPtBr(equivalence.packCount, 2)} {equivalence.dominantPackLabel}{" "}
                        de {formatDecimalPtBr(equivalence.dominantPackSize, 2)}{" "}
                        {equivalence.dominantPackUnit}
                      </span>
                    </>
                  )}
                {isArchived ? " · Em arquivo" : ""}
              </span>
              {product.minStock > 0 && !isPendingValidity && !isArchived && (
                <span className="text-sm font-bold tabular-nums text-base-content/75 select-none">
                  {stockPercent}%
                </span>
              )}
            </div>

            {!isArchived && (activeBrands.length > 0 || depletedBrands.length > 0) && (
              <div
                className="w-full flex flex-wrap items-center gap-1.5"
                data-testid={`product-brand-chips-${product.id}`}
              >
                {activeBrands.map((brand) => (
                  <span
                    key={`active-${brand.marca}`}
                    className="inline-flex items-center gap-1 rounded-full border border-base-300 bg-base-200/70 px-2 py-0.5 text-xs font-medium text-base-content tabular-nums"
                    data-testid={`product-brand-chip-${product.id}`}
                  >
                    <TagOutlined className="text-[11px] text-base-content/70" aria-hidden="true" />
                    <span>
                      {brand.marca} {formatDecimalPtBr(brand.quantidade, 2)}{" "}
                      {formatCompactUnit(brand.unidade)}
                    </span>
                  </span>
                ))}
                {depletedBrands.map((brand) => (
                  <span
                    key={`depleted-${brand.marca}`}
                    className="inline-flex items-center gap-1 rounded-full border border-base-300/70 bg-base-200/40 px-2 py-0.5 text-xs font-medium text-base-content/60 tabular-nums"
                    data-testid={`product-brand-chip-depleted-${product.id}`}
                  >
                    <TagOutlined className="text-[11px] text-base-content/50" aria-hidden="true" />
                    <span>
                      {brand.marca} 0 {formatCompactUnit(brand.unidade)}
                    </span>
                  </span>
                ))}
              </div>
            )}

            {!isArchived && (
              <div className="flex items-center gap-1.5">
                {activeLots.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(event) => {
                      event.stopPropagation();
                      setLotsExpanded((prev) => !prev);
                    }}
                    aria-expanded={lotsExpanded}
                    aria-label={`Lotes de ${product.name}`}
                    data-testid={`product-lots-toggle-${product.id}`}
                    className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-2.5 bg-primary/10 hover:bg-primary/20 border border-primary/25 text-primary text-xs font-semibold gap-1.5"
                  >
                    <svg
                      className="w-3.5 h-3.5 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 3l9 4.5-9 4.5-9-4.5L12 3zm0 9l9 4.5-9 4.5-9-4.5m18-4.5l-9 4.5-9-4.5"
                      />
                    </svg>
                    <span>Lotes ({activeLots.length})</span>
                    <DownOutlined
                      className={`text-[10px] transition-transform ${lotsExpanded ? "rotate-180" : ""}`}
                      aria-hidden="true"
                    />
                  </Button>
                )}
                {/* Consume Button */}
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isOut}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (isOut) return;
                    handleConsumeClick();
                  }}
                  onMouseDown={(event) => {
                    event.stopPropagation();
                    if (isOut) return;
                    handleConsumePointerDown();
                  }}
                  onMouseUp={(event) => {
                    event.stopPropagation();
                    clearLongPress();
                  }}
                  onMouseLeave={clearLongPress}
                  onTouchStart={(event) => {
                    event.stopPropagation();
                    if (isOut) return;
                    handleConsumePointerDown();
                  }}
                  onTouchEnd={(event) => {
                    event.stopPropagation();
                    event.preventDefault();
                    clearLongPress();
                    if (isOut) return;
                    if (longPressTriggeredRef.current) {
                      longPressTriggeredRef.current = false;
                      return;
                    }
                    onConsume(product);
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (isOut) return;
                    onOpenCustomConsume(product);
                  }}
                  aria-label={`Consumir ${product.name}`}
                  className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-2.5 bg-base-200 hover:bg-base-300 border border-base-300 text-xs font-semibold tabular-nums disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  Consumir -{formatDecimalPtBr(product.portionSize ?? 1)}
                </Button>
              </div>
            )}

            {/* Icons Actions */}
            <div
              className="flex flex-wrap items-center justify-end gap-0.5 ml-auto"
              data-testid={`product-card-actions-${product.id}`}
            >
              {isArchived ? (
                <>
                  {onRestore && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={restoring}
                      onClick={(event) => {
                        event.stopPropagation();
                        setRestoring(true);
                        void Promise.resolve(onRestore(product)).finally(() => {
                          setRestoring(false);
                        });
                      }}
                      aria-label={`Restaurar ${product.name}`}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 border archive-chip font-semibold gap-1.5"
                      data-testid={`product-restore-button-${product.id}`}
                    >
                      <ArchiveRestoreIcon className="w-4 h-4 shrink-0" />
                      <span>{restoring ? "Restaurando..." : "Restaurar"}</span>
                    </Button>
                  )}
                  {onViewHistory && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={(event) => {
                        event.stopPropagation();
                        onViewHistory(product);
                      }}
                      aria-label={`Histórico de ${product.name}`}
                      className="h-11 w-11 min-h-11 sm:h-8 sm:w-8 sm:min-h-8 p-0 opacity-70 hover:opacity-100"
                      title="Histórico de consumo"
                    >
                      <BarChartOutlined className="text-base" />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(event) => {
                      event.stopPropagation();
                      setConfirmDeleteOpen(true);
                    }}
                    aria-label={`Remover ${product.name}`}
                    className="h-11 w-11 min-h-11 sm:h-8 sm:w-8 sm:min-h-8 p-0 text-error/70 hover:text-error hover:bg-error/10"
                    title="Remover"
                  >
                    <DeleteOutlined className="text-base" />
                  </Button>
                </>
              ) : (
                <>
                  {isPendingValidity && onCardClick ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={(event) => {
                        event.stopPropagation();
                        onCardClick(product);
                      }}
                      aria-label={`Definir validade de ${product.name}`}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-2 text-xs font-semibold text-error border border-error/40"
                    >
                      Definir validade
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(event) => {
                      event.stopPropagation();
                      onAddToList(product);
                    }}
                    aria-label={`Adicionar ${product.name} na lista`}
                    className="h-11 w-11 min-h-11 sm:h-8 sm:w-8 sm:min-h-8 p-0"
                    title="Adicionar na lista"
                  >
                    <ShoppingCartOutlined className="text-base" />
                  </Button>
                  {onConfigureAlarm && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={(event) => {
                        event.stopPropagation();
                        onConfigureAlarm(product);
                      }}
                      aria-label={`Configurar alarme de preço de ${product.name}`}
                      className={`h-11 w-11 min-h-11 sm:h-8 sm:w-8 sm:min-h-8 p-0 ${
                        priceAlarm?.active
                          ? isPriceBelowTarget(priceAlarm.lastCheckedPrice, priceAlarm.targetPrice)
                            ? "text-success"
                            : "text-warning"
                          : "opacity-70 hover:opacity-100"
                      }`}
                      title="Alarme de preço"
                      data-testid={`product-alarm-button-${product.id}`}
                    >
                      {priceAlarm?.active ? (
                        <BellFilled className="text-base" />
                      ) : (
                        <BellOutlined className="text-base" />
                      )}
                    </Button>
                  )}
                  {onViewHistory && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={(event) => {
                        event.stopPropagation();
                        onViewHistory(product);
                      }}
                      aria-label={`Histórico de ${product.name}`}
                      className="h-11 w-11 min-h-11 sm:h-8 sm:w-8 sm:min-h-8 p-0 opacity-70 hover:opacity-100"
                      title="Histórico de consumo"
                    >
                      <BarChartOutlined className="text-base" />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(event) => {
                      event.stopPropagation();
                      onEdit(product);
                    }}
                    aria-label={`Editar ${product.name}`}
                    className="h-11 w-11 min-h-11 sm:h-8 sm:w-8 sm:min-h-8 p-0 opacity-70 hover:opacity-100"
                    title="Editar"
                  >
                    <EditOutlined className="text-base" />
                  </Button>
                  {onArchive && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={(event) => {
                        event.stopPropagation();
                        setConfirmArchiveOpen(true);
                      }}
                      aria-label={`Arquivar ${product.name}`}
                      className="h-11 w-11 min-h-11 sm:h-8 sm:w-8 sm:min-h-8 p-0 text-base-content/70 hover:text-base-content"
                      title="Arquivar"
                      data-testid={`product-archive-button-${product.id}`}
                    >
                      <ArchiveIcon className="w-4 h-4" />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(event) => {
                      event.stopPropagation();
                      setConfirmDeleteOpen(true);
                    }}
                    aria-label={`Remover ${product.name}`}
                    className="h-11 w-11 min-h-11 sm:h-8 sm:w-8 sm:min-h-8 p-0 text-error/60 hover:text-error hover:bg-error/10"
                    title="Remover"
                  >
                    <DeleteOutlined className="text-base" />
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Optional: Auto-consume mini info if exists, very subtle */}
          {!isArchived && autoConsumeLabel && (
            <div className="flex items-center gap-1 text-xs text-base-content/75 -mt-1">
              <span>{autoConsumeLabel}</span>
              {runoutDays !== null && (
                <span className={runoutDays <= 3 ? "text-error font-bold" : ""}>
                  · dura ~{runoutDays}d
                </span>
              )}
            </div>
          )}

          {!isArchived && lotsExpanded && activeLots.length > 0 && (
            <div
              className="mt-2 pt-2 border-t border-base-300 space-y-2"
              onClick={(event) => event.stopPropagation()}
              data-testid={`product-lots-drawer-${product.id}`}
            >
              <p className="text-xs text-base-content/70">
                Lotes ativos (FIFO automático no botão acima)
              </p>
              <div className="space-y-2">
                {activeLots.map((lot) => {
                  const lotUnit = formatCompactUnit(lot.unidade || product.unit);
                  const lotPackSize =
                    lot.pack_size !== null && lot.pack_size !== undefined && lot.pack_size > 0
                      ? lot.pack_size
                      : null;
                  const lotPackUnit = formatCompactUnit(lot.pack_unit ?? lot.unidade ?? product.unit);
                  const lotPackCount = lotPackSize
                    ? Math.round((lot.quantidade_restante / lotPackSize) * 100) / 100
                    : null;
                  const unitCost =
                    lot.custo_unitario !== null && lot.custo_unitario !== undefined
                      ? lot.custo_unitario
                      : lot.custo_total !== null &&
                          lot.custo_total !== undefined &&
                          lot.quantidade_inicial > 0
                        ? lot.custo_total / lot.quantidade_inicial
                        : null;
                  const formattedValidity = lot.data_validade
                    ? new Date(
                        lot.data_validade.length === 10
                          ? `${lot.data_validade}T00:00:00`
                          : lot.data_validade,
                      ).toLocaleDateString("pt-BR")
                    : "Sem validade";
                  const stepAmount = Math.min(
                    lot.quantidade_restante,
                    Math.max(0.0001, product.portionSize ?? 1),
                  );
                  const brandLabel = lot.marca?.trim() || "Sem marca";

                  return (
                    <div
                      key={lot.id}
                      className="rounded-lg border border-base-300 bg-base-100 p-2.5 flex items-center justify-between gap-2"
                      data-testid={`lot-row-${lot.id}`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <Badge variant="info" size="sm" className="gap-1 font-semibold">
                            <TagOutlined aria-hidden="true" />
                            <span>{brandLabel}</span>
                          </Badge>
                          <span className="font-semibold text-base-content tabular-nums">
                            {lotPackSize && lotPackCount !== null
                              ? `${formatDecimalPtBr(lotPackCount, 2)}× ${formatDecimalPtBr(lotPackSize, 2)} ${lotPackUnit} · Restam ${formatDecimalPtBr(lot.quantidade_restante, 2)} ${lotUnit}`
                              : `Restam ${formatDecimalPtBr(lot.quantidade_restante, 2)} ${lotUnit}`}
                            {lot.pack_label && !lotPackSize
                              ? ` (${formatCompactPackLabel(lot.pack_label)})`
                              : ""}
                          </span>
                        </div>
                        <p className="text-xs text-base-content/70 tabular-nums">
                          Val: {formattedValidity}
                          {unitCost !== null && unitCost > 0
                            ? ` · R$ ${unitCost.toFixed(2).replace(".", ",")}/${lotUnit}`
                            : ""}
                        </p>
                      </div>
                      {onConsumeLot && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={(event) => {
                            event.stopPropagation();
                            onConsumeLot(product, lot, stepAmount);
                          }}
                          aria-label={`Baixar lote ${brandLabel} de ${product.name}`}
                          data-testid={`lot-consume-button-${lot.id}`}
                          className="min-h-11 sm:min-h-8 px-2.5 border border-base-300 bg-base-200/70 hover:bg-base-300 text-xs font-semibold tabular-nums shrink-0"
                        >
                          {`Baixar -${formatDecimalPtBr(stepAmount, 2)}`}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </CardBody>

      {confirmArchiveOpen && onArchive && (
        <ArchiveConfirmModal
          open={confirmArchiveOpen}
          onClose={() => setConfirmArchiveOpen(false)}
          itemName={product.name}
          onConfirm={() => onArchive(product)}
        />
      )}

      {confirmDeleteOpen && (
        <Drawer
          open={confirmDeleteOpen}
          onClose={() => setConfirmDeleteOpen(false)}
          title="Remover produto"
          subtitle={product.name}
        >
          <div className="space-y-4">
            <p className="text-sm text-base-content/80">
              Tem certeza que deseja remover <strong>{product.name}</strong> do estoque? Esta ação
              não pode ser desfeita.
            </p>
            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                className="flex-1"
                onClick={() => setConfirmDeleteOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="flex-1 bg-error text-error-content hover:bg-error/80"
                onClick={handleConfirmDelete}
              >
                Remover
              </Button>
            </div>
          </div>
        </Drawer>
      )}
    </Card>
  );
};
