import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { CloseOutlined } from "@ant-design/icons";
import { Alert } from "../Alert/Alert";
import { Button } from "../Button/Button";
import { Checkbox } from "../Checkbox/Checkbox";
import { Label } from "../Label/Label";
import {
  inferPurchaseDestination,
  PURCHASE_DESTINATION_OPTIONS,
  type PurchaseDestination,
} from "../../domain/purchaseDestination";
import {
  addItemToClosedList,
  type AddItemToClosedListResult,
  type ShoppingListRecord,
} from "../../lib/webData";
import { UNITS } from "../../types/inventory.types";
import { acquireBodyScrollLock, releaseBodyScrollLock } from "../../utils/bodyScrollLock";
import { formatBrl, formatIsoDatePtBr } from "../../utils/formatters";

interface RetroactiveAddItemDrawerProps {
  open: boolean;
  list: ShoppingListRecord | null;
  onClose: () => void;
  onAdded: (result: AddItemToClosedListResult) => Promise<void> | void;
}

type DiscountMode = "brl" | "pct";

const CATEGORY_PRESETS = [
  "Outros",
  "Mercearia",
  "Laticínios",
  "Carnes",
  "Hortifrúti",
  "Padaria",
  "Congelados",
  "Adega",
  "Bebidas",
  "Limpeza",
  "Higiene",
];

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

const parseDecimalInput = (raw: string): number | null => {
  const normalized = raw.trim().replace(",", ".");
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
};

const roundMoney = (value: number): number => Math.round(value * 100) / 100;

/**
 * Responsive bottom-sheet (mobile) / modal dialog (desktop) to retroactively add
 * a forgotten item into an already-closed shopping list, routing it to Stock,
 * Freezer, or Adega with optional discount and validity.
 */
