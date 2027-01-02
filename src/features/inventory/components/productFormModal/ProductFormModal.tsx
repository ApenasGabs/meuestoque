import type { FormEvent, ReactElement } from "react";
import { useState } from "react";
import { Badge } from "../../../../components/Badge/Badge";
import { Button } from "../../../../components/Button/Button";
import { Checkbox } from "../../../../components/Checkbox/Checkbox";
import { Drawer } from "../../../../components/Drawer/Drawer";
import { Fieldset } from "../../../../components/Fieldset/Fieldset";
import { ArchiveIcon } from "../../../../components/Icons/ArchiveIcon";
import { ArchiveRestoreIcon } from "../../../../components/Icons/ArchiveRestoreIcon";
import { Input } from "../../../../components/Input/Input";
import { Label } from "../../../../components/Label/Label";
import { Select } from "../../../../components/Select/Select";
import type { InventoryCategory, InventoryProduct } from "../../types";
import { ArchiveConfirmModal } from "../archiveConfirmModal/ArchiveConfirmModal";
import { PriceHistorySection } from "../priceHistory/PriceHistorySection";
import {
  findMatchingAlarmForItem,
  formatCurrencyBrl,
} from "../../../../services/priceAlarmService";
import { useExpiryAlertStore } from "../../../../stores/expiryAlertStore";
import { useGroupStore } from "../../../../stores/groupStore";
import { usePriceAlarmStore } from "../../../../stores/priceAlarmStore";
import { useStockStore } from "../../../../stores/stockStore";
import type { Unit } from "../../../../types/inventory.types";
import { toUnit, UNITS } from "../../../../types/inventory.types";
import { formatCompactUnit } from "../../../../domain/packEquivalence";
import { formatDecimalPtBr } from "../../../../utils/formatters";
import {
  getStockExpiryBadgeInfo,
  normalizeExpiryAlertWindow,
  type ExpiryAlertWindow,
} from "../../../../utils/stockStatus";

interface ProductFormModalProps {
  open: boolean;
  product: InventoryProduct | null;
  categories: InventoryCategory[];
  onClose: () => void;
  onSave: (product: Omit<InventoryProduct, "id">, productId?: string) => void;
  onAddCategory: (name: string) => string;
  /**
   * Optional callback invoked when the user explicitly re-enables expiration tracking
   * for a stock item that was previously flagged as "Não se aplica" (Spec Gap 7 — Undo).
   */
  onMarkPerishable?: (productId: string) => Promise<void> | void;
  /** Optional callback to archive an existing stock item */
  onArchive?: (productId: string) => Promise<void> | void;
  /** Optional callback to restore an archived stock item */
  onRestore?: (productId: string) => Promise<void> | void;
  expiryAlertWindow?: Partial<ExpiryAlertWindow>;
}

/**
 * Calculates estimated days until stock runs out based on consumption config.
 */
const calculateRunoutDays = (
  quantity: number,
  consumeValue: number,
  consumeFrequency: "daily" | "weekly" | "monthly",
  portionSize: number,
): number | null => {
  if (consumeValue <= 0 || quantity <= 0) return null;
  const dailyConsumption =
    consumeFrequency === "daily"
      ? consumeValue * portionSize
      : consumeFrequency === "weekly"
        ? (consumeValue * portionSize) / 7
        : (consumeValue * portionSize) / 30;
  if (dailyConsumption <= 0) return null;
  return Math.floor(quantity / dailyConsumption);
};

const FREQUENCY_LABELS: Record<string, string> = {
  daily: "por dia",
  weekly: "por semana",
  monthly: "por mês",
};

/**
 * Modal/Drawer component for creating or editing inventory products.
 * 
 * Features:
 * - Basic product info (name, quantity, min stock, unit)
 * - Composite unit support (packs, boxes) with conversion factors
 * - Auto-consumption configuration with runout prediction
 * - Validity date management with "pending" state tracking
 * - Category selection and creation
 * - Price history integration for existing products
 * 
 * @param props.open - Whether the modal is visible
 * @param props.product - Product data to edit, or null for new product
 * @param props.categories - List of available categories
 * @param props.onClose - Callback when modal is dismissed
 * @param props.onSave - Callback when product is saved
 * @param props.onAddCategory - Callback to create a new category
 */
