import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { CloseOutlined } from "@ant-design/icons";
import { Alert } from "../Alert/Alert";
import { Button } from "../Button/Button";
import { Label } from "../Label/Label";
import {
  adjustClosedListItem,
  type AdjustClosedListItemResult,
  type ItemRecord,
  type ShoppingListRecord,
} from "../../lib/webData";
import { acquireBodyScrollLock, releaseBodyScrollLock } from "../../utils/bodyScrollLock";
import { formatAuditTrail, hasAuditTrail } from "../../utils/auditTrail";
import { formatBrl, formatIsoDatePtBr } from "../../utils/formatters";

interface RetroactiveEditDrawerProps {
  open: boolean;
  list: ShoppingListRecord | null;
  item: ItemRecord | null;
  onClose: () => void;
  onSaved: (result: AdjustClosedListItemResult, itemName: string) => Promise<void> | void;
}

type DiscountMode = "brl" | "pct";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

const parseQuantityAndUnit = (
  item: Pick<ItemRecord, "quantidade_num" | "quantidade" | "unidade">,
): { quantity: number; unit: string } => {
  const rawText = (item.quantidade ?? "").trim();
  const numMatch = rawText.match(/^(\d+(?:[.,]\d+)?)/);
  const parsedFromText = numMatch ? Number.parseFloat(numMatch[1].replace(",", ".")) : Number.NaN;
  const quantity =
    item.quantidade_num !== null &&
    item.quantidade_num !== undefined &&
    Number.isFinite(item.quantidade_num) &&
    item.quantidade_num > 0
      ? item.quantidade_num
      : Number.isFinite(parsedFromText) && parsedFromText > 0
        ? parsedFromText
        : 1;

  const unitMatch = rawText.match(/^\d+(?:[.,]\d+)?\s+(.+)$/);
  const unit = item.unidade?.trim() || unitMatch?.[1]?.trim() || "Un";

  return { quantity, unit };
};

const parseDecimalInput = (raw: string): number | null => {
  const normalized = raw.trim().replace(",", ".");
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
};

const roundMoney = (value: number): number => Math.round(value * 100) / 100;

/**
 * Responsive bottom-sheet (mobile) / modal dialog (desktop) for retroactive
 * editing of a bought item's quantity, gross price, and discount (R$ or %)
 * in a closed shopping list.
 */
