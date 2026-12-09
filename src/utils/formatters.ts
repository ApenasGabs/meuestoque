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

/**
 * Formats an ISO date string (YYYY-MM-DD) as DD/MM/YYYY without timezone shifts.
 */
export const formatIsoDatePtBr = (isoDate: string | null | undefined): string => {
  if (!isoDate) return "não informada";
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
};

/**
 * Formats an ISO timestamp as "DD/MM/YYYY, HH:mm" in pt-BR (omitting noisy seconds).
 */
export const formatDateTimePtBr = (isoTimestamp: string | null | undefined): string => {
  if (!isoTimestamp) return "Sem data";
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
};
