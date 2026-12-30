export type StockProgressColor = "bg-error" | "bg-warning" | "bg-success";

export const DEFAULT_EXPIRY_ALERT_DAYS = 7;
export const MIN_EXPIRY_ALERT_DAYS = 0;
export const MAX_EXPIRY_ALERT_DAYS = 365;
export const MIN_EXPIRY_ALERT_HOURS = 1;
export const MAX_EXPIRY_ALERT_HOURS = 168;
export const EXPIRY_ALERT_DAY_PRESETS = [3, 5, 7, 14, 30] as const;
export const EXPIRY_ALERT_HOUR_PRESETS = [12, 24, 48, 72] as const;

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

export interface ExpiryAlertWindow {
  days: number;
  hours: number | null;
}

export interface ExpiryWindowCutoff {
  window: ExpiryAlertWindow;
  cutoffDate: Date;
  cutoffIsoDate: string;
  cutoffIsoTimestamp: string;
}

export interface ExpiryAlertOptions {
  days?: number;
  hours?: number | null;
  quantity?: number | null;
  validadeNaoAplica?: boolean | null;
  referenceDate?: Date;
}

export interface StockExpiringItemCandidate {
  quantity?: number | null;
  quantidade?: number | null;
  validityDate?: string | null;
  data_validade_alerta?: string | null;
  data_validade?: string | null;
  validadeNaoAplica?: boolean | null;
  validade_nao_aplica?: boolean | null;
  naoAplicaValidade?: boolean | null;
}

export interface StockExpiryBadgeInfo {
  label: string;
  variant: "error" | "warning";
  daysRemaining: number;
}

export interface StockAlertCounts {
  lowCount: number;
  outCount: number;
  warningCount: number;
}

/**
 * Returns true when an inventory item has no remaining quantity.
 */
export const isStockOut = (quantity: number): boolean => quantity <= 0;

/**
 * Returns true when an inventory item is strictly below its minimum threshold
 * while still having stock remaining (mutually exclusive with isStockOut).
 */
export const isStockLow = (quantity: number, minStock: number): boolean =>
  quantity > 0 && minStock > 0 && quantity < minStock;

/**
 * Computes the progress percentage relative to minStock (0..100).
 */
export const getStockPercent = (quantity: number, minStock: number): number => {
  if (minStock > 0) {
    return Math.min(100, Math.max(0, Math.round((quantity / minStock) * 100)));
  }
  return quantity > 0 ? 100 : 0;
};

/**
 * Returns the semantic progress bar color:
 * - error when out of stock
 * - warning when strictly below minimum stock
 * - success when at or above minimum stock (100%)
 */
export const getStockProgressColor = (quantity: number, minStock: number): StockProgressColor => {
  if (isStockOut(quantity)) return "bg-error";
  if (isStockLow(quantity, minStock)) return "bg-warning";
  return "bg-success";
};

const formatLocalIsoDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseValidityDateValue = (validityDate: string): Date | null => {
  const trimmed = validityDate.trim();
  if (!trimmed) return null;
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? new Date(`${trimmed}T00:00:00`)
    : new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/**
 * Normalizes user/group expiry alert thresholds to safe domain bounds.
 *
 * @param input - Optional days and hours thresholds
 * @returns Normalized window with days (default 7) and optional hours (null when unset)
 */
export const normalizeExpiryAlertWindow = (input?: {
  days?: number | null;
  hours?: number | null;
}): ExpiryAlertWindow => {
  const rawDays = input?.days;
  const days =
    typeof rawDays === "number" && Number.isFinite(rawDays)
      ? Math.min(MAX_EXPIRY_ALERT_DAYS, Math.max(MIN_EXPIRY_ALERT_DAYS, Math.round(rawDays)))
      : DEFAULT_EXPIRY_ALERT_DAYS;

  const rawHours = input?.hours;
  const hours =
    typeof rawHours === "number" && Number.isFinite(rawHours) && rawHours > 0
      ? Math.min(MAX_EXPIRY_ALERT_HOURS, Math.max(MIN_EXPIRY_ALERT_HOURS, Math.round(rawHours)))
      : null;

  return { days, hours };
};

/**
 * Computes the effective expiration alert cutoff combining day lead-time and an optional short hour window.
 *
 * @param window - Configured alert window (days + optional hours)
 * @param referenceDate - Reference timestamp (defaults to now)
 * @returns Normalized window and cutoff timestamps/dates
 */
export const computeExpiryWindowCutoff = (
  window?: Partial<ExpiryAlertWindow>,
  referenceDate: Date = new Date(),
): ExpiryWindowCutoff => {
  const normalized = normalizeExpiryAlertWindow(window);
  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);

  const dayCutoffMs = today.getTime() + normalized.days * MS_PER_DAY;
  const hoursCutoffMs =
    normalized.hours !== null
      ? referenceDate.getTime() + normalized.hours * MS_PER_HOUR
      : Number.NEGATIVE_INFINITY;

  const cutoffDate = new Date(Math.max(dayCutoffMs, hoursCutoffMs));
  return {
    window: normalized,
    cutoffDate,
    cutoffIsoDate: formatLocalIsoDate(cutoffDate),
    cutoffIsoTimestamp: cutoffDate.toISOString(),
  };
};

