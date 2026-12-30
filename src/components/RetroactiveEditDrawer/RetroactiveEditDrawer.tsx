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

/**
 * Responsive bottom-sheet (mobile) / modal dialog (desktop) for retroactive
 * editing of a bought item's quantity and total price in a closed shopping list.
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
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [quantityDraft, setQuantityDraft] = useState<string>("");
  const [priceDraft, setPriceDraft] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const initialParsed = useMemo(() => {
    if (!item) return { quantity: 1, unit: "Un", totalPrice: null as number | null };
    const { quantity, unit } = parseQuantityAndUnit(item);
    const totalPrice = item.preco_total ?? item.preco ?? null;
    return {
      quantity,
      unit,
      totalPrice:
        totalPrice !== null && Number.isFinite(totalPrice) && totalPrice > 0
          ? Number(totalPrice.toFixed(2))
          : null,
    };
  }, [item]);

  useEffect(() => {
    if (!open || !item) return;
    setQuantityDraft(String(initialParsed.quantity));
    setPriceDraft(
      initialParsed.totalPrice !== null ? initialParsed.totalPrice.toFixed(2) : "",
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
  const parsedPrice = parseDecimalInput(priceDraft);

  const isQuantityValid =
    parsedQuantity !== null && Number.isFinite(parsedQuantity) && parsedQuantity > 0;
  const isPriceValid =
    parsedPrice === null || (Number.isFinite(parsedPrice) && parsedPrice >= 0);

  const quantityChanged =
    isQuantityValid && Math.abs((parsedQuantity as number) - initialParsed.quantity) > 0.0001;

  const normalizedDraftPrice =
    parsedPrice !== null && Number.isFinite(parsedPrice) && parsedPrice > 0
      ? Number(parsedPrice.toFixed(2))
      : null;
  const priceCleared = initialParsed.totalPrice !== null && normalizedDraftPrice === null;
  const priceChanged =
    priceCleared ||
    (normalizedDraftPrice !== null &&
      (initialParsed.totalPrice === null ||
        Math.abs(normalizedDraftPrice - initialParsed.totalPrice) > 0.001));

  const hasChanges = quantityChanged || priceChanged;

  const projectedUnitPrice = useMemo(() => {
    if (!isQuantityValid || !parsedQuantity || normalizedDraftPrice === null) return null;
    return normalizedDraftPrice / parsedQuantity;
  }, [isQuantityValid, parsedQuantity, normalizedDraftPrice]);

  const projectedListTotal = useMemo(() => {
    if (!list) return null;
    const currentListTotal = list.total ?? 0;
    const previousItemTotal = initialParsed.totalPrice ?? 0;
    const nextItemTotal = normalizedDraftPrice ?? 0;
    const nextTotal = Math.max(0, currentListTotal - previousItemTotal + nextItemTotal);
    return nextTotal > 0 ? Number(nextTotal.toFixed(2)) : null;
  }, [list, initialParsed.totalPrice, normalizedDraftPrice]);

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

    if (!isPriceValid) {
      setError("Informe um preço total válido (maior ou igual a zero).");
      return;
    }

    if (!hasChanges) {
      setError("Altere a quantidade ou o preço antes de salvar.");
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
          : normalizedDraftPrice !== null
            ? { precoTotal: normalizedDraftPrice }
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
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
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
        className="w-full sm:max-w-[480px] max-h-[90dvh] sm:max-h-[85dvh] bg-base-100 text-base-content rounded-t-2xl sm:rounded-2xl border border-base-300 shadow-2xl flex flex-col overflow-hidden outline-none"
        data-testid="retroactive-edit-drawer"
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <span className="h-1 w-10 rounded-full bg-base-300" aria-hidden="true" />
        </div>

        <header className="px-5 pt-2 pb-3 sm:pt-4 border-b border-base-300 flex items-start justify-between gap-3 shrink-0">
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
          <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4">
            <Alert type="warning" testId="retroactive-edit-warning">
              <span className="text-xs sm:text-sm font-medium">
                Esta edição recalculará o total desta compra e atualizará o saldo do lote no
                estoque.
              </span>
            </Alert>

            {error && (
              <Alert type="error" testId="retroactive-edit-error">
                <span className="text-xs sm:text-sm">{error}</span>
              </Alert>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor={qtyInputId} size="sm" required className="block mb-1.5">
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
                  <span className="absolute right-3 text-xs font-medium text-base-content/60 pointer-events-none">
                    {initialParsed.unit}
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <Label htmlFor={priceInputId} size="sm" className="block">
                    Preço Total (R$)
                  </Label>
                  {priceDraft.trim().length > 0 && (
                    <button
                      type="button"
                      className="text-xs text-primary hover:underline cursor-pointer"
                      onClick={() => {
                        setPriceDraft("");
                        if (error) setError(null);
                      }}
                      disabled={submitting}
                      data-testid="retroactive-edit-clear-price"
                    >
                      Limpar preço
                    </button>
                  )}
                </div>
                <div className="relative flex items-center">
                  <span className="absolute left-3 text-xs font-medium text-base-content/60 pointer-events-none">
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
                      !isPriceValid ? "input-error" : ""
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

            <div
              className="rounded-lg bg-base-200/70 border border-base-300 px-3 py-2 text-xs text-base-content/75 flex flex-wrap items-center justify-between gap-2 tabular-nums"
              data-testid="retroactive-edit-preview"
            >
              <span>
                Preço unitário:{" "}
                <strong className="text-base-content">
                  {projectedUnitPrice !== null
                    ? `${formatBrl(projectedUnitPrice)}/${initialParsed.unit}`
                    : "Não informado"}
                </strong>
              </span>
              <span>
                Total da compra:{" "}
                <strong className="text-base-content">
                  {projectedListTotal !== null ? formatBrl(projectedListTotal) : "Sem total"}
                </strong>
              </span>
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

          <footer className="shrink-0 border-t border-base-300 px-5 py-3 bg-base-100 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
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