export const RetroactiveEditDrawer = ({
  open,
  list,
  item,
  onClose,
  onSaved,
}: RetroactiveEditDrawerProps): ReactElement | null => {
  const titleId = useId();
  const qtyInputId = useId();
  const priceInputId = useId();
  const discountInputId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [quantityDraft, setQuantityDraft] = useState<string>("");
  const [priceDraft, setPriceDraft] = useState<string>("");
  const [discountMode, setDiscountMode] = useState<DiscountMode>("brl");
  const [discountDraft, setDiscountDraft] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const initialParsed = useMemo(() => {
    if (!item) {
      return {
        quantity: 1,
        unit: "Un",
        netTotal: null as number | null,
        discount: 0,
        grossTotal: null as number | null,
      };
    }
    const { quantity, unit } = parseQuantityAndUnit(item);
    const rawNet = item.preco_total ?? item.preco ?? null;
    const netTotal =
      rawNet !== null && Number.isFinite(rawNet) && rawNet >= 0 ? roundMoney(rawNet) : null;
    const rawDiscount = Number(item.desconto ?? 0);
    const discount =
      Number.isFinite(rawDiscount) && rawDiscount > 0 ? roundMoney(rawDiscount) : 0;
    const grossTotal =
      netTotal !== null ? roundMoney(netTotal + discount) : null;

    return {
      quantity,
      unit,
      netTotal,
      discount,
      grossTotal,
    };
  }, [item]);

  useEffect(() => {
    if (!open || !item) return;
    setQuantityDraft(String(initialParsed.quantity));
    setPriceDraft(
      initialParsed.grossTotal !== null ? initialParsed.grossTotal.toFixed(2) : "",
    );
    setDiscountMode("brl");
    setDiscountDraft(
      initialParsed.discount > 0 ? initialParsed.discount.toFixed(2) : "",
    );
    setSubmitting(false);
    setError(null);
  }, [open, item, initialParsed]);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    acquireBodyScrollLock();

    const focusTimer = window.setTimeout(() => {
      const container = dialogRef.current;
      if (!container) return;
      const firstFocusable = container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        container.focus();
      }
    }, 0);

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && !submitting) {
        onClose();
        return;
      }

      if (event.key !== "Tab" || !dialogRef.current) return;

      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      if (focusable.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      releaseBodyScrollLock();
      if (previousFocusRef.current && document.contains(previousFocusRef.current)) {
        previousFocusRef.current.focus();
      }
    };
  }, [open, onClose, submitting]);

  const parsedQuantity = parseDecimalInput(quantityDraft);
  const parsedGross = parseDecimalInput(priceDraft);
  const parsedDiscountInput = parseDecimalInput(discountDraft);

  const isQuantityValid =
    parsedQuantity !== null && Number.isFinite(parsedQuantity) && parsedQuantity > 0;
  const isGrossValid =
    parsedGross === null || (Number.isFinite(parsedGross) && parsedGross >= 0);

  const normalizedGross =
    parsedGross !== null && Number.isFinite(parsedGross) && parsedGross >= 0
      ? roundMoney(parsedGross)
      : null;

  const isDiscountInputValid =
    parsedDiscountInput === null ||
    (Number.isFinite(parsedDiscountInput) &&
      parsedDiscountInput >= 0 &&
      (discountMode === "pct" ? parsedDiscountInput <= 100 : true));

  const resolvedDiscountBrl = useMemo(() => {
    if (normalizedGross === null) return 0;
    if (parsedDiscountInput === null || !Number.isFinite(parsedDiscountInput)) return 0;
    if (parsedDiscountInput <= 0) return 0;
    if (discountMode === "pct") {
      return roundMoney(normalizedGross * (Math.min(100, parsedDiscountInput) / 100));
    }
    return roundMoney(parsedDiscountInput);
  }, [normalizedGross, parsedDiscountInput, discountMode]);

  const discountExceedsGross =
    normalizedGross !== null &&
    isDiscountInputValid &&
    resolvedDiscountBrl > normalizedGross + 0.001;

  const hasDiscountWithoutGross =
    normalizedGross === null &&
    parsedDiscountInput !== null &&
    Number.isFinite(parsedDiscountInput) &&
    parsedDiscountInput > 0;

  const normalizedNet = useMemo(() => {
    if (normalizedGross === null) return null;
    if (discountExceedsGross) return null;
    return roundMoney(Math.max(0, normalizedGross - resolvedDiscountBrl));
  }, [normalizedGross, discountExceedsGross, resolvedDiscountBrl]);

  const isPriceValid = isGrossValid && isDiscountInputValid && !discountExceedsGross && !hasDiscountWithoutGross;

  const quantityChanged =
    isQuantityValid && Math.abs((parsedQuantity as number) - initialParsed.quantity) > 0.0001;

  const priceCleared = initialParsed.netTotal !== null && normalizedGross === null;
  const grossChanged =
    (initialParsed.grossTotal === null && normalizedGross !== null) ||
    (initialParsed.grossTotal !== null &&
      normalizedGross !== null &&
      Math.abs(normalizedGross - initialParsed.grossTotal) > 0.001);
  const discountChanged = Math.abs(resolvedDiscountBrl - initialParsed.discount) > 0.001;
  const priceChanged = priceCleared || grossChanged || discountChanged;

  const hasChanges = quantityChanged || priceChanged;

  const projectedUnitPrice = useMemo(() => {
    if (!isQuantityValid || !parsedQuantity || normalizedNet === null) return null;
    return normalizedNet / parsedQuantity;
  }, [isQuantityValid, parsedQuantity, normalizedNet]);

  const projectedListTotal = useMemo(() => {
    if (!list) return null;
    const currentListTotal = list.total ?? 0;
    const previousItemTotal = initialParsed.netTotal ?? 0;
    const nextItemTotal = normalizedNet ?? 0;
    const nextTotal = Math.max(0, currentListTotal - previousItemTotal + nextItemTotal);
    const hasAnyValue = normalizedNet !== null || nextTotal > 0;
    return hasAnyValue ? roundMoney(nextTotal) : null;
  }, [list, initialParsed.netTotal, normalizedNet]);

  const showAuditBox = item ? hasAuditTrail(item) : false;
  const formattedAudit = item && showAuditBox ? formatAuditTrail(item) : null;

  if (!open || !item || !list) return null;

  const purchaseTitle = list.closed_purchase_date
    ? `Compra de ${formatIsoDatePtBr(list.closed_purchase_date)}`
    : "Compra finalizada";

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (submitting) return;

    if (!isQuantityValid || !parsedQuantity) {
      setError("Informe uma quantidade válida maior que zero.");
      return;
    }

    if (hasDiscountWithoutGross) {
      setError("Informe o valor bruto do item para aplicar desconto.");
      return;
    }

    if (discountExceedsGross) {
      setError("O desconto não pode ser maior que o valor bruto do item.");
      return;
    }

    if (!isPriceValid) {
      setError("Informe valores válidos para preço e desconto.");
      return;
    }

    if (!hasChanges) {
      setError("Altere a quantidade, o preço ou o desconto antes de salvar.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const result = await adjustClosedListItem({
        itemId: item.id,
        quantidadeNum: parsedQuantity,
        ...(priceCleared
          ? { clearPrice: true }
          : normalizedGross !== null && normalizedNet !== null
            ? {
                precoBruto: normalizedGross,
                desconto: resolvedDiscountBrl,
                precoTotal: normalizedNet,
              }
            : {}),
      });
      await onSaved(result, item.nome);
      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Falha ao atualizar item retroativamente.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
      data-testid="retroactive-edit-backdrop"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full sm:max-w-[480px] max-h-[94dvh] sm:max-h-[85dvh] bg-base-100 text-base-content rounded-t-2xl sm:rounded-2xl border border-base-300 shadow-lg flex flex-col overflow-hidden outline-none"
        data-testid="retroactive-edit-drawer"
      >
        <div className="sm:hidden flex justify-center pt-1.5 pb-0.5 shrink-0">
          <span className="h-1 w-10 rounded-full bg-base-300" aria-hidden="true" />
        </div>

        <header className="px-4 pt-1 pb-2 sm:px-5 sm:pt-4 sm:pb-3 border-b border-base-300 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-bold text-lg sm:text-xl tracking-tight truncate">
              Editar item retroativamente
            </h2>
            <p className="text-xs text-base-content/70 mt-0.5 truncate">
              {item.nome} · {purchaseTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn btn-ghost btn-sm btn-circle min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 shrink-0 -mr-1 text-base-content"
            aria-label="Fechar edição retroativa"
            data-testid="retroactive-edit-close"
          >
            <CloseOutlined aria-hidden="true" />
          </button>
        </header>

        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto overscroll-contain p-3 sm:p-5 space-y-2 sm:space-y-4">
            <Alert type="warning" testId="retroactive-edit-warning">
              <span className="text-xs sm:text-sm font-medium">
                Esta edição recalculará o total desta compra e sincronizará o saldo no estoque,
                congelados ou adega.
              </span>
            </Alert>

            {error && (
              <Alert type="error" testId="retroactive-edit-error">
                <span className="text-xs sm:text-sm">{error}</span>
              </Alert>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
              <div>
                <Label htmlFor={qtyInputId} size="sm" required className="block mb-0.5 sm:mb-1.5">
                  Quantidade
                </Label>
                <div className="relative flex items-center">
                  <input
                    id={qtyInputId}
                    type="number"
                    step="any"
                    min="0.0001"
                    inputMode="decimal"
                    className={`input input-bordered w-full pr-14 min-h-11 sm:min-h-10 tabular-nums ${
                      !isQuantityValid ? "input-error" : ""
                    }`}
                    value={quantityDraft}
                    onChange={(event) => {
                      setQuantityDraft(event.target.value);
                      if (error) setError(null);
                    }}
                    disabled={submitting}
                    data-testid="retroactive-edit-quantity-input"
                  />
                  <span className="absolute right-3 z-10 text-xs font-medium text-base-content/60 pointer-events-none">
                    {initialParsed.unit}
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-0.5 sm:mb-1.5">
                  <Label htmlFor={priceInputId} size="sm" className="block">
                    Valor Bruto (R$)
                  </Label>
                  {priceDraft.trim().length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-11 h-11 sm:min-h-0 sm:h-auto px-2 sm:px-1 text-xs text-primary hover:underline font-normal"
                      onClick={() => {
                        setPriceDraft("");
                        setDiscountDraft("");
                        if (error) setError(null);
                      }}
                      disabled={submitting}
                      data-testid="retroactive-edit-clear-price"
                    >
                      Limpar preço
                    </Button>
                  )}
                </div>
                <div className="relative flex items-center">
                  <span className="absolute left-3 z-10 text-xs font-medium text-base-content/60 pointer-events-none">
                    R$
                  </span>
                  <input
                    id={priceInputId}
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                    placeholder="0,00"
                    className={`input input-bordered w-full pl-9 min-h-11 sm:min-h-10 tabular-nums ${
                      !isGrossValid ? "input-error" : ""
                    }`}
                    value={priceDraft}
                    onChange={(event) => {
                      setPriceDraft(event.target.value);
                      if (error) setError(null);
                    }}
                    disabled={submitting}
                    data-testid="retroactive-edit-price-input"
                  />
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-0.5 sm:mb-1.5">
                <Label htmlFor={discountInputId} size="sm" className="block">
                  Desconto no item
                </Label>
                <div className="join">
                    <Button
                      type="button"
                      size="sm"
                      variant={discountMode === "brl" ? "primary" : "ghost"}
                      aria-pressed={discountMode === "brl"}
                      aria-label="Desconto em reais"
                      className={`join-item min-h-11 min-w-11 h-11 sm:min-h-7 sm:min-w-0 sm:h-7 px-3 sm:px-2 text-xs ${
                        discountMode === "brl" ? "" : "border border-base-300"
                      }`}
                      onClick={() => {
                        setDiscountMode("brl");
                        if (error) setError(null);
                      }}
                      disabled={submitting}
                      data-testid="retroactive-edit-discount-mode-brl"
                    >
                      R$
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={discountMode === "pct" ? "primary" : "ghost"}
                      aria-pressed={discountMode === "pct"}
                      aria-label="Desconto em percentual"
                      className={`join-item min-h-11 min-w-11 h-11 sm:min-h-7 sm:min-w-0 sm:h-7 px-3 sm:px-2 text-xs ${
                        discountMode === "pct" ? "" : "border border-base-300"
                      }`}
                      onClick={() => {
                        setDiscountMode("pct");
                        if (error) setError(null);
                      }}
                      disabled={submitting}
                      data-testid="retroactive-edit-discount-mode-pct"
                    >
                      %
                    </Button>
                </div>
              </div>
              <div className="relative flex items-center">
                <span className="absolute left-3 z-10 text-xs font-medium text-base-content/60 pointer-events-none">
                  {discountMode === "brl" ? "R$" : "%"}
                </span>
                <input
                  id={discountInputId}
                  type="number"
                  step="0.01"
                  min="0"
                  max={discountMode === "pct" ? "100" : undefined}
                  inputMode="decimal"
                  placeholder="0,00"
                  className={`input input-bordered w-full pl-9 min-h-11 sm:min-h-10 tabular-nums ${
                    !isDiscountInputValid || discountExceedsGross || hasDiscountWithoutGross
                      ? "input-error"
                      : ""
                  }`}
                  value={discountDraft}
                  onChange={(event) => {
                    setDiscountDraft(event.target.value);
                    if (error) setError(null);
                  }}
                  disabled={submitting}
                  data-testid="retroactive-edit-discount-input"
                />
              </div>
              {(discountExceedsGross || hasDiscountWithoutGross) && (
                <p className="text-xs text-error mt-1">
                  {hasDiscountWithoutGross
                    ? "Informe o valor bruto para aplicar desconto."
                    : "O desconto não pode ser maior que o valor bruto."}
                </p>
              )}
            </div>

            <div
              className="rounded-lg bg-base-200/70 border border-base-300 px-3 py-1.5 sm:py-2.5 text-xs text-base-content/75 space-y-0.5 sm:space-y-1 tabular-nums"
              data-testid="retroactive-edit-preview"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Valor bruto:{" "}
                  <strong className="text-base-content">
                    {normalizedGross !== null ? formatBrl(normalizedGross) : "Não informado"}
                  </strong>
                </span>
                <span>
                  Desconto:{" "}
                  <strong className={resolvedDiscountBrl > 0 ? "text-success" : "text-base-content"}>
                    {resolvedDiscountBrl > 0 ? `- ${formatBrl(resolvedDiscountBrl)}` : "R$ 0,00"}
                  </strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-base-300/60">
                <span>
                  Valor líquido:{" "}
                  <strong className="text-primary">
                    {normalizedNet !== null ? formatBrl(normalizedNet) : "Não informado"}
                  </strong>
                </span>
                <span>
                  Unitário líquido:{" "}
                  <strong className="text-base-content">
                    {projectedUnitPrice !== null
                      ? `${formatBrl(projectedUnitPrice)}/${initialParsed.unit}`
                      : "—"}
                  </strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-base-300/60">
                <span>Total da compra:</span>
                <strong className="text-base-content">
                  {projectedListTotal !== null ? formatBrl(projectedListTotal) : "Sem total"}
                </strong>
              </div>
            </div>

            {formattedAudit && (
              <div
                className="rounded-lg bg-base-200 border border-base-300 px-3 py-2 text-xs text-base-content/75"
                data-testid="retroactive-edit-audit-trail"
              >
                {formattedAudit.dateLabel} ·{" "}
                <span className="text-primary font-medium">por {formattedAudit.authorLabel}</span>
              </div>
            )}
          </div>

          <footer className="shrink-0 border-t border-base-300 px-4 py-2.5 sm:px-5 sm:py-3 bg-base-100 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              className="border border-base-300 min-h-11 sm:min-h-9"
              onClick={onClose}
              disabled={submitting}
              data-testid="retroactive-edit-cancel"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="min-h-11 sm:min-h-9"
              disabled={submitting || !isQuantityValid || !isPriceValid || !hasChanges}
              data-testid="retroactive-edit-submit"
            >
              {submitting ? "Salvando..." : "Salvar alterações"}
            </Button>
          </footer>
        </form>
      </div>
    </div>,
    document.body,
  );
};
