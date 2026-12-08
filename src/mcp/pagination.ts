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
 */
export const normalizeSearchText = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/**
 * Checks whether any candidate field contains the normalized search query.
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
