export type StockProgressColor = "bg-error" | "bg-warning" | "bg-success";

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

/**
 * Returns true when an item has a validityDate that is expired or expires within `days` days.
 */
export const isStockExpiring = (
  validityDate?: string | null,
  days = 7,
  referenceDate: Date = new Date(),
): boolean => {
  if (!validityDate) return false;
  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);
  const cutoff = new Date(today.getTime() + days * 24 * 60 * 60 * 1000);
  const expiry = new Date(`${validityDate}T00:00:00`);
  if (Number.isNaN(expiry.getTime())) return false;
  return expiry <= cutoff;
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
