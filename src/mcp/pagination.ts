import { z } from "zod";

export const DEFAULT_MCP_LIMIT = 30;
export const MAX_MCP_LIMIT = 100;
export const DEFAULT_MCP_OFFSET = 0;

export const GROUP_ID_DESCRIPTION = "ID ou nome do grupo (opcional se houver apenas 1 grupo).";

export const paginationInputFields = {
  search: z
    .string()
    .optional()
    .describe("Busca textual parcial (ignora maiúsculas e acentos)."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_MCP_LIMIT)
    .default(DEFAULT_MCP_LIMIT)
    .describe(`Máximo de itens retornados (padrão ${DEFAULT_MCP_LIMIT}, máx ${MAX_MCP_LIMIT}).`),
  offset: z
    .number()
    .int()
    .min(0)
    .max(100000)
    .default(DEFAULT_MCP_OFFSET)
    .describe("Deslocamento inicial para paginação (padrão 0)."),
  compact: z
    .boolean()
    .default(true)
    .describe("Se true (padrão), retorna apenas campos essenciais para economizar contexto."),
};

/**
 * Normalizes text for case-insensitive and accent-insensitive substring search.
 *
 * @param text - Raw input string to normalize.
 * @returns Lowercased, trimmed string without combining diacritical marks.
 * @example
 * normalizeSearchText("  Feijão Carioca "); // "feijao carioca"
 */
export const normalizeSearchText = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/**
 * Checks whether any candidate field contains the normalized search query.
 *
 * @param query - Optional search text; when empty or undefined, all items match.
 * @param candidates - Candidate field values to inspect.
 * @returns `true` if `query` is empty or matches at least one candidate.
 * @example
 * matchesSearchQuery("acucar", "Açúcar Cristal", "Mercearia"); // true
 */
export const matchesSearchQuery = (
  query: string | undefined,
  ...candidates: Array<string | null | undefined>
): boolean => {
  const normalizedQuery = query ? normalizeSearchText(query) : "";
  if (!normalizedQuery) return true;
  return candidates.some(
    (candidate) => typeof candidate === "string" && normalizeSearchText(candidate).includes(normalizedQuery),
  );
};

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
}

/**
 * Slices an array into a bounded page and returns pagination metadata.
 *
 * @param allItems - Full list of matching items prior to slicing.
 * @param rawLimit - Requested page size (clamped to `[1, MAX_MCP_LIMIT]`, defaults to `DEFAULT_MCP_LIMIT`).
 * @param rawOffset - Zero-based starting index (clamped to `>= 0`, defaults to `DEFAULT_MCP_OFFSET`).
 * @returns Paginated slice along with `total`, `limit`, `offset`, and `has_more`.
 * @example
 * paginateItems(["a", "b", "c"], 2, 0); // { items: ["a", "b"], total: 3, limit: 2, offset: 0, has_more: true }
 */
export const paginateItems = <T>(
  allItems: T[],
  rawLimit?: number,
  rawOffset?: number,
): PaginatedResult<T> => {
  const parsedLimit = Number(rawLimit ?? DEFAULT_MCP_LIMIT);
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(MAX_MCP_LIMIT, Math.max(1, Math.trunc(parsedLimit)))
    : DEFAULT_MCP_LIMIT;

  const parsedOffset = Number(rawOffset ?? DEFAULT_MCP_OFFSET);
  const offset = Number.isFinite(parsedOffset)
    ? Math.max(0, Math.trunc(parsedOffset))
    : DEFAULT_MCP_OFFSET;

  const total = allItems.length;
  const items = allItems.slice(offset, offset + limit);
  const has_more = offset + items.length < total;

  return {
    items,
    total,
    limit,
    offset,
    has_more,
  };
};
