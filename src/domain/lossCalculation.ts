import type {
  ShoppingListRecord,
  StockIncidentCategory,
  StockIncidentRecord,
  StockLotRecord,
  StockLossType,
  StockMovementRecord,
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

/**
 * Returns true if the incident category represents an avoidable loss (`vencimento` or `armazenamento`).
 */
export const isAvoidableLossCategory = (category: StockIncidentCategory): boolean => {
  return category === "vencimento" || category === "armazenamento";
};

/**
 * Returns true if a stock movement type represents a loss or discard (`perda` or `descarte`).
 */
export const isLossMovementType = (tipo: StockMovementRecord["tipo"]): boolean => {
  return tipo === "perda" || tipo === "descarte";
};

export interface MonthlyLossSummary {
  monthLabel: string;
  purchasedTotal: number;
  avoidableLossTotal: number;
  incidentLossTotal: number;
  totalLoss: number;
  lossPercentage: number;
  purchasedPct: number;
  avoidablePct: number;
  incidentPct: number;
}

const MONTH_ABBR_PT_BR = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
] as const;

const isSameMonth = (isoOrDate: string | null | undefined, refYear: number, refMonth: number): boolean => {
  if (!isoOrDate) return false;
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getUTCFullYear() === refYear && parsed.getUTCMonth() === refMonth;
};

/**
 * Computes monthly comparison between purchases and losses (avoidable vs. incidents).
 */
export const computeMonthlyLossSummary = (
  purchases: Pick<ShoppingListRecord, "total" | "closed_purchase_date" | "finalizada_em">[],
  incidents: Pick<StockIncidentRecord, "categoria" | "custo_total_estimado" | "ocorrido_em">[],
  referenceDate: Date = new Date(),
): MonthlyLossSummary => {
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth();
  const monthLabel = `${MONTH_ABBR_PT_BR[refMonth]}/${refYear}`;

  const purchasedTotal = purchases.reduce((sum, list) => {
    const dateRef = list.closed_purchase_date ?? list.finalizada_em;
    if (!isSameMonth(dateRef, refYear, refMonth)) return sum;
    return sum + Math.max(0, Number(list.total) || 0);
  }, 0);

  let avoidableLossTotal = 0;
  let incidentLossTotal = 0;

  for (const incident of incidents) {
    if (!isSameMonth(incident.ocorrido_em, refYear, refMonth)) continue;
    const cost = Math.max(0, Number(incident.custo_total_estimado) || 0);
    if (isAvoidableLossCategory(incident.categoria)) {
      avoidableLossTotal += cost;
    } else {
      incidentLossTotal += cost;
    }
  }

  const totalLoss = avoidableLossTotal + incidentLossTotal;
  const lossPercentage =
    purchasedTotal > 0
      ? Math.round((totalLoss / purchasedTotal) * 1000) / 10
      : totalLoss > 0
        ? 100
        : 0;

  const grandTotal = purchasedTotal + totalLoss;
  const purchasedPct = grandTotal > 0 ? (purchasedTotal / grandTotal) * 100 : 0;
  const avoidablePct = grandTotal > 0 ? (avoidableLossTotal / grandTotal) * 100 : 0;
  const incidentPct = grandTotal > 0 ? (incidentLossTotal / grandTotal) * 100 : 0;

  return {
    monthLabel,
    purchasedTotal: Math.round(purchasedTotal * 100) / 100,
    avoidableLossTotal: Math.round(avoidableLossTotal * 100) / 100,
    incidentLossTotal: Math.round(incidentLossTotal * 100) / 100,
    totalLoss: Math.round(totalLoss * 100) / 100,
    lossPercentage,
    purchasedPct,
    avoidablePct,
    incidentPct,
  };
};

export interface ConsumptionStats {
  totalConsumed: number;
  totalAdded: number;
  autoConsumedCount: number;
  avgDaily: number;
  avgWeekly: number;
  avgMonthly: number;
  hasLossMovements: boolean;
}

/**
 * Computes 30-day consumption statistics while explicitly excluding `perda` and `descarte` movements.
 */
export const computeConsumptionStats = (
  movements: Pick<StockMovementRecord, "tipo" | "quantidade" | "criado_em">[],
  referenceDate: Date = new Date(),
): ConsumptionStats => {
  const cutoff = new Date(referenceDate);
  cutoff.setDate(cutoff.getDate() - 30);

  const recentMovements = movements.filter((m) => new Date(m.criado_em) >= cutoff);

  const totalConsumed = recentMovements
    .filter(
      (m) =>
        !isLossMovementType(m.tipo) &&
        (m.tipo === "saida" || m.tipo === "consumo" || m.tipo === "consumo_auto"),
    )
    .reduce((sum, m) => sum + Math.max(0, Number(m.quantidade) || 0), 0);

  const totalAdded = recentMovements
    .filter((m) => m.tipo === "entrada")
    .reduce((sum, m) => sum + Math.max(0, Number(m.quantidade) || 0), 0);

  const autoConsumedCount = recentMovements.filter((m) => m.tipo === "consumo_auto").length;
  const hasLossMovements = movements.some((m) => isLossMovementType(m.tipo));

  return {
    totalConsumed,
    totalAdded,
    autoConsumedCount,
    avgDaily: totalConsumed / 30,
    avgWeekly: totalConsumed / 4.3,
    avgMonthly: totalConsumed,
    hasLossMovements,
  };
};
