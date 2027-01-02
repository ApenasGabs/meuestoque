import { useMemo, useState, type ReactElement } from "react";
import { Drawer } from "../Drawer/Drawer";
import { Badge } from "../Badge/Badge";
import { Button } from "../Button/Button";
import { Checkbox } from "../Checkbox/Checkbox";
import { Alert } from "../Alert/Alert";
import {
  formatIsoDateToPtBr,
  getLocalDateString,
  type NfceParsedDocument,
} from "../../domain/nfceParser";
import {
  inferPurchaseDestination,
  PURCHASE_DESTINATION_OPTIONS,
  type PurchaseDestination,
} from "../../domain/purchaseDestination";
import type {
  MatchReceiptResult,
  MatchedReceiptItem,
  UnmatchedNotaItem,
} from "../../domain/receiptMatcher";
import { formatCompactUnit } from "../../domain/packEquivalence";
import { extractStockProductIdentity } from "../../domain/stockProductIdentity";
import type { Unit } from "../../types/inventory.types";
import { TagOutlined } from "@ant-design/icons";

export interface NfceFinalizePayload {
  purchaseDate: string;
  marketName: string;
  matchedItemsToUpdate: {
    listItemId: string;
    listItemName: string;
    receiptName: string;
    unitPrice: number;
    totalPrice: number;
    discount: number;
    destination: PurchaseDestination;
    quantity: number;
    unit: Unit;
    validityDate: string | null;
    naoAplicaValidade: boolean;
    marca?: string | null;
    baseProductName?: string | null;
  }[];
  newItemsToAdd: {
    name: string;
    unitPrice: number;
    totalPrice: number;
    discount: number;
    destination: PurchaseDestination;
    quantity: number;
    unit: Unit;
    marca?: string | null;
    baseProductName?: string | null;
  }[];
}

interface NfceReviewDrawerProps {
  open: boolean;
  onClose: () => void;
  parsedDoc: NfceParsedDocument | null;
  matchResult: MatchReceiptResult | null;
  onConfirmFinalize: (payload: NfceFinalizePayload) => Promise<void>;
  loading?: boolean;
}

const roundMoney = (value: number): number => Math.round(value * 100) / 100;

const parseDiscountValue = (raw: string | undefined, max: number): number => {
  if (!raw) return 0;
  const parsed = Number.parseFloat(raw.trim().replace(",", "."));
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return roundMoney(Math.min(max, parsed));
};

const docInstanceKeys = new WeakMap<NfceParsedDocument, number>();
let nextDocInstanceKey = 1;

const getDocInstanceKey = (doc: NfceParsedDocument): number => {
  const existing = docInstanceKeys.get(doc);
  if (existing !== undefined) return existing;
  const assigned = nextDocInstanceKey;
  nextDocInstanceKey += 1;
  docInstanceKeys.set(doc, assigned);
  return assigned;
};

/**
 * Gaveta (Drawer / Bottom Sheet) de conferência dos itens extraídos da NFC-e
 * antes de atualizar e finalizar a lista de compras, com suporte a descontos
 * individuais/rateados e escolha de destino (Estoque, Congelados ou Adega).
 */
export const NfceReviewDrawer = ({
  open,
  onClose,
  parsedDoc,
  matchResult,
  onConfirmFinalize,
  loading = false,
}: NfceReviewDrawerProps): ReactElement | null => {
  if (!open || !parsedDoc || !matchResult) return null;

  return (
    <NfceReviewDrawerContent
      key={getDocInstanceKey(parsedDoc)}
      open={open}
      onClose={onClose}
      parsedDoc={parsedDoc}
      matchResult={matchResult}
      onConfirmFinalize={onConfirmFinalize}
      loading={loading}
    />
  );
};

interface NfceReviewDrawerContentProps {
  open: boolean;
  onClose: () => void;
  parsedDoc: NfceParsedDocument;
  matchResult: MatchReceiptResult;
  onConfirmFinalize: (payload: NfceFinalizePayload) => Promise<void>;
  loading: boolean;
}