export const RetroactiveAddItemDrawer = ({
  open,
  list,
  onClose,
  onAdded,
}: RetroactiveAddItemDrawerProps): ReactElement | null => {
  const titleId = useId();
  const nameInputId = useId();
  const qtyInputId = useId();
  const unitInputId = useId();
  const categoryInputId = useId();
  const destinationInputId = useId();
  const priceInputId = useId();
  const discountInputId = useId();
  const validityInputId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [nameDraft, setNameDraft] = useState("");
  const [quantityDraft, setQuantityDraft] = useState("1");
  const [unitDraft, setUnitDraft] = useState("Un");
  const [categoryDraft, setCategoryDraft] = useState("Outros");
  const [destinationDraft, setDestinationDraft] = useState<PurchaseDestination>("stock");
  const [destinationManuallySet, setDestinationManuallySet] = useState(false);
  const [priceDraft, setPriceDraft] = useState("");
  const [discountMode, setDiscountMode] = useState<DiscountMode>("brl");
  const [discountDraft, setDiscountDraft] = useState("");
  const [validityDraft, setValidityDraft] = useState("");
  const [naoAplicaValidade, setNaoAplicaValidade] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !list) return;
    setNameDraft("");
    setQuantityDraft("1");
    setUnitDraft("Un");
    setCategoryDraft("Outros");
    setDestinationDraft("stock");
    setDestinationManuallySet(false);
    setPriceDraft("");
    setDiscountMode("brl");
    setDiscountDraft("");
    setValidityDraft("");
    setNaoAplicaValidade(false);
    setSubmitting(false);
    setError(null);
  }, [open, list]);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    acquireBodyScrollLock();

    const focusTimer = window.setTimeout(() => {
      const container = dialogRef.current;
      if (!container) return;
      const firstFocusable = container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      if (firstFocusable) firstFocusable.focus();
      else container.focus();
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

  const parsedQty = parseDecimalInput(quantityDraft);
  const parsedGross = parseDecimalInput(priceDraft);
  const parsedDiscountInput = parseDecimalInput(discountDraft);

  const isQtyValid = parsedQty !== null && Number.isFinite(parsedQty) && parsedQty > 0;
  const isGrossValid =
    parsedGross === null || (Number.isFinite(parsedGross) && parsedGross >= 0);

  const normalizedGross =
    parsedGross !== null && Number.isFinite(parsedGross) && parsedGross >= 0
      ? roundMoney(parsedGross)
      : null;

  const isDiscountValid =
    parsedDiscountInput === null ||
    (Number.isFinite(parsedDiscountInput) &&
      parsedDiscountInput >= 0 &&
      (discountMode === "pct" ? parsedDiscountInput <= 100 : true));

  const resolvedDiscountBrl = useMemo(() => {
    if (normalizedGross === null || parsedDiscountInput === null || !Number.isFinite(parsedDiscountInput)) {
      return 0;
    }
    if (parsedDiscountInput <= 0) return 0;
    if (discountMode === "pct") {
      return roundMoney(normalizedGross * (Math.min(100, parsedDiscountInput) / 100));
    }
    return roundMoney(parsedDiscountInput);
  }, [normalizedGross, parsedDiscountInput, discountMode]);

  const discountExceedsGross =
    normalizedGross !== null && isDiscountValid && resolvedDiscountBrl > normalizedGross + 0.001;
  const hasDiscountWithoutGross =
    normalizedGross === null &&
    parsedDiscountInput !== null &&
    Number.isFinite(parsedDiscountInput) &&
    parsedDiscountInput > 0;

  const normalizedNet = useMemo(() => {
    if (normalizedGross === null || discountExceedsGross) return null;
    return roundMoney(Math.max(0, normalizedGross - resolvedDiscountBrl));
  }, [normalizedGross, discountExceedsGross, resolvedDiscountBrl]);

  const projectedListTotal = useMemo(() => {
    if (!list) return null;
    const base = list.total ?? 0;
    const next = base + (normalizedNet ?? 0);
    return normalizedNet !== null || next > 0 ? roundMoney(next) : null;
  }, [list, normalizedNet]);

  if (!open || !list) return null;

  const purchaseTitle = list.closed_purchase_date
    ? `Compra de ${formatIsoDatePtBr(list.closed_purchase_date)}`
    : "Compra finalizada";

  const handleCategoryChange = (nextCategory: string): void => {
    setCategoryDraft(nextCategory);
    if (!destinationManuallySet) {
      setDestinationDraft(inferPurchaseDestination(nextCategory, null));
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (submitting) return;

    const cleanName = nameDraft.trim();
    if (!cleanName) {
      setError("Informe o nome do item.");
      return;
    }
    if (!isQtyValid || !parsedQty) {
      setError("Informe uma quantidade válida maior que zero.");
      return;
    }
    if (hasDiscountWithoutGross) {
      setError("Informe o valor bruto para aplicar desconto.");
      return;
    }
    if (discountExceedsGross) {
      setError("O desconto não pode ser maior que o valor bruto do item.");
      return;
    }
    if (!isGrossValid || !isDiscountValid) {
      setError("Verifique os valores de preço e desconto.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const result = await addItemToClosedList({
        listId: list.id,
        nome: cleanName,
        quantidadeNum: parsedQty,
        unidade: unitDraft,
        categoria: categoryDraft,
        precoTotal: normalizedGross,
        desconto: resolvedDiscountBrl,
        destinoEstoque: destinationDraft,
        dataValidade: naoAplicaValidade ? null : validityDraft || null,
        naoAplicaValidade,
      });
      await onAdded(result);
      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Falha ao incluir item na compra.",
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
      data-testid="retroactive-add-backdrop"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full sm:max-w-[520px] max-h-[92dvh] sm:max-h-[86dvh] bg-base-100 text-base-content rounded-t-2xl sm:rounded-2xl border border-base-300 shadow-2xl flex flex-col overflow-hidden outline-none"
        data-testid="retroactive-add-drawer"
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <span className="h-1 w-10 rounded-full bg-base-300" aria-hidden="true" />
        </div>

        <header className="px-5 pt-2 pb-3 sm:pt-4 border-b border-base-300 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-bold text-lg sm:text-xl tracking-tight truncate">
              Incluir item na compra
            </h2>
            <p className="text-xs text-base-content/70 mt-0.5 truncate">{purchaseTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn btn-ghost btn-sm btn-circle min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 shrink-0 -mr-1 text-base-content"
            aria-label="Fechar inclusão retroativa"
            data-testid="retroactive-add-close"
          >
            <CloseOutlined aria-hidden="true" />
          </button>
        </header>

        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4">
            {error && (
              <Alert type="error" testId="retroactive-add-error">
                <span className="text-xs sm:text-sm">{error}</span>
              </Alert>
            )}

            <div>
              <Label htmlFor={nameInputId} size="sm" required className="block mb-1.5">
                Nome do item
              </Label>
              <input
                id={nameInputId}
                type="text"
                placeholder="Ex: Lasanha congelada, Vinho tinto, Arroz..."
                className="input input-bordered w-full min-h-11 sm:min-h-10"
                value={nameDraft}
                onChange={(event) => {
                  setNameDraft(event.target.value);
                  if (error) setError(null);
                }}
                disabled={submitting}
                data-testid="retroactive-add-name-input"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor={qtyInputId} size="sm" required className="block mb-1.5">
                  Quantidade
                </Label>
                <input
                  id={qtyInputId}
                  type="number"
                  step="any"
                  min="0.0001"
                  inputMode="decimal"
                  className={`input input-bordered w-full min-h-11 sm:min-h-10 tabular-nums ${
                    !isQtyValid ? "input-error" : ""
                  }`}
                  value={quantityDraft}
                  onChange={(event) => setQuantityDraft(event.target.value)}
                  disabled={submitting}
                  data-testid="retroactive-add-quantity-input"
                />
              </div>
              <div>
                <Label htmlFor={unitInputId} size="sm" className="block mb-1.5">
                  Unidade
                </Label>
                <select
                  id={unitInputId}
                  className="select select-bordered w-full min-h-11 sm:min-h-10"
                  value={unitDraft}
                  onChange={(event) => setUnitDraft(event.target.value)}
                  disabled={submitting}
                  data-testid="retroactive-add-unit-select"
                >
                  {UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor={categoryInputId} size="sm" className="block mb-1.5">
                  Categoria
                </Label>
                <select
                  id={categoryInputId}
                  className="select select-bordered w-full min-h-11 sm:min-h-10"
                  value={categoryDraft}
                  onChange={(event) => handleCategoryChange(event.target.value)}
                  disabled={submitting}
                  data-testid="retroactive-add-category-select"
                >
                  {CATEGORY_PRESETS.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <Label htmlFor={destinationInputId} size="sm" className="block mb-1.5">
                  Destino
                </Label>
                <select
                  id={destinationInputId}
                  className="select select-bordered w-full min-h-11 sm:min-h-10"
                  value={destinationDraft}
                  onChange={(event) => {
                    setDestinationDraft(event.target.value as PurchaseDestination);
                    setDestinationManuallySet(true);
                  }}
                  disabled={submitting}
                  data-testid="retroactive-add-destination-select"
                >
                  {PURCHASE_DESTINATION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor={priceInputId} size="sm" className="block mb-1.5">
                  Valor Bruto (R$)
                </Label>
                <input
                  id={priceInputId}
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  placeholder="0,00"
                  className={`input input-bordered w-full min-h-11 sm:min-h-10 tabular-nums ${
                    !isGrossValid ? "input-error" : ""
                  }`}
                  value={priceDraft}
                  onChange={(event) => setPriceDraft(event.target.value)}
                  disabled={submitting}
                  data-testid="retroactive-add-price-input"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <Label htmlFor={discountInputId} size="sm" className="block">
                    Desconto
                  </Label>
                  <div className="join">
                    <button
                      type="button"
                      aria-pressed={discountMode === "brl"}
                      aria-label="Desconto em reais"
                      className={`btn btn-xs join-item ${
                        discountMode === "brl" ? "btn-primary" : "btn-ghost border border-base-300"
                      }`}
                      onClick={() => setDiscountMode("brl")}
                      data-testid="retroactive-add-discount-mode-brl"
                    >
                      R$
                    </button>
                    <button
                      type="button"
                      aria-pressed={discountMode === "pct"}
                      aria-label="Desconto em percentual"
                      className={`btn btn-xs join-item ${
                        discountMode === "pct" ? "btn-primary" : "btn-ghost border border-base-300"
                      }`}
                      onClick={() => setDiscountMode("pct")}
                      data-testid="retroactive-add-discount-mode-pct"
                    >
                      %
                    </button>
                  </div>
                </div>
                <input
                  id={discountInputId}
                  type="number"
                  step="0.01"
                  min="0"
                  max={discountMode === "pct" ? "100" : undefined}
                  inputMode="decimal"
                  placeholder="0,00"
                  className={`input input-bordered w-full min-h-11 sm:min-h-10 tabular-nums ${
                    !isDiscountValid || discountExceedsGross || hasDiscountWithoutGross
                      ? "input-error"
                      : ""
                  }`}
                  value={discountDraft}
                  onChange={(event) => setDiscountDraft(event.target.value)}
                  disabled={submitting}
                  data-testid="retroactive-add-discount-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <Label htmlFor={validityInputId} size="sm" className="block mb-1.5">
                  Validade (opcional)
                </Label>
                <input
                  id={validityInputId}
                  type="date"
                  className="input input-bordered w-full min-h-11 sm:min-h-10"
                  value={validityDraft}
                  onChange={(event) => setValidityDraft(event.target.value)}
                  disabled={submitting || naoAplicaValidade}
                  data-testid="retroactive-add-validity-input"
                />
              </div>
              <label className="flex items-center gap-2 min-h-11 sm:min-h-10 cursor-pointer">
                <Checkbox
                  checked={naoAplicaValidade}
                  onChange={(event) => setNaoAplicaValidade(event.target.checked)}
                  data-testid="retroactive-add-na-validity"
                />
                <span className="text-sm text-base-content/80">Não perecível (N/A)</span>
              </label>
            </div>

            <div
              className="rounded-lg bg-base-200/70 border border-base-300 px-3 py-2 text-xs text-base-content/75 flex flex-wrap items-center justify-between gap-2 tabular-nums"
              data-testid="retroactive-add-preview"
            >
              <span>
                Item líquido:{" "}
                <strong className="text-primary">
                  {normalizedNet !== null ? formatBrl(normalizedNet) : "Sem preço"}
                </strong>
              </span>
              <span>
                Novo total da compra:{" "}
                <strong className="text-base-content">
                  {projectedListTotal !== null ? formatBrl(projectedListTotal) : "Sem total"}
                </strong>
              </span>
            </div>
          </div>

          <footer className="shrink-0 border-t border-base-300 px-5 py-3 bg-base-100 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              className="border border-base-300 min-h-11 sm:min-h-9"
              onClick={onClose}
              disabled={submitting}
              data-testid="retroactive-add-cancel"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="min-h-11 sm:min-h-9"
              disabled={
                submitting ||
                !nameDraft.trim() ||
                !isQtyValid ||
                !isGrossValid ||
                !isDiscountValid ||
                discountExceedsGross ||
                hasDiscountWithoutGross
              }
              data-testid="retroactive-add-submit"
            >
              {submitting ? "Incluindo..." : "Incluir na compra"}
            </Button>
          </footer>
        </form>
      </div>
    </div>,
    document.body,
  );
};