export const ProductFormModal = ({
  open,
  product,
  categories,
  onClose,
  onSave,
  onAddCategory,
  onMarkPerishable,
  onArchive,
  onRestore,
  expiryAlertWindow,
}: ProductFormModalProps): ReactElement => {
  const [name, setName] = useState<string>(product?.name ?? "");
  const [quantity, setQuantity] = useState<string>(String(product?.quantity ?? 0));
  const [minStock, setMinStock] = useState<string>(String(product?.minStock ?? 1));
  const [unit, setUnit] = useState<Unit | "outro">(product?.unit ?? "Un");
  const [portionSize, setPortionSize] = useState<string>(String(product?.portionSize ?? 1));
  const [compositeUnit, setCompositeUnit] = useState<boolean>(Boolean(product?.compositeUnit));
  const [categoryId, setCategoryId] = useState<string>(
    product?.categoryId ?? categories[0]?.id ?? "",
  );
  const [validityDate, setValidityDate] = useState<string>(product?.validityDate ?? "");
  const [needsValidity, setNeedsValidity] = useState<boolean>(product?.needsValidity ?? !product);
  const [packLabel, setPackLabel] = useState<string>(product?.packLabel ?? "");
  const [packSize, setPackSize] = useState<string>(
    product?.packSize ? String(product.packSize) : "",
  );
  const [lotBrand, setLotBrand] = useState<string>("");
  const [useNewCategory, setUseNewCategory] = useState<boolean>(false);
  const [newCategoryName, setNewCategoryName] = useState<string>("");
  const [customUnit, setCustomUnit] = useState<string>("");
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState<boolean>(false);
  const [archiveActionPending, setArchiveActionPending] = useState<boolean>(false);

  const groupId = useGroupStore((state) => state.groupId);
  const storeAlertDays = useExpiryAlertStore((state) => state.expiryAlertDays);
  const storeAlertHours = useExpiryAlertStore((state) => state.expiryAlertHours);
  const resolvedAlertWindow = normalizeExpiryAlertWindow({
    days: expiryAlertWindow?.days ?? storeAlertDays,
    hours:
      expiryAlertWindow?.hours !== undefined
        ? expiryAlertWindow.hours
        : storeAlertHours,
  });
  const stockItems = useStockStore((state) => state.items);
  const priceAlarms = usePriceAlarmStore((state) => state.alarms);
  const upsertAlarm = usePriceAlarmStore((state) => state.upsertAlarm);
  const deleteAlarm = usePriceAlarmStore((state) => state.deleteAlarm);
  const checkAlarms = usePriceAlarmStore((state) => state.checkAlarms);

  const existingPriceAlarm = product
    ? findMatchingAlarmForItem(priceAlarms, {
        groupId,
        sourceType: "stock",
        sourceItemId: product.id,
        itemName: product.name,
      })
    : null;

  const [alarmTargetDraft, setAlarmTargetDraft] = useState<string>(
    existingPriceAlarm ? existingPriceAlarm.targetPrice.toFixed(2).replace(".", ",") : "",
  );
  const [alarmError, setAlarmError] = useState<string | null>(null);

  // Auto-consumption state
  const [autoConsumeEnabled, setAutoConsumeEnabled] = useState<boolean>(
    (product?.consumeValue ?? 0) > 0,
  );
  const [consumeFrequency, setConsumeFrequency] = useState<"daily" | "weekly" | "monthly">(
    product?.consumeFrequency ?? "daily",
  );
  const [consumeValue, setConsumeValue] = useState<string>(String(product?.consumeValue ?? 1));
  const [autoAddToList, setAutoAddToList] = useState<boolean>(product?.autoAddToList ?? true);

  // Runout prediction
  const runoutDays = autoConsumeEnabled
    ? calculateRunoutDays(
        Number(quantity),
        Number(consumeValue),
        consumeFrequency,
        Math.max(0.0001, Number(portionSize) || 1),
      )
    : null;

  const expiryPreview =
    !needsValidity && !product?.naoAplicaValidade
      ? getStockExpiryBadgeInfo(
          {
            quantity: Number(quantity),
            validityDate: validityDate.trim() || null,
            validadeNaoAplica: product?.naoAplicaValidade,
          },
          resolvedAlertWindow,
        )
      : null;

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    const trimmedName = name.trim();
    if (!trimmedName) {
      return;
    }

    let finalCategoryId = categoryId;

    if (useNewCategory && newCategoryName.trim()) {
      finalCategoryId = onAddCategory(newCategoryName.trim());
    }

    const resolvedUnit = unit === "outro" ? toUnit(customUnit) : toUnit(unit);
    const parsedQty = Math.max(0, Number(quantity) || 0);
    const parsedPackSize = Number(packSize);
    const hasInitialLotPack = !product && Number.isFinite(parsedPackSize) && parsedPackSize > 0;
    const finalQuantity = hasInitialLotPack
      ? Math.round(parsedQty * parsedPackSize * 10000) / 10000
      : parsedQty;

    const payload: Omit<InventoryProduct, "id"> = {
      name: trimmedName,
      quantity: finalQuantity,
      minStock: Number(minStock),
      unit: resolvedUnit,
      portionSize: Math.max(0.0001, Number(portionSize) || 1),
      compositeUnit: hasInitialLotPack || compositeUnit,
      categoryId: finalCategoryId,
      validityDate: validityDate.trim() || null,
      needsValidity,
      packLabel: hasInitialLotPack ? packLabel.trim() || "pct" : packLabel.trim() || undefined,
      packSize: hasInitialLotPack
        ? parsedPackSize
        : compositeUnit
          ? Math.max(0.0001, parsedPackSize || 1)
          : undefined,
      packUnit: hasInitialLotPack ? resolvedUnit : undefined,
      brand: !product ? lotBrand.trim() || undefined : undefined,
      autoAddToList: autoConsumeEnabled ? autoAddToList : false,
      consumeFrequency,
      consumeValue: autoConsumeEnabled ? Math.max(0, Number(consumeValue) || 0) : 0,
    };

    const trimmedAlarmDraft = alarmTargetDraft.trim();
    const parsedTarget = Number.parseFloat(trimmedAlarmDraft.replace(",", "."));
    if (trimmedAlarmDraft !== "" && (!Number.isFinite(parsedTarget) || parsedTarget <= 0)) {
      setAlarmError("Informe um limite de preço válido maior que zero ou deixe em branco.");
      return;
    }

    if (groupId) {
      if (trimmedAlarmDraft !== "") {
        void upsertAlarm({
          id: existingPriceAlarm?.id,
          groupId,
          sourceType: "stock",
          sourceItemId: product?.id ?? null,
          itemName: trimmedName,
          targetPrice: parsedTarget,
          active: true,
        }).then(() =>
          checkAlarms({
            groupId,
            stockItems,
          }),
        );
      } else if (existingPriceAlarm) {
        void deleteAlarm(existingPriceAlarm.id);
      }
    }

    onSave(payload, product?.id);
    onClose();
  };

  const resolvedUnitPreview = formatCompactUnit(unit === "outro" ? customUnit : unit);
  const parsedQtyPreview = Math.max(0, Number(quantity) || 0);
  const parsedPackPreview = Number(packSize);
  const hasInitialPackPreview =
    !product && Number.isFinite(parsedPackPreview) && parsedPackPreview > 0 && parsedQtyPreview > 0;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={product ? "Editar produto" : "Novo produto"}
      subtitle={
        product
          ? "Atualize os dados do produto base no estoque."
          : "Produto base sem marca e lote inicial opcional."
      }
      bodyClassName="flex-1 min-h-0 flex flex-col overflow-hidden p-0"
    >
      <form className="flex-1 min-h-0 flex flex-col" onSubmit={handleSubmit}>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
        <Fieldset legend="1. Produto base (sem marca)">
          <div>
            <Label htmlFor="product-name">Nome base do produto</Label>
            <Input
              id="product-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ex: Arroz Tipo 1"
              required
              data-testid="product-name"
            />
            <p className="text-xs text-base-content/65 mt-1">
              Variantes reais (ex: Arroz Integral) permanecem separadas.
            </p>
          </div>

          <div className={`grid ${product ? "grid-cols-3" : "grid-cols-2"} gap-3 mt-3`}>
            {product && (
              <div>
                <Label htmlFor="product-quantity">Qtd atual</Label>
                <Input
                  id="product-quantity"
                  type="number"
                  min="0"
                  step="any"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  data-testid="product-quantity"
                />
              </div>
            )}
            <div>
              <Label htmlFor="product-min">Mínimo</Label>
              <Input
                id="product-min"
                type="number"
                min="0"
                step="any"
                value={minStock}
                onChange={(event) => setMinStock(event.target.value)}
                data-testid="product-min"
              />
            </div>
            <div>
              <Label htmlFor="product-unit">Unidade base</Label>
              <Select
                id="product-unit"
                value={unit}
                onChange={(event) => setUnit(event.target.value as Unit | "outro")}
                data-testid="product-unit"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
                <option value="outro">Outro</option>
              </Select>
              {unit === "outro" && (
                <Input
                  className="mt-1"
                  value={customUnit}
                  placeholder="Digite a unidade"
                  onChange={(event) => setCustomUnit(event.target.value)}
                />
              )}
            </div>
          </div>
        </Fieldset>

        {!product && (
          <Fieldset legend="2. Lote inicial & marca (opcional)">
            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <Label htmlFor="product-lot-brand" className="mb-0">Marca deste lote</Label>
                  <Badge variant="default" size="sm" className="primary-soft-surface border">
                    Por lote
                  </Badge>
                </div>
                <Input
                  id="product-lot-brand"
                  value={lotBrand}
                  onChange={(event) => setLotBrand(event.target.value)}
                  placeholder="Ex: Camil (opcional)"
                  data-testid="product-lot-brand"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="product-quantity" className="mb-1.5 whitespace-nowrap">
                    Qtd comprada
                  </Label>
                  <Input
                    id="product-quantity"
                    type="number"
                    min="0"
                    step="any"
                    value={quantity}
                    onChange={(event) => setQuantity(event.target.value)}
                    data-testid="product-quantity"
                  />
                </div>
                <div>
                  <Label htmlFor="product-pack-size" className="mb-1.5 whitespace-nowrap">
                    Tamanho pacote
                  </Label>
                  <Input
                    id="product-pack-size"
                    type="number"
                    min="0"
                    step="any"
                    value={packSize}
                    onChange={(event) => setPackSize(event.target.value)}
                    placeholder={`Ex: 5 ${resolvedUnitPreview}`}
                    data-testid="product-pack-size"
                  />
                </div>
              </div>

              {hasInitialPackPreview && (
                <div
                  className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-xs font-semibold recipe-success-text tabular-nums"
                  data-testid="product-lot-total-preview"
                >
                  {`Total: ${formatDecimalPtBr(parsedQtyPreview * parsedPackPreview, 2)} ${resolvedUnitPreview} · ${formatDecimalPtBr(parsedQtyPreview, 2)} pct de ${formatDecimalPtBr(parsedPackPreview, 2)} ${resolvedUnitPreview}`}
                </div>
              )}
            </div>
          </Fieldset>
        )}

        {Boolean(product) && (
        <Fieldset legend="Embalagem (Rendimento)">
          <Checkbox
            checked={compositeUnit}
            onChange={(event) => setCompositeUnit(event.target.checked)}
            label="Informar rendimento por embalagem (ex: 1 pacote rende 5 kg)"
          />
          {compositeUnit && (
            <div className="grid grid-cols-2 gap-3 mt-3">
              <div>
                <Label htmlFor="product-pack-label">Nome da Embalagem</Label>
                <Input
                  id="product-pack-label"
                  value={packLabel}
                  onChange={(event) => setPackLabel(event.target.value)}
                  placeholder="Ex: pacote, caixa, fardo"
                />
              </div>
              <div>
                <Label htmlFor="product-pack-size-edit">
                  Rendimento ({unit || "un"})
                </Label>
                <Input
                  id="product-pack-size-edit"
                  type="number"
                  min="0.0001"
                  step="0.0001"
                  value={packSize}
                  onChange={(event) => setPackSize(event.target.value)}
                />
              </div>
            </div>
          )}
          <div className="mt-3">
            <Label htmlFor="product-portion-size">
              {compositeUnit
                ? "Fator de consumo (1 embalagem equivale a)"
                : "Porção de consumo padrão"}
            </Label>
            <Input
              id="product-portion-size"
              type="number"
              min="0.0001"
              step="0.0001"
              value={portionSize}
              onChange={(event) => setPortionSize(event.target.value)}
              data-testid="product-portion-size"
            />
            <p className="text-xs text-base-content/60 mt-1">
              {compositeUnit
                ? `Exemplo: Se a embalagem rende 12 ${unit || "un"}, consumir 1 baixa 1/12 da embalagem (aprox 0.083).`
                : `Consumo rápido sempre baixa este valor em ${unit || "un"}.`}
            </p>
          </div>
        </Fieldset>
        )}

        {/* === Auto-Consumption Section (Feature #11) === */}
        <Fieldset legend="🤖 Consumo Automático">
          <Checkbox
            checked={autoConsumeEnabled}
            onChange={(event) => setAutoConsumeEnabled(event.target.checked)}
            label="Ativar consumo automático"
          />
          {autoConsumeEnabled && (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="product-consume-value">Porções por ciclo</Label>
                  <Input
                    id="product-consume-value"
                    type="number"
                    min="0.1"
                    step="0.1"
                    value={consumeValue}
                    onChange={(event) => setConsumeValue(event.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="product-consume-frequency">Frequência</Label>
                  <Select
                    id="product-consume-frequency"
                    value={consumeFrequency}
                    onChange={(event) =>
                      setConsumeFrequency(
                        event.target.value as "daily" | "weekly" | "monthly",
                      )
                    }
                    options={[
                      { value: "daily", label: "Diário" },
                      { value: "weekly", label: "Semanal" },
                      { value: "monthly", label: "Mensal" },
                    ]}
                  />
                </div>
              </div>

              <Checkbox
                checked={autoAddToList}
                onChange={(event) => setAutoAddToList(event.target.checked)}
                label="Adicionar à lista automaticamente quando estoque baixo"
              />

              {/* Smart prediction panel (Feature #13) */}
              <div className="rounded-lg bg-base-200/50 border border-base-300 p-3 space-y-1">
                <p className="text-xs text-base-content/70">
                  📊 Este item consumirá{" "}
                  <strong>
                    {consumeValue} {compositeUnit ? "emb." : (unit === "outro" ? customUnit : unit) || "un"}.
                  </strong>{" "}
                  {FREQUENCY_LABELS[consumeFrequency]}.
                </p>
                {runoutDays !== null && (
                  <p
                    className={`text-xs font-medium ${
                      runoutDays <= 3
                        ? "text-error"
                        : runoutDays <= 7
                          ? "text-warning"
                          : "text-success"
                    }`}
                  >
                    {runoutDays <= 0
                      ? "⚠️ Estoque insuficiente! Reponha agora."
                      : runoutDays <= 3
                        ? `⚡ Com ${quantity} em estoque, durará apenas ~${runoutDays} dia${runoutDays !== 1 ? "s" : ""}. Reponha logo!`
                        : runoutDays <= 7
                          ? `⏰ Com ${quantity} em estoque, durará ~${runoutDays} dias.`
                          : `✅ Com ${quantity} em estoque, durará ~${runoutDays} dias.`}
                  </p>
                )}
              </div>
            </div>
          )}
        </Fieldset>

        <Fieldset legend="Validade">
          {/* Undo flow: if the item was marked "Não se aplica" via bulk action, allow
              the user to revert and start tracking validity again. */}
          {product?.naoAplicaValidade && onMarkPerishable && (
            <div className="mb-3 p-3 rounded-lg border border-info/40 bg-info/5 space-y-2">
              <p className="text-xs text-base-content/80">
                Este item está marcado como <strong>não perecível</strong>. Voltar a controlar
                validade reativa os alertas para este produto.
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (product?.id) {
                    void onMarkPerishable(product.id);
                  }
                }}
              >
                Tratar como perecível novamente
              </Button>
            </div>
          )}
          <Checkbox
            checked={needsValidity}
            onChange={(event) => setNeedsValidity(event.target.checked)}
            label="Pendente de validade"
            color="error"
          />
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <Label htmlFor="product-validity-date">Data de validade</Label>
              {expiryPreview && (
                <Badge
                  variant={expiryPreview.variant}
                  size="sm"
                  data-testid="product-form-expiry-badge"
                >
                  {expiryPreview.label}
                </Badge>
              )}
            </div>
            <Input
              id="product-validity-date"
              type="date"
              value={validityDate}
              onChange={(event) => {
                setValidityDate(event.target.value);
                if (event.target.value) {
                  setNeedsValidity(false);
                }
              }}
            />
            <p className="text-xs text-base-content/60 mt-1">
              Marque como pendente para pinhar o item no topo até a validade ser informada.
            </p>
            <p
              className="text-xs text-base-content/65 mt-1"
              data-testid="product-form-expiry-window-hint"
            >
              Limiar de alerta ativo: {resolvedAlertWindow.days}d
              {resolvedAlertWindow.hours !== null
                ? ` · ${resolvedAlertWindow.hours}h urgente`
                : ""}
            </p>
          </div>
        </Fieldset>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="product-category">Categoria</Label>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-11 sm:min-h-8"
              onClick={() => setUseNewCategory((previous) => !previous)}
            >
              {useNewCategory ? "Usar existente" : "Nova categoria"}
            </Button>
          </div>

          {useNewCategory ? (
            <Input
              value={newCategoryName}
              onChange={(event) => setNewCategoryName(event.target.value)}
              placeholder="Nome da nova categoria"
            />
          ) : (
            <Select
              id="product-category"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              options={categories.map((category) => ({
                value: category.id,
                label: category.name,
              }))}
            />
          )}
        </div>

        <Fieldset legend="Alarme de Preço">
          <div>
            <Label htmlFor="product-price-alarm-target">Avise-me abaixo de (R$)</Label>
            <div className="flex items-center gap-2">
              <Input
                id="product-price-alarm-target"
                value={alarmTargetDraft}
                onChange={(event) => {
                  setAlarmTargetDraft(event.target.value);
                  if (alarmError) setAlarmError(null);
                }}
                placeholder="Ex: 19,90 (opcional)"
                inputMode="decimal"
                data-testid="product-price-alarm-target"
              />
              {existingPriceAlarm && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-error shrink-0"
                  onClick={() => {
                    setAlarmTargetDraft("");
                    setAlarmError(null);
                    void deleteAlarm(existingPriceAlarm.id);
                  }}
                  data-testid="product-price-alarm-remove"
                >
                  Remover
                </Button>
              )}
            </div>
            {alarmError && (
              <p className="text-xs text-error mt-1" data-testid="product-price-alarm-error">
                {alarmError}
              </p>
            )}
            <p className="text-xs text-base-content/60 mt-1">
              {existingPriceAlarm
                ? `Alarme ativo para preços abaixo de ${formatCurrencyBrl(existingPriceAlarm.targetPrice)}.`
                : "Defina um valor limite para receber alertas quando o preço cair."}
            </p>
          </div>
        </Fieldset>

        {product?.id && !product.archivedAt && onArchive && (
          <div className="pt-3 border-t border-base-300 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-base-content/80">Arquivar item</p>
              <p className="text-xs text-base-content/60">
                Remove do estoque ativo preservando o histórico.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={archiveActionPending}
              onClick={() => setArchiveConfirmOpen(true)}
              className="border archive-chip gap-1.5 shrink-0 min-h-11 sm:min-h-8"
              data-testid="product-form-archive-btn"
            >
              <ArchiveIcon className="w-4 h-4" />
              <span>Arquivar</span>
            </Button>
          </div>
        )}

        {product?.id && Boolean(product.archivedAt) && onRestore && (
          <div className="p-3 rounded-lg border archive-surface flex items-center justify-between gap-3">
            <p className="text-xs font-medium">Este item está arquivado.</p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={archiveActionPending}
              onClick={() => {
                setArchiveActionPending(true);
                void Promise.resolve(onRestore(product.id))
                  .then(() => {
                    onClose();
                  })
                  .finally(() => {
                    setArchiveActionPending(false);
                  });
              }}
              className="border archive-chip gap-1.5 shrink-0 min-h-11 sm:min-h-8 font-semibold"
              data-testid="product-form-restore-btn"
            >
              <ArchiveRestoreIcon className="w-4 h-4" />
              <span>{archiveActionPending ? "Restaurando..." : "Restaurar"}</span>
            </Button>
          </div>
        )}

        {product?.id && <PriceHistorySection stockItemId={product.id} />}
        </div>

        <div className="shrink-0 px-4 py-3 sm:px-5 border-t border-base-300 bg-base-100 flex gap-2.5">
          <Button
            type="button"
            variant="ghost"
            className="flex-1 min-h-11 border border-base-300"
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="primary"
            className="flex-1 min-h-11"
            data-testid="product-save-button"
          >
            {product ? "Salvar" : "Salvar produto"}
          </Button>
        </div>
      </form>

      {product?.id && onArchive && (
        <ArchiveConfirmModal
          open={archiveConfirmOpen}
          onClose={() => setArchiveConfirmOpen(false)}
          itemName={product.name}
          onConfirm={async () => {
            setArchiveActionPending(true);
            try {
              await onArchive(product.id);
              onClose();
            } finally {
              setArchiveActionPending(false);
            }
          }}
        />
      )}
    </Drawer>
  );
};