/**
 * Returns true when an item has a validityDate that is expired or expires within the configured window.
 * Items with `quantity <= 0` or `validadeNaoAplica: true` are ignored.
 *
 * @param validityDate - Expiration date (`YYYY-MM-DD`) or ISO timestamp
 * @param daysOrOptions - Number of days or detailed alert options
 * @param referenceDate - Reference date/time (defaults to now)
 * @returns Whether the item should trigger an expiration alert
 */
export const isStockExpiring = (
  validityDate?: string | null,
  daysOrOptions: number | ExpiryAlertOptions = DEFAULT_EXPIRY_ALERT_DAYS,
  referenceDate: Date = new Date(),
): boolean => {
  const options: ExpiryAlertOptions =
    typeof daysOrOptions === "number" ? { days: daysOrOptions } : (daysOrOptions ?? {});

  if (options.validadeNaoAplica === true) return false;
  if (typeof options.quantity === "number" && options.quantity <= 0) return false;
  if (!validityDate) return false;

  const expiry = parseValidityDateValue(validityDate);
  if (!expiry) return false;

  const ref = options.referenceDate ?? referenceDate;
  const { cutoffDate } = computeExpiryWindowCutoff(
    { days: options.days, hours: options.hours },
    ref,
  );

  return expiry.getTime() <= cutoffDate.getTime();
};

/**
 * Evaluates expiration alert status for a stock item record while ignoring zero-quantity
 * and non-perishable (`validade_nao_aplica`) items.
 *
 * @param item - Stock item fields
 * @param window - Alert window configuration (days and optional hours)
 * @param referenceDate - Reference date/time (defaults to now)
 * @returns True when the item is expired or expiring within the configured window
 */
export const isStockItemExpiring = (
  item: StockExpiringItemCandidate,
  window?: Partial<ExpiryAlertWindow>,
  referenceDate: Date = new Date(),
): boolean => {
  const quantity = item.quantity ?? item.quantidade;
  if (typeof quantity === "number" && quantity <= 0) return false;

  const validadeNaoAplica =
    item.validadeNaoAplica ?? item.validade_nao_aplica ?? item.naoAplicaValidade;
  if (validadeNaoAplica === true) return false;

  const validityDate = item.validityDate ?? item.data_validade_alerta ?? item.data_validade;
  return isStockExpiring(validityDate, {
    days: window?.days,
    hours: window?.hours,
    quantity,
    validadeNaoAplica,
    referenceDate,
  });
};

/**
 * Computes the UI badge metadata for a stock item's expiration status using the user's
 * configured alert window while ignoring zero-quantity and non-perishable items.
 *
 * @param item - Stock item fields
 * @param window - Configured alert window (days and optional short hours)
 * @param referenceDate - Reference date/time (defaults to now)
 * @returns Badge label, semantic variant, and days remaining, or null when no alert applies
 */
export const getStockExpiryBadgeInfo = (
  item: StockExpiringItemCandidate,
  window?: Partial<ExpiryAlertWindow>,
  referenceDate: Date = new Date(),
): StockExpiryBadgeInfo | null => {
  const quantity = item.quantity ?? item.quantidade;
  if (typeof quantity === "number" && quantity <= 0) return null;

  const validadeNaoAplica =
    item.validadeNaoAplica ?? item.validade_nao_aplica ?? item.naoAplicaValidade;
  if (validadeNaoAplica === true) return null;

  const validityDate = item.validityDate ?? item.data_validade_alerta ?? item.data_validade;
  if (!validityDate) return null;

  const expiry = parseValidityDateValue(validityDate);
  if (!expiry) return null;

  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);

  const expiryMidnight = new Date(expiry.getFullYear(), expiry.getMonth(), expiry.getDate());
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(validityDate.trim());
  const daysRemaining = Math.round((expiryMidnight.getTime() - today.getTime()) / MS_PER_DAY);

  if (isDateOnly ? daysRemaining < 0 : expiry.getTime() < referenceDate.getTime()) {
    return {
      label: "Vencido!",
      variant: "error",
      daysRemaining,
    };
  }

  if (daysRemaining === 0) {
    return {
      label: "Vence hoje!",
      variant: "error",
      daysRemaining: 0,
    };
  }

  if (!isStockItemExpiring(item, window, referenceDate)) {
    return null;
  }

  const normalized = normalizeExpiryAlertWindow(window);
  const diffHours = Math.ceil((expiry.getTime() - referenceDate.getTime()) / MS_PER_HOUR);
  if (!isDateOnly && normalized.hours !== null && diffHours > 0 && diffHours <= normalized.hours) {
    return {
      label: `Vence em ${diffHours}h`,
      variant: "warning",
      daysRemaining,
    };
  }

  return {
    label: `Vence em ${daysRemaining}d`,
    variant: "warning",
    daysRemaining,
  };
};

/**
 * Counts low and out-of-stock items without double counting zero-quantity items.
 */
export const countStockAlerts = <T extends { quantity: number; minStock: number }>(
  items: readonly T[],
): StockAlertCounts => {
  let lowCount = 0;
  let outCount = 0;

  for (const item of items) {
    if (isStockOut(item.quantity)) {
      outCount += 1;
    } else if (isStockLow(item.quantity, item.minStock)) {
      lowCount += 1;
    }
  }

  return {
    lowCount,
    outCount,
    warningCount: lowCount + outCount,
  };
};