const NfceReviewDrawerContent = ({
  open,
  onClose,
  parsedDoc,
  matchResult,
  onConfirmFinalize,
  loading,
}: NfceReviewDrawerContentProps): ReactElement => {
  const [deselectedMatches, setDeselectedMatches] = useState<Record<string, boolean>>({});
  const [deselectedNewItems, setDeselectedNewItems] = useState<Record<string, boolean>>({});
  const [discountDrafts, setDiscountDrafts] = useState<Record<string, string>>({});
  const [destinationOverrides, setDestinationOverrides] = useState<
    Record<string, PurchaseDestination>
  >({});
  const [brandOverrides, setBrandOverrides] = useState<Record<string, string>>({});

  const toggleMatch = (listItemId: string): void => {
    setDeselectedMatches((prev) => ({
      ...prev,
      [listItemId]: !prev[listItemId],
    }));
  };

  const toggleNewItem = (notaItemId: string): void => {
    setDeselectedNewItems((prev) => ({
      ...prev,
      [notaItemId]: !prev[notaItemId],
    }));
  };

  const isMatchSelected = (listItemId: string): boolean => !deselectedMatches[listItemId];
  const isNewItemSelected = (notaItemId: string): boolean => !deselectedNewItems[notaItemId];

  const getItemDestination = (
    key: string,
    categoria?: string | null,
    current?: PurchaseDestination | null,
  ): PurchaseDestination => {
    return destinationOverrides[key] ?? inferPurchaseDestination(categoria, current);
  };

  const handleDistributeDiscount = (): void => {
    if (!matchResult || !parsedDoc) return;
    const totalDiscount = roundMoney(parsedDoc.descontoTotal ?? 0);
    if (totalDiscount <= 0) return;

    const activeEntries: Array<{ key: string; gross: number }> = [];
    for (const m of matchResult.matches) {
      if (isMatchSelected(m.listItem.id) && m.proposedPrice > 0) {
        activeEntries.push({ key: `match:${m.listItem.id}`, gross: m.proposedPrice });
      }
    }
    for (const u of matchResult.unmatchedNota) {
      if (isNewItemSelected(u.notaItem.id) && u.proposedPrice > 0) {
        activeEntries.push({ key: `new:${u.notaItem.id}`, gross: u.proposedPrice });
      }
    }

    const grossSum = activeEntries.reduce((sum, entry) => sum + entry.gross, 0);
    if (grossSum <= 0 || activeEntries.length === 0) return;

    const nextDrafts: Record<string, string> = {};
    let allocated = 0;
    activeEntries.forEach((entry, index) => {
      const isLast = index === activeEntries.length - 1;
      const share = isLast
        ? roundMoney(Math.min(entry.gross, Math.max(0, totalDiscount - allocated)))
        : roundMoney(Math.min(entry.gross, (entry.gross / grossSum) * totalDiscount));
      allocated = roundMoney(allocated + share);
      if (share > 0) {
        nextDrafts[entry.key] = share.toFixed(2);
      }
    });

    setDiscountDrafts(nextDrafts);
  };

  const { totalSelected, totalDiscountsApplied, selectedCount } = useMemo(() => {
    if (!matchResult) {
      return { totalSelected: 0, totalDiscountsApplied: 0, selectedCount: 0 };
    }

    let sum = 0;
    let discountSum = 0;
    let count = 0;

    for (const m of matchResult.matches) {
      if (!deselectedMatches[m.listItem.id]) {
        const discount = parseDiscountValue(discountDrafts[`match:${m.listItem.id}`], m.proposedPrice);
        sum += Math.max(0, m.proposedPrice - discount);
        discountSum += discount;
        count += 1;
      }
    }

    for (const u of matchResult.unmatchedNota) {
      if (!deselectedNewItems[u.notaItem.id]) {
        const discount = parseDiscountValue(discountDrafts[`new:${u.notaItem.id}`], u.proposedPrice);
        sum += Math.max(0, u.proposedPrice - discount);
        discountSum += discount;
        count += 1;
      }
    }

    return {
      totalSelected: roundMoney(sum),
      totalDiscountsApplied: roundMoney(discountSum),
      selectedCount: count,
    };
  }, [matchResult, deselectedMatches, deselectedNewItems, discountDrafts]);

  const handleConfirm = async (): Promise<void> => {
    if (!matchResult || !parsedDoc) return;

    const matchedItemsToUpdate = matchResult.matches
      .filter((m) => isMatchSelected(m.listItem.id))
      .map((m) => {
        const discount = parseDiscountValue(
          discountDrafts[`match:${m.listItem.id}`],
          m.proposedPrice,
        );
        const netTotal = roundMoney(Math.max(0, m.proposedPrice - discount));
        const netUnit = m.proposedQuantity > 0 ? roundMoney(netTotal / m.proposedQuantity) : netTotal;
        const destination = getItemDestination(
          `match:${m.listItem.id}`,
          m.product.categoryId,
          m.listItem.destination,
        );
        const key = `match:${m.listItem.id}`;
        const resolvedBrand =
          brandOverrides[key] !== undefined
            ? brandOverrides[key].trim() || null
            : m.extractedBrand ?? null;
        return {
          listItemId: m.listItem.id,
          listItemName: m.product.name,
          receiptName: m.notaItem.descricao,
          unitPrice: netUnit,
          totalPrice: netTotal,
          discount,
          destination,
          quantity: m.proposedQuantity,
          unit: m.proposedUnit,
          validityDate: m.preserveValidityDate,
          naoAplicaValidade: m.preserveNaoAplica,
          ...(resolvedBrand ? { marca: resolvedBrand } : {}),
          ...(m.baseProductName ? { baseProductName: m.baseProductName } : {}),
        };
      });

    const newItemsToAdd = matchResult.unmatchedNota
      .filter((u) => isNewItemSelected(u.notaItem.id))
      .map((u) => {
        const key = `new:${u.notaItem.id}`;
        const discount = parseDiscountValue(
          discountDrafts[key],
          u.proposedPrice,
        );
        const netTotal = roundMoney(Math.max(0, u.proposedPrice - discount));
        const netUnit = u.proposedQuantity > 0 ? roundMoney(netTotal / u.proposedQuantity) : netTotal;
        const destination = getItemDestination(key, "Outros", "stock");
        const resolvedBrand =
          brandOverrides[key] !== undefined
            ? brandOverrides[key].trim() || null
            : u.extractedBrand ?? null;
        return {
          name: u.notaItem.descricao,
          unitPrice: netUnit,
          totalPrice: netTotal,
          discount,
          destination,
          quantity: u.proposedQuantity,
          unit: u.proposedUnit,
          ...(resolvedBrand ? { marca: resolvedBrand } : {}),
          ...(u.baseProductName ? { baseProductName: u.baseProductName } : {}),
        };
      });

    const purchaseDate = parsedDoc.dataEmissao
      ? parsedDoc.dataEmissao.slice(0, 10)
      : getLocalDateString();

    await onConfirmFinalize({
      purchaseDate,
      marketName: parsedDoc.emitente,
      matchedItemsToUpdate,
      newItemsToAdd,
    });
  };

  const formattedEmissionDate = parsedDoc.dataEmissao
    ? formatIsoDateToPtBr(parsedDoc.dataEmissao)
    : "Data de hoje";

  const receiptDiscount = roundMoney(parsedDoc.descontoTotal ?? 0);
  const receiptSubtotal = roundMoney(parsedDoc.subtotalBruto ?? parsedDoc.total + receiptDiscount);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Revisão da Nota Fiscal"
      subtitle={`${parsedDoc.emitente} • ${formattedEmissionDate}`}
      width="w-full sm:w-[540px] md:w-[620px]"
      bodyClassName="flex-1 min-h-0 flex flex-col overflow-hidden p-0"
      testId="nfce-review-drawer"
    >
      <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 flex flex-col gap-5 sm:gap-6">
        <div className="bg-base-200/80 rounded-2xl p-4 border border-base-300 space-y-3">
          <div className="flex justify-between items-center gap-3">
            <div>
              <div className="text-xs text-base-content/60 uppercase font-semibold">
                Valor a Pagar
              </div>
              <div className="text-2xl font-black primary-soft-text tabular-nums">
                {parsedDoc.total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-base-content/60 uppercase font-semibold">
                Itens na Nota
              </div>
              <div className="text-lg font-bold text-base-content">
                {parsedDoc.itens.length} produtos
              </div>
            </div>
          </div>

          {receiptDiscount > 0 && (
            <div className="pt-2 border-t border-base-300 space-y-2">
              <div className="flex flex-wrap justify-between text-xs text-base-content/75 tabular-nums gap-2">
                <span>
                  Subtotal bruto:{" "}
                  <strong className="text-base-content">
                    {receiptSubtotal.toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    })}
                  </strong>
                </span>
                <span>
                  Descontos na nota:{" "}
                  <strong className="text-success" data-testid="nfce-receipt-discount-total">
                    -{" "}
                    {receiptDiscount.toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    })}
                  </strong>
                </span>
              </div>
              <Alert type="info" testId="nfce-discount-alert">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 w-full">
                  <span className="text-xs">
                    A SEFAZ retorna o valor cheio por item. Informe descontos individuais ou rateie
                    automaticamente.
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleDistributeDiscount}
                    data-testid="nfce-distribute-discount-button"
                    className="shrink-0 min-h-11 sm:min-h-8"
                  >
                    Ratear desconto
                  </Button>
                </div>
              </Alert>
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <h4 className="font-bold text-base text-base-content">Casados com sua lista</h4>
              <span data-testid="badge-matched-count">
                <Badge variant="success" size="sm">
                  {matchResult.matches.length}
                </Badge>
              </span>
            </div>
            <span className="text-xs text-base-content/50">Validades mantidas</span>
          </div>

          {matchResult.matches.length === 0 ? (
            <div className="text-sm text-base-content/60 p-4 bg-base-200/40 rounded-xl text-center">
              Nenhum item da lista foi encontrado na nota fiscal.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {matchResult.matches.map((m: MatchedReceiptItem) => {
                const isChecked = isMatchSelected(m.listItem.id);
                const key = `match:${m.listItem.id}`;
                const discount = parseDiscountValue(discountDrafts[key], m.proposedPrice);
                const netPrice = roundMoney(Math.max(0, m.proposedPrice - discount));
                const destination = getItemDestination(
                  key,
                  m.product.categoryId,
                  m.listItem.destination,
                );
                const resolvedIdentity = extractStockProductIdentity(
                  m.notaItem.descricao,
                  brandOverrides[key] ?? m.extractedBrand,
                );
                const displayBrand =
                  brandOverrides[key] !== undefined
                    ? brandOverrides[key]
                    : (m.extractedBrand ?? resolvedIdentity.brand ?? "");
                return (
                  <div
                    key={m.listItem.id}
                    data-testid={`matched-item-${m.listItem.id}`}
                    className={`p-3 rounded-xl border transition-all space-y-2 ${
                      isChecked
                        ? "bg-base-100 border-success/40 shadow-xs"
                        : "bg-base-200/40 border-base-300 opacity-60"
                    }`}
                  >
                    <label className="cursor-pointer flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <Checkbox
                          checked={isChecked}
                          onChange={() => toggleMatch(m.listItem.id)}
                          aria-label={`Selecionar ${m.product.name}`}
                          data-testid={`checkbox-match-${m.listItem.id}`}
                        />
                        <div className="truncate">
                          <div className="text-xs text-base-content/60 truncate">
                            Cupom: {m.notaItem.descricao}
                          </div>
                          <div className="font-semibold text-sm text-base-content truncate">
                            {m.baseProductName || m.product.name}
                          </div>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            {displayBrand.trim() && (
                              <span
                                className="inline-flex items-center gap-1 text-xs primary-soft-surface border px-2 py-0.5 rounded-full font-medium"
                                data-testid={`nfce-match-brand-badge-${m.listItem.id}`}
                              >
                                <TagOutlined className="text-[10px]" aria-hidden="true" />
                                <span>{`Marca: ${displayBrand.trim()}`}</span>
                              </span>
                            )}
                            {resolvedIdentity.size && (
                              <span className="text-xs bg-success/10 recipe-success-text px-2 py-0.5 rounded-full font-medium tabular-nums">
                                {`${m.proposedQuantity} pct × ${resolvedIdentity.size.value} ${formatCompactUnit(resolvedIdentity.size.unit)}`}
                              </span>
                            )}
                            {m.preserveValidityDate ? (
                              <span className="text-xs primary-soft-surface border px-1.5 py-0.5 rounded-sm font-medium">
                                Validade: {formatIsoDateToPtBr(m.preserveValidityDate)}
                              </span>
                            ) : m.preserveNaoAplica ? (
                              <span className="text-xs bg-base-300 text-base-content/70 px-1.5 py-0.5 rounded-sm font-medium">
                                Não se aplica
                              </span>
                            ) : (
                              <span className="text-xs bg-warning/10 text-warning px-1.5 py-0.5 rounded-sm font-medium">
                                Pendente validade
                              </span>
                            )}
                            <span className="text-xs text-base-content/60">
                              {m.proposedQuantity} {m.proposedUnit}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div className="font-bold text-sm text-base-content">
                          {netPrice.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                        </div>
                        {discount > 0 && (
                          <div className="text-xs text-success">
                            - {discount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                          </div>
                        )}
                      </div>
                    </label>

                    {isChecked && (
                      <div className="flex flex-wrap items-center gap-2 sm:pl-7 pt-2 border-t border-base-300/50">
                        <label className="flex items-center gap-1.5 text-xs text-base-content/70">
                          <span>Marca</span>
                          <input
                            type="text"
                            placeholder="Opcional"
                            aria-label={`Marca para ${m.product.name}`}
                            className="input input-bordered min-h-11 h-11 sm:min-h-7 sm:h-7 sm:text-xs w-28"
                            value={displayBrand}
                            onChange={(e) =>
                              setBrandOverrides((prev) => ({ ...prev, [key]: e.target.value }))
                            }
                            data-testid={`nfce-item-brand-${m.listItem.id}`}
                          />
                        </label>
                        <label className="flex items-center gap-1.5 text-xs text-base-content/70">
                          <span>Desc. R$</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            max={m.proposedPrice}
                            inputMode="decimal"
                            placeholder="0,00"
                            aria-label={`Desconto em reais para ${m.product.name}`}
                            className="input input-bordered min-h-11 h-11 sm:min-h-7 sm:h-7 sm:text-xs w-24 sm:w-20 tabular-nums"
                            value={discountDrafts[key] ?? ""}
                            onChange={(e) =>
                              setDiscountDrafts((prev) => ({ ...prev, [key]: e.target.value }))
                            }
                            data-testid={`nfce-item-discount-${m.listItem.id}`}
                          />
                        </label>
                        <select
                          aria-label={`Destino de ${m.product.name}`}
                          className="select select-bordered min-h-11 h-11 sm:min-h-7 sm:h-7 sm:text-xs flex-1 sm:flex-none min-w-0"
                          value={destination}
                          onChange={(e) =>
                            setDestinationOverrides((prev) => ({
                              ...prev,
                              [key]: e.target.value as PurchaseDestination,
                            }))
                          }
                          data-testid={`nfce-item-destination-${m.listItem.id}`}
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
                );
              })}
            </div>
          )}
        </div>

        {matchResult.unmatchedNota.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <h4 className="font-bold text-base text-base-content">Novos no carrinho</h4>
                <span data-testid="badge-unmatched-nota-count">
                  <Badge variant="info" size="sm">
                    {matchResult.unmatchedNota.length}
                  </Badge>
                </span>
              </div>
              <span className="text-xs text-base-content/50">Serão adicionados na lista</span>
            </div>

            <div className="flex flex-col gap-2">
              {matchResult.unmatchedNota.map((u: UnmatchedNotaItem) => {
                const isChecked = isNewItemSelected(u.notaItem.id);
                const key = `new:${u.notaItem.id}`;
                const discount = parseDiscountValue(discountDrafts[key], u.proposedPrice);
                const netPrice = roundMoney(Math.max(0, u.proposedPrice - discount));
                const destination = getItemDestination(key, "Outros", "stock");
                const resolvedIdentity = extractStockProductIdentity(
                  u.notaItem.descricao,
                  brandOverrides[key] ?? u.extractedBrand,
                );
                const displayBrand =
                  brandOverrides[key] !== undefined
                    ? brandOverrides[key]
                    : (u.extractedBrand ?? resolvedIdentity.brand ?? "");
                return (
                  <div
                    key={u.notaItem.id}
                    data-testid={`unmatched-item-${u.notaItem.id}`}
                    className={`p-3 rounded-xl border transition-all space-y-2 ${
                      isChecked
                        ? "bg-base-100 border-info/40 shadow-xs"
                        : "bg-base-200/40 border-base-300 opacity-60"
                    }`}
                  >
                    <label className="cursor-pointer flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <Checkbox
                          checked={isChecked}
                          onChange={() => toggleNewItem(u.notaItem.id)}
                          aria-label={`Selecionar item novo ${u.notaItem.descricao}`}
                          data-testid={`checkbox-new-${u.notaItem.id}`}
                        />
                        <div className="truncate">
                          <div className="text-xs text-base-content/60 truncate">
                            Cupom: {u.notaItem.descricao}
                          </div>
                          <div className="font-semibold text-sm text-base-content truncate">
                            {u.baseProductName || u.notaItem.descricao}
                          </div>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            {displayBrand.trim() && (
                              <span
                                className="inline-flex items-center gap-1 text-xs primary-soft-surface border px-2 py-0.5 rounded-full font-medium"
                                data-testid={`nfce-new-brand-badge-${u.notaItem.id}`}
                              >
                                <TagOutlined className="text-[10px]" aria-hidden="true" />
                                <span>{`Marca: ${displayBrand.trim()}`}</span>
                              </span>
                            )}
                            {resolvedIdentity.size && (
                              <span className="text-xs bg-success/10 recipe-success-text px-2 py-0.5 rounded-full font-medium tabular-nums">
                                {`${u.proposedQuantity} pct × ${resolvedIdentity.size.value} ${formatCompactUnit(resolvedIdentity.size.unit)}`}
                              </span>
                            )}
                            <span className="text-xs text-base-content/50">
                              {u.proposedQuantity} {u.proposedUnit} • Cód: {u.notaItem.codigo}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div className="font-bold text-sm text-base-content">
                          {netPrice.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                        </div>
                        {discount > 0 && (
                          <div className="text-xs text-success">
                            - {discount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                          </div>
                        )}
                      </div>
                    </label>

                    {isChecked && (
                      <div className="flex flex-wrap items-center gap-2 sm:pl-7 pt-2 border-t border-base-300/50">
                        <label className="flex items-center gap-1.5 text-xs text-base-content/70">
                          <span>Marca</span>
                          <input
                            type="text"
                            placeholder="Opcional"
                            aria-label={`Marca para ${u.notaItem.descricao}`}
                            className="input input-bordered min-h-11 h-11 sm:min-h-7 sm:h-7 sm:text-xs w-28"
                            value={displayBrand}
                            onChange={(e) =>
                              setBrandOverrides((prev) => ({ ...prev, [key]: e.target.value }))
                            }
                            data-testid={`nfce-new-item-brand-${u.notaItem.id}`}
                          />
                        </label>
                        <label className="flex items-center gap-1.5 text-xs text-base-content/70">
                          <span>Desc. R$</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            max={u.proposedPrice}
                            inputMode="decimal"
                            placeholder="0,00"
                            aria-label={`Desconto em reais para ${u.notaItem.descricao}`}
                            className="input input-bordered min-h-11 h-11 sm:min-h-7 sm:h-7 sm:text-xs w-24 sm:w-20 tabular-nums"
                            value={discountDrafts[key] ?? ""}
                            onChange={(e) =>
                              setDiscountDrafts((prev) => ({ ...prev, [key]: e.target.value }))
                            }
                            data-testid={`nfce-new-item-discount-${u.notaItem.id}`}
                          />
                        </label>
                        <select
                          aria-label={`Destino de ${u.notaItem.descricao}`}
                          className="select select-bordered min-h-11 h-11 sm:min-h-7 sm:h-7 sm:text-xs flex-1 sm:flex-none min-w-0"
                          value={destination}
                          onChange={(e) =>
                            setDestinationOverrides((prev) => ({
                              ...prev,
                              [key]: e.target.value as PurchaseDestination,
                            }))
                          }
                          data-testid={`nfce-new-item-destination-${u.notaItem.id}`}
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
                );
              })}
            </div>
          </div>
        )}

        {matchResult.unmatchedList.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <h4 className="font-bold text-base text-base-content/70">
                  Não encontrados na nota
                </h4>
                <Badge variant="default" size="sm">
                  {matchResult.unmatchedList.length}
                </Badge>
              </div>
              <span className="text-xs text-base-content/40">Continuarão na lista</span>
            </div>

            <div className="p-3 bg-base-200/40 rounded-xl border border-base-300 text-xs text-base-content/60 flex flex-col gap-1">
              {matchResult.unmatchedList.map((ul) => (
                <div key={ul.listItem.id} className="flex justify-between py-0.5">
                  <span>• {ul.product.name}</span>
                  <span>{ul.listItem.quantity}x</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="shrink-0 px-3 py-3 sm:p-4 border-t border-base-300 bg-base-100 flex flex-col items-stretch sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
        <div className="tabular-nums min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 sm:block">
            <div className="text-xs text-base-content/60 uppercase font-semibold">
              Selecionados ({selectedCount})
            </div>
            <div className="text-lg font-black text-base-content">
              {totalSelected.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
            </div>
          </div>
          {totalDiscountsApplied > 0 && (
            <div className="text-xs text-success font-medium truncate">
              Descontos aplicados: -{" "}
              {totalDiscountsApplied.toLocaleString("pt-BR", {
                style: "currency",
                currency: "BRL",
              })}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
          <Button
            variant="ghost"
            onClick={onClose}
            disabled={loading}
            className="border border-base-300 min-h-11 sm:min-h-9 w-full sm:w-auto"
          >
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={handleConfirm}
            disabled={loading || selectedCount === 0}
            data-testid="nfce-confirm-finalize-button"
            className="min-h-11 sm:min-h-9 w-full sm:w-auto"
          >
            {loading ? "Aplicando na lista..." : "Aplicar na Lista"}
          </Button>
        </div>
      </div>
    </Drawer>
  );
};
