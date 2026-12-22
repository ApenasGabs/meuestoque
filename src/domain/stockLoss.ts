import type { StockIncidentCategory, StockLotRecord } from "../lib/webData";

export interface IncidentCategoryOption {
  value: StockIncidentCategory;
  label: string;
}

export const INCIDENT_CATEGORY_OPTIONS: readonly IncidentCategoryOption[] = [
  { value: "praga", label: "Praga / Infestação" },
  { value: "vencimento", label: "Vencido" },
  { value: "acidente", label: "Estragou" },
  { value: "energia", label: "Queda energia" },
  { value: "armazenamento", label: "Armazenamento" },
  { value: "outro", label: "Outro" },
] as const;

const CATEGORY_LABEL_MAP: Record<StockIncidentCategory, string> = {
  praga: "Praga / Infestação",
  vencimento: "Vencido",
  acidente: "Estragou",
  energia: "Queda energia",
  armazenamento: "Armazenamento",
  outro: "Outro",
};

/**
 * Returns the human-readable Portuguese label for a stock incident category.
 */
export function getIncidentCategoryLabel(category: StockIncidentCategory): string {
  return CATEGORY_LABEL_MAP[category] ?? "Outro";
}

export interface FifoCostEstimate {
  estimatedCost: number;
  hasCostData: boolean;
}

const compareLotsFifo = (a: StockLotRecord, b: StockLotRecord): number => {
  const valA = a.data_validade ?? "9999-12-31";
  const valB = b.data_validade ?? "9999-12-31";
  if (valA !== valB) return valA.localeCompare(valB);

  const buyA = a.data_compra ?? "9999-12-31";
  const buyB = b.data_compra ?? "9999-12-31";
  if (buyA !== buyB) return buyA.localeCompare(buyB);

  return (a.created_at ?? "").localeCompare(b.created_at ?? "");
};

/**
 * Estimates the monetary loss of deducting `quantityToLose` units from `lots`
 * using the same FIFO order as `rpc_register_stock_loss`
 * (`data_validade ASC NULLS LAST, data_compra ASC, created_at ASC`).
 */
export function estimateFifoLossCost(
  lots: readonly StockLotRecord[],
  quantityToLose: number,
): FifoCostEstimate {
  if (quantityToLose <= 0 || lots.length === 0) {
    return { estimatedCost: 0, hasCostData: false };
  }

  const activeLots = lots
    .filter((lot) => Number(lot.quantidade_restante) > 0)
    .sort(compareLotsFifo);

  let remaining = quantityToLose;
  let totalCost = 0;
  let hasCostData = false;

  for (const lot of activeLots) {
    if (remaining <= 0) break;
    const available = Number(lot.quantidade_restante);
    const take = Math.min(available, remaining);
    const unitCost =
      lot.custo_unitario != null && Number(lot.custo_unitario) > 0
        ? Number(lot.custo_unitario)
        : 0;

    if (unitCost > 0) {
      totalCost += unitCost * take;
      hasCostData = true;
    }
    remaining -= take;
  }

  return {
    estimatedCost: Math.round(totalCost * 100) / 100,
    hasCostData,
  };
}

/**
 * Formats a numeric value as Brazilian Real currency (`R$ 42,80`).
 */
export function formatCurrencyBRL(value: number): string {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
