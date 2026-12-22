import type {
  ShoppingListRecord,
  StockIncidentCategory,
  StockIncidentRecord,
  StockLotRecord,
  StockLossType,
} from "../lib/webData";

export type LossReasonChipId =
  | "praga"
  | "vencimento"
  | "estragou"
  | "energia"
  | "armazenamento"
  | "outro";

export interface LossReasonChip {
  id: LossReasonChipId;
  label: string;
  category: StockIncidentCategory;
  defaultLossType: StockLossType;
  defaultTitle: string;
}

export const LOSS_REASON_CHIPS: readonly LossReasonChip[] = [
  {
    id: "praga",
    label: "Praga / Infestação",
    category: "praga",
    defaultLossType: "perda",
    defaultTitle: "Infestação / praga na despensa",
  },
  {
    id: "vencimento",
    label: "Vencido",
    category: "vencimento",
    defaultLossType: "descarte",
    defaultTitle: "Descarte por vencimento",
  },
  {
    id: "estragou",
    label: "Estragou",
    category: "outro",
    defaultLossType: "descarte",
    defaultTitle: "Produto estragado",
  },
  {
    id: "energia",
    label: "Queda de energia",
    category: "energia",
    defaultLossType: "perda",
    defaultTitle: "Queda de energia",
  },
  {
    id: "armazenamento",
    label: "Armazenamento",
    category: "armazenamento",
    defaultLossType: "perda",
    defaultTitle: "Problema de armazenamento",
  },
  {
    id: "outro",
    label: "Outro",
    category: "outro",
    defaultLossType: "perda",
    defaultTitle: "Registro de perda",
  },
] as const;

export interface FifoLossEstimate {
  estimatedCost: number;
  hasCostData: boolean;
}

/**
 * Computes an estimated FIFO loss cost for a given quantity over sorted active lots.
 */
export const estimateFifoLossCost = (
  lots: StockLotRecord[],
  quantity: number,
): FifoLossEstimate => {
  if (quantity <= 0 || lots.length === 0) {
    return { estimatedCost: 0, hasCostData: false };
  }

  let remaining = quantity;
  let totalCost = 0;
  let hasCostData = false;

  for (const lot of lots) {
    if (remaining <= 0) break;
    const available = Math.max(0, Number(lot.quantidade_restante) || 0);
    if (available <= 0) continue;

    const take = Math.min(available, remaining);
    remaining -= take;

    const unitCost =
      lot.custo_unitario !== null && lot.custo_unitario !== undefined
        ? Number(lot.custo_unitario)
        : lot.custo_total !== null &&
            lot.custo_total !== undefined &&
            Number(lot.quantidade_inicial) > 0
          ? Number(lot.custo_total) / Number(lot.quantidade_inicial)
          : 0;

    if (Number.isFinite(unitCost) && unitCost > 0) {
      totalCost += take * unitCost;
      hasCostData = true;
    }
  }

  return {
    estimatedCost: Math.round(totalCost * 100) / 100,
    hasCostData,
  };
};

/**
 * Formats a numeric value in Brazilian Real (BRL).
 */
export const formatBrl = (value: number): string => {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

/**
 * Formats a Date as `YYYY-MM-DD` in local timezone for `<input type="date">`.
 */
export const getLocalDateInputValue = (date: Date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/**
 * Formats an `INCIDENT_CATEGORY` code into a user-friendly Portuguese label.
 */
export const getIncidentCategoryLabel = (category: StockIncidentCategory): string => {
  const match = LOSS_REASON_CHIPS.find((chip) => chip.category === category);
  if (match) return match.label;
  if (category === "acidente") return "Acidente";
  return "Outro";
};

export interface MonthlyLossSummary {
  monthLabel: string;
  purchasedTotal: number;
  avoidableLossTotal: number;
  incidentLossTotal: number;
  totalLoss: number;
  lossPercentage: number;
  purchasedSharePct: number;
  avoidableSharePct: number;
  incidentSharePct: number;
}

const AVOIDABLE_CATEGORIES: ReadonlySet<StockIncidentCategory> = new Set([
  "vencimento",
  "armazenamento",
]);

const isSameYearMonth = (isoOrDate: string | null | undefined, year: number, month: number): boolean => {
  if (!isoOrDate) return false;
  const parsed = new Date(isoOrDate.length === 10 ? `${isoOrDate}T12:00:00` : isoOrDate);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getFullYear() === year && parsed.getMonth() === month;
};

/**
 * Computes the monthly purchases vs. avoidable losses vs. incidents summary.
 */
export const computeMonthlyLossSummary = (
  purchases: ShoppingListRecord[],
  incidents: StockIncidentRecord[],
  referenceDate: Date = new Date(),
): MonthlyLossSummary => {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();

  const rawMonth = referenceDate.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
  const capitalizedMonth = rawMonth.charAt(0).toUpperCase() + rawMonth.slice(1);
  const monthLabel = `${capitalizedMonth}/${year}`;

  const purchasedTotal = purchases.reduce((sum, list) => {
    const dateRef = list.closed_purchase_date ?? list.finalizada_em;
    if (!isSameYearMonth(dateRef, year, month)) return sum;
    return sum + Math.max(0, Number(list.total ?? 0));
  }, 0);

  let avoidableLossTotal = 0;
  let incidentLossTotal = 0;

  for (const incident of incidents) {
    if (!isSameYearMonth(incident.ocorrido_em, year, month)) continue;
    const cost = Math.max(0, Number(incident.custo_total_estimado ?? 0));
    if (AVOIDABLE_CATEGORIES.has(incident.categoria)) {
      avoidableLossTotal += cost;
    } else {
      incidentLossTotal += cost;
    }
  }

  const round2 = (n: number): number => Math.round(n * 100) / 100;
  const roundedPurchased = round2(purchasedTotal);
  const roundedAvoidable = round2(avoidableLossTotal);
  const roundedIncident = round2(incidentLossTotal);
  const totalLoss = round2(roundedAvoidable + roundedIncident);

  const lossPercentage =
    roundedPurchased > 0
      ? Math.round((totalLoss / roundedPurchased) * 1000) / 10
      : totalLoss > 0
        ? 100
        : 0;

  const totalBar = roundedPurchased + totalLoss;
  const purchasedSharePct = totalBar > 0 ? (roundedPurchased / totalBar) * 100 : 0;
  const avoidableSharePct = totalBar > 0 ? (roundedAvoidable / totalBar) * 100 : 0;
  const incidentSharePct = totalBar > 0 ? (roundedIncident / totalBar) * 100 : 0;

  return {
    monthLabel,
    purchasedTotal: roundedPurchased,
    avoidableLossTotal: roundedAvoidable,
    incidentLossTotal: roundedIncident,
    totalLoss,
    lossPercentage,
    purchasedSharePct,
    avoidableSharePct,
    incidentSharePct,
  };
};
