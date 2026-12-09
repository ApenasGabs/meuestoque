const brlCurrencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats a numeric amount in Brazilian Real using Intl.NumberFormat ("R$ 12,34").
 * Normalizes non-breaking spaces to regular spaces for predictable layout and assertions.
 */
export const formatBrl = (value: number): string => {
  const safeValue = Number.isFinite(value) ? value : 0;
  return brlCurrencyFormatter.format(safeValue).replace(/\u00a0/g, " ");
};

/**
 * Formats a decimal number using pt-BR comma notation (e.g. 1.5 -> "1,5").
 */
export const formatDecimalPtBr = (value: number, maxFractionDigits = 2): string => {
  const safeValue = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits,
  }).format(safeValue);
};
