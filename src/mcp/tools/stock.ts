import { z } from "zod";
import { computeExpiryWindowCutoff } from "../../utils/stockStatus";
import { type AuthenticatedContext, type McpUserGroup } from "../auth";
import { isMissingAuditColumnError, loadMcpProfileNamesByIds } from "../audit";
import { extractContext, extractWriteContext } from "../context";
import { fetchUserExpiryAlertPreferences } from "../preferences";
import {
  GROUP_ID_DESCRIPTION,
  matchesSearchQuery,
  paginateItems,
  paginationInputFields,
} from "../pagination";
import {
  mcpDatabaseErrorResult,
  mcpErrorResult,
  mcpJsonResult,
  mcpTextResult,
  resolveGroupOrError,
  type McpToolErrorResult,
} from "../responses";

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
} as const;

const isMissingArchivedAtColumnError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const errObj = error as { code?: string; message?: string };
  const code = errObj.code ?? "";
  const message = (errObj.message ?? "").toLowerCase();
  if (!message.includes("archived_at")) return false;
  return (
    code === "42703" ||
    code === "PGRST204" ||
    message.includes("does not exist") ||
    message.includes("schema cache")
  );
};

const isMissingRpcFunctionError = (error: unknown, rpcName: string): boolean => {
  if (!error || typeof error !== "object") return false;
  const errObj = error as { code?: string; message?: string };
  const code = errObj.code ?? "";
  const message = (errObj.message ?? "").toLowerCase();
  return (
    (code === "42883" || code === "PGRST202" || message.includes("could not find the function")) &&
    message.includes(rpcName.toLowerCase())
  );
};
import { toUnit } from "../../types/inventory.types";
import {
  extractStockProductIdentity,
  isSameStockBaseProduct,
} from "../../domain/stockProductIdentity";
import {
  computeDominantPackEquivalence,
  summarizeActiveBrandsFromLots,
  type PackLotInput,
} from "../../domain/packEquivalence";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isValidIsoDate = (dateStr: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === dateStr;
};

const DUPLICATE_STOP_WORDS = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "com",
  "sem",
  "para",
  "tipo",
  "un",
  "kg",
  "g",
  "ml",
  "l",
  "pct",
  "cx",
]);

const DUPLICATE_ABBREVIATIONS: Record<string, string> = {
  bov: "bovino",
  bovina: "bovino",
  suin: "suino",
  suina: "suino",
  frg: "frango",
  fgo: "frango",
  int: "integral",
  desn: "desnatado",
  desnat: "desnatado",
  semidesn: "semidesnatado",
  refri: "refrigerante",
  refrig: "refrigerante",
  bisc: "biscoito",
  bol: "bolacha",
  mus: "mussarela",
  muss: "mussarela",
};

/**
 * Normaliza o nome do item de estoque para comparação aproximada e deduplicação.
 * Remove acentuação, caracteres especiais e normaliza espaçamentos.
 *
 * @param name - Nome original do item de estoque
 * @returns Nome normalizado em minúsculas sem pontuação
 */
export const normalizeStockNameForComparison = (name: string): string =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const singularizeToken = (token: string): string => {
  if (token.length <= 3) return token;
  if (token.endsWith("oes") || token.endsWith("aes")) {
    return `${token.slice(0, -3)}ao`;
  }
  if (token.endsWith("is") && token.length > 4) {
    return `${token.slice(0, -2)}l`;
  }
  if (token.endsWith("ns") && token.length > 4) {
    return `${token.slice(0, -2)}m`;
  }
  if (token.endsWith("res") && token.length > 4) {
    return token.slice(0, -2);
  }
  if (token.endsWith("s") && !token.endsWith("ss")) {
    return token.slice(0, -1);
  }
  return token;
};

/**
 * Segmenta o nome de um item em tokens léxicos normalizados, expandindo abreviações
 * conhecidas (ex: 'desn' -> 'desnatado') e removendo stop-words/unidades comuns.
 *
 * @param name - Nome do item de estoque
 * @returns Lista de tokens normalizados no singular
 */
export const tokenizeStockName = (name: string): string[] => {
  const normalized = normalizeStockNameForComparison(name);
  if (!normalized) return [];

  const tokens: string[] = [];
  for (const raw of normalized.split(/\s+/)) {
    if (!raw || DUPLICATE_STOP_WORDS.has(raw) || /^\d+$/.test(raw)) continue;
    const expanded = DUPLICATE_ABBREVIATIONS[raw] ?? raw;
    tokens.push(singularizeToken(expanded));
  }
  return tokens;
};

/**
 * Extrai a especificação de embalagem ou grandeza física de um nome de item de estoque
 * (massa, volume ou contagem/unidades), convertendo para unidades-base para comparação.
 *
 * @param name - Nome do item de estoque (ex: "Leite 1L", "Café 500g", "Ovos 1 dz")
 * @returns Especificação física detectada ou `null` se nenhuma grandeza for identificada
 */
export const extractPackageSpec = (
  name: string,
): { amount: number; dimension: "mass" | "volume" | "count"; baseUnits: number } | null => {
  const norm = normalizeStockNameForComparison(name);
  const regex = /\b(\d+(?:[.,]\d+)?)\s*(kg|quilos?|g|gramas?|l|litros?|ml|un|unidades?|duzias?|dz)\b/i;
  const match = norm.match(regex);
  if (!match) return null;
  const num = parseFloat(match[1].replace(",", "."));
  if (Number.isNaN(num) || num <= 0) return null;
  const unitStr = match[2].toLowerCase();

  if (unitStr.startsWith("kg") || unitStr.startsWith("quilo")) {
    return { amount: num, dimension: "mass", baseUnits: num * 1000 };
  }
  if (unitStr === "g" || unitStr.startsWith("grama")) {
    return { amount: num, dimension: "mass", baseUnits: num };
  }
  if (unitStr === "l" || unitStr.startsWith("litro")) {
    return { amount: num, dimension: "volume", baseUnits: num * 1000 };
  }
  if (unitStr === "ml") {
    return { amount: num, dimension: "volume", baseUnits: num };
  }
  if (unitStr.startsWith("duzia") || unitStr === "dz") {
    return { amount: num, dimension: "count", baseUnits: num * 12 };
  }
  if (unitStr.startsWith("un")) {
    return { amount: num, dimension: "count", baseUnits: num };
  }
  return null;
};

const VARIANT_CONFLICT_GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ["integral", "branco", "parboilizado", "arboreo", "desnatado", "semidesnatado"],
  ["preto", "carioca", "fradinho", "jalo", "rajado"],
  ["tipo 1", "tipo 2", "tipo 3"],
  ["tradicional", "extraforte", "descafeinado"],
  ["refinado", "cristal", "demerara", "mascavo", "confeiteiro"],
];

const hasStockVariantConflict = (nameA: string, nameB: string): boolean => {
  const normA = normalizeStockNameForComparison(nameA);
  const normB = normalizeStockNameForComparison(nameB);
  if (!normA || !normB) return false;

  const extractMarkers = (norm: string): Set<string> => {
    const markers = new Set<string>();
    const expanded = norm
      .replace(/\bint\b/g, "integral")
      .replace(/\bdesn(?:at)?\b/g, "desnatado")
      .replace(/\bsemidesn\b/g, "semidesnatado")
      .replace(/\btrad\b/g, "tradicional");

    for (const group of VARIANT_CONFLICT_GROUPS) {
      for (const variant of group) {
        const regex = new RegExp(`\\b${variant.replace(/\s+/g, "\\s+")}\\b`);
        if (regex.test(expanded)) {
          markers.add(variant);
        }
      }
    }
    return markers;
  };

  const markersA = extractMarkers(normA);
  const markersB = extractMarkers(normB);

  for (const group of VARIANT_CONFLICT_GROUPS) {
    const inA = group.filter((v) => markersA.has(v));
    const inB = group.filter((v) => markersB.has(v));
    if (inA.length > 0 && inB.length > 0 && !inA.some((v) => inB.includes(v))) {
      return true;
    }
  }
  return false;
};

/**
 * Calcula a similaridade entre dois nomes de itens de estoque (0 a 1).
 * Compara tokens normalizados, agrupa itens do mesmo produto base com marcas distintas
 * (ex: "Arroz Tipo 1 Camil 5kg" vs "Arroz Tipo 1 Tio João 1kg"), bloqueia conflitos
 * de variante (ex: "Arroz Tipo 1" vs "Arroz Integral") e penaliza embalagens divergentes
 * quando não há marca envolvida (ex: "20 unidades" vs "5 dúzias").
 *
 * @param nameA - Primeiro nome de item para comparação
 * @param nameB - Segundo nome de item para comparação
 * @returns Coeficiente de similaridade entre 0 e 1
 */
export const computeStockNameSimilarity = (nameA: string, nameB: string): number => {
  const normA = normalizeStockNameForComparison(nameA);
  const normB = normalizeStockNameForComparison(nameB);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  if (hasStockVariantConflict(nameA, nameB)) {
    return 0.2;
  }

  const identityA = extractStockProductIdentity(nameA);
  const identityB = extractStockProductIdentity(nameB);
  if (
    (identityA.brand !== null || identityB.brand !== null) &&
    identityA.normalizedBaseKey &&
    identityA.normalizedBaseKey === identityB.normalizedBaseKey
  ) {
    return 0.96;
  }

  // Penalizar a similaridade quando ambos os nomes especificarem grandezas numéricas ou unidades incompatíveis (ex: 20 unidades vs 5 duzias, 397g vs 1kg)
  const specA = extractPackageSpec(nameA);
  const specB = extractPackageSpec(nameB);
  if (specA && specB) {
    if (specA.dimension !== specB.dimension) {
      return 0.2;
    }
    const ratio =
      Math.min(specA.baseUnits, specB.baseUnits) / Math.max(specA.baseUnits, specB.baseUnits);
    if (ratio < 0.85) {
      return 0.2;
    }
  }

  const tokensA = tokenizeStockName(nameA);
  const tokensB = tokenizeStockName(nameB);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const keyA = [...new Set(tokensA)].sort().join(" ");
  const keyB = [...new Set(tokensB)].sort().join(" ");
  if (keyA === keyB) return 0.98;

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let matches = 0;

  for (const tA of setA) {
    if (setB.has(tA)) {
      matches += 1;
    } else {
      for (const tB of setB) {
        if ((tA.length >= 4 && tB.startsWith(tA)) || (tB.length >= 4 && tA.startsWith(tB))) {
          matches += 0.85;
          break;
        }
      }
    }
  }

  return (2 * matches) / (setA.size + setB.size);
};

const verifyItemGroupAccessOrError = (
  itemGroupId: string | undefined | null,
  groups: McpUserGroup[] | undefined,
  requestedGroupInput?: string,
): McpToolErrorResult | null => {
  const groupList = Array.isArray(groups) ? groups : [];

  if (requestedGroupInput) {
    const groupResolution = resolveGroupOrError(groupList, requestedGroupInput);
    if ("errorResult" in groupResolution) {
      return groupResolution.errorResult;
    }
    if (itemGroupId && itemGroupId !== groupResolution.groupId) {
      return mcpErrorResult("GROUP_ACCESS_DENIED", "Acesso negado ao grupo especificado.");
    }
    return null;
  }

  if (itemGroupId && groupList.length > 0 && !groupList.some((g) => g.id === itemGroupId)) {
    return mcpErrorResult("GROUP_ACCESS_DENIED", "Acesso negado ao grupo especificado.");
  }

  return null;
};

export const registerStockTools = (server: unknown) => {
  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "get_stock_items",
    {
      title: "Get Stock Items",
      description:
        "Lista itens do estoque baseados num filtro (todos, em_estoque, baixo, vencendo, vencido, sem_validade, zerado, arquivados). Por padrão oculta itens arquivados, exceto com include_archived=true ou filtro='arquivados'.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        filtro: z
          .enum([
            "todos",
            "em_estoque",
            "baixo",
            "vencendo",
            "vencido",
            "sem_validade",
            "zerado",
            "arquivados",
          ])
          .default("todos"),
        dias_vencimento: z
          .number()
          .int()
          .min(0)
          .max(365)
          .optional()
          .describe(
            "Janela em dias para o filtro 'vencendo' (padrão: preferência configurada no perfil do usuário ou 7 dias).",
          ),
        include_archived: z
          .boolean()
          .default(false)
          .describe(
            "Se true, inclui itens arquivados na listagem (padrão false; ignorado quando filtro='arquivados')",
          ),
        ...paginationInputFields,
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractContext(extra);
      const { supabase } = context;
      const groupResolution = resolveGroupOrError(
        context.groups,
        (args as { group_id?: string }).group_id,
      );
      if ("errorResult" in groupResolution) {
        return groupResolution.errorResult;
      }
      const { groupId } = groupResolution;

      const filtro = (args as { filtro?: string }).filtro ?? "todos";
      const explicitDays = (args as { dias_vencimento?: number }).dias_vencimento;
      const includeArchived = Boolean((args as { include_archived?: boolean }).include_archived);

      const typedArgs = args as {
        search?: string;
        limit?: number;
        offset?: number;
        compact?: boolean;
      };

      let vencendoCutoffIsoDate: string | null = null;
      if (filtro === "vencendo") {
        const alertWindow =
          explicitDays !== undefined
            ? { days: explicitDays, hours: null }
            : await fetchUserExpiryAlertPreferences(context);
        vencendoCutoffIsoDate = computeExpiryWindowCutoff(alertWindow).cutoffIsoDate;
      }

      const executeQuery = async (withArchivedSupport: boolean, withAuditSupport: boolean) => {
        const baseFields =
          "id, nome, categoria, quantidade, quantidade_minima, unidade, data_compra, data_validade, data_validade_alerta, auto_adicionar_lista, validade_nao_aplica";
        const selectFields = [
          baseFields,
          ...(withArchivedSupport ? ["archived_at"] : []),
          ...(withAuditSupport ? ["atualizado_em, updated_by"] : []),
        ].join(", ");

        let query = supabase
          .from("stock_items")
          .select(selectFields)
          .eq("group_id", groupId);

        if (filtro === "em_estoque") {
          query = query.gt("quantidade", 0);
        } else if (filtro === "baixo") {
          // O filtro "baixo" é refinado em memória abaixo pois PostgREST não compara duas colunas diretamente sem RPC.
        } else if (filtro === "zerado") {
          query = query.lte("quantidade", 0);
        } else if (filtro === "sem_validade") {
          query = query
            .gt("quantidade", 0)
            .eq("validade_nao_aplica", false)
            .is("data_validade_alerta", null);
        } else if (filtro === "vencendo" && vencendoCutoffIsoDate) {
          query = query
            .gt("quantidade", 0)
            .eq("validade_nao_aplica", false)
            .lte("data_validade_alerta", vencendoCutoffIsoDate);
        } else if (filtro === "vencido") {
          const today = new Date().toISOString().slice(0, 10);
          query = query
            .gt("quantidade", 0)
            .eq("validade_nao_aplica", false)
            .lt("data_validade_alerta", today);
        }

        if (withArchivedSupport) {
          if (filtro === "arquivados") {
            query = query.not("archived_at", "is", null);
          } else if (!includeArchived) {
            query = query.is("archived_at", null);
          }
        }

        return await query;
      };

      let withArchivedSupport = true;
      let withAuditSupport = true;
      let { data, error } = await executeQuery(withArchivedSupport, withAuditSupport);
      if (error && isMissingAuditColumnError(error)) {
        withAuditSupport = false;
        const retryAudit = await executeQuery(withArchivedSupport, withAuditSupport);
        data = retryAudit.data;
        error = retryAudit.error;
      }
      if (error && isMissingArchivedAtColumnError(error)) {
        if (filtro === "arquivados") {
          const emptyPaged = paginateItems([], typedArgs.limit, typedArgs.offset);
          return mcpJsonResult({
            total: 0,
            limit: emptyPaged.limit,
            offset: emptyPaged.offset,
            has_more: false,
            items: [],
          });
        }
        withArchivedSupport = false;
        const fallbackRes = await executeQuery(withArchivedSupport, withAuditSupport);
        data = fallbackRes.data;
        error = fallbackRes.error;
      }

      if (error) {
        return mcpDatabaseErrorResult(
          "get_stock_items",
          "Falha ao carregar itens do estoque.",
          error,
        );
      }

      type StockListRow = {
        id: string;
        nome: string;
        categoria?: string | null;
        quantidade?: number | null;
        quantidade_minima?: number | null;
        unidade?: string | null;
        data_compra?: string | null;
        data_validade?: string | null;
        data_validade_alerta?: string | null;
        auto_adicionar_lista?: boolean | null;
        validade_nao_aplica?: boolean | null;
        archived_at?: string | null;
        atualizado_em?: string | null;
        updated_by?: string | null;
      };

      const rows = (Array.isArray(data) ? data : []) as unknown as StockListRow[];
      const filteredByArchive =
        filtro === "arquivados"
          ? rows.filter((item) => Boolean(item.archived_at))
          : includeArchived
            ? rows
            : rows.filter((item) => !item.archived_at);

      const filteredByStatus =
        filtro === "baixo"
          ? filteredByArchive.filter(
              (item) =>
                (item.quantidade_minima ?? 0) > 0 &&
                (item.quantidade ?? 0) <= (item.quantidade_minima ?? 0),
            )
          : filteredByArchive;

      type StockLotEntry = PackLotInput & {
        id: string;
        stock_item_id: string;
        custo_unitario?: number | null;
        data_validade?: string | null;
      };

      const loadLotsForStockIds = async (
        ids: string[],
      ): Promise<
        | { lotsMap: Map<string, StockLotEntry[]> }
        | { errorResult: ReturnType<typeof mcpDatabaseErrorResult> }
      > => {
        const map = new Map<string, StockLotEntry[]>();
        if (ids.length === 0 || typeof supabase.from !== "function") return { lotsMap: map };
        const lotsTable = supabase.from("stock_lots") as unknown as {
          select?: (cols: string) => {
            in?: (col: string, vals: string[]) => Promise<{ data?: unknown; error?: unknown }>;
          };
        };
        if (!lotsTable || typeof lotsTable.select !== "function") return { lotsMap: map };

        const fullCols =
          "id, stock_item_id, marca, nome_original, ean, pack_size, pack_unit, pack_label, quantidade_inicial, quantidade_restante, unidade, custo_unitario, data_compra, data_validade, created_at";
        const selectQuery = lotsTable.select(fullCols);
        if (!selectQuery || typeof selectQuery.in !== "function") return { lotsMap: map };

        const res = await selectQuery.in("stock_item_id", ids);
        if (res?.error) {
          return {
            errorResult: mcpDatabaseErrorResult(
              "get_stock_items.lots",
              "Falha ao carregar lotes dos itens de estoque.",
              res.error,
            ),
          };
        }

        if (Array.isArray(res?.data)) {
          for (const lot of res.data as StockLotEntry[]) {
            if (!lot?.stock_item_id) continue;
            const list = map.get(lot.stock_item_id) ?? [];
            list.push(lot);
            map.set(lot.stock_item_id, list);
          }
        }
        return { lotsMap: map };
      };

      let searchLotsMap = new Map<string, StockLotEntry[]>();
      if (typedArgs.search && filteredByStatus.length > 0) {
        const lotsResult = await loadLotsForStockIds(filteredByStatus.map((i) => i.id));
        if ("errorResult" in lotsResult) return lotsResult.errorResult;
        searchLotsMap = lotsResult.lotsMap;
      }

      const filteredRows = filteredByStatus.filter((item) => {
        const brandTerms = (searchLotsMap.get(item.id) ?? [])
          .flatMap((lot) => [lot.marca, (lot as { nome_original?: string | null }).nome_original])
          .filter((v): v is string => typeof v === "string" && v.length > 0);
        return matchesSearchQuery(typedArgs.search, item.nome, item.categoria, ...brandTerms);
      });

      const paged = paginateItems(filteredRows, typedArgs.limit, typedArgs.offset);
      const isCompact = typedArgs.compact !== false;
      let pagedLotsMap = searchLotsMap;
      if (searchLotsMap.size === 0) {
        const lotsResult = await loadLotsForStockIds(paged.items.map((item) => item.id));
        if ("errorResult" in lotsResult) return lotsResult.errorResult;
        pagedLotsMap = lotsResult.lotsMap;
      }
      const profileNames = !isCompact
        ? await loadMcpProfileNamesByIds(
            supabase,
            paged.items.map((item) => item.updated_by),
          )
        : new Map<string, string>();
      const items = isCompact
        ? paged.items.map((item) => {
            const compactItem: Record<string, unknown> = {
              id: item.id,
              nome: item.nome,
              categoria: item.categoria ?? null,
              quantidade: item.quantidade ?? 0,
              unidade: item.unidade ?? "Un",
              data_validade_alerta: item.data_validade_alerta ?? null,
            };
            if (item.archived_at) {
              compactItem.archived_at = item.archived_at;
            }
            const itemLots = pagedLotsMap.get(item.id) ?? [];
            if (itemLots.length > 0) {
              const eq = computeDominantPackEquivalence(
                item.quantidade ?? 0,
                item.unidade ?? "Un",
                itemLots,
              );
              const marcas = summarizeActiveBrandsFromLots(itemLots, item.unidade ?? "Un");
              compactItem.equivalencia_texto = eq.displayText;
              if (eq.dominantPackSize !== null) {
                compactItem.pacote_predominante = {
                  pack_size: eq.dominantPackSize,
                  pack_unit: eq.dominantPackUnit,
                  pack_label: eq.dominantPackLabel,
                  aproximado: eq.isApproximate,
                };
              }
              if (marcas.length > 0) {
                compactItem.marcas = marcas;
              }
            }
            return compactItem;
          })
        : paged.items.map((item) => {
            const itemLots = pagedLotsMap.get(item.id) ?? [];
            const baseItem: Record<string, unknown> = item.updated_by
              ? {
                  ...item,
                  updated_by_name: profileNames.get(item.updated_by) ?? null,
                }
              : { ...item };
            if (itemLots.length > 0) {
              const eq = computeDominantPackEquivalence(
                item.quantidade ?? 0,
                item.unidade ?? "Un",
                itemLots,
              );
              baseItem.equivalencia_texto = eq.displayText;
              baseItem.pacote_predominante =
                eq.dominantPackSize !== null
                  ? {
                      pack_size: eq.dominantPackSize,
                      pack_unit: eq.dominantPackUnit,
                      pack_label: eq.dominantPackLabel,
                      aproximado: eq.isApproximate,
                    }
                  : null;
              baseItem.marcas = summarizeActiveBrandsFromLots(itemLots, item.unidade ?? "Un");
              baseItem.lotes = itemLots;
            }
            return baseItem;
          });

      return mcpJsonResult({
        total: paged.total,
        limit: paged.limit,
        offset: paged.offset,
        has_more: paged.has_more,
        items,
      });
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "consume_stock_item",
    {
      title: "Consume Stock Item",
      description:
        "Registra saída ou baixa no estoque geral (consumo, descarte ou perda) via FIFO, com suporte a baixa total ('consumir_tudo') e lote. Use quando: consumir, usar, descartar ou perder itens do estoque geral. Não use quando: consumir bebidas da Adega ou em doses (use list_beverage_items + consume_beverage_item), corrigir inventário/contagem física (use set_stock_quantity) ou editar nome/categoria/mínimo (use update_stock_item).",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        item_id: z.string().uuid().optional().describe("ID de um único item de estoque a dar baixa"),
        lot_id: z
          .string()
          .uuid()
          .optional()
          .describe(
            "UUID opcional de um lote específico (stock_lots.id) para dar baixa diretamente nessa marca/lote em vez do FIFO automático",
          ),
        item_ids: z
          .array(z.string().uuid())
          .min(1)
          .optional()
          .describe("Lista de IDs de itens para baixa em lote"),
        quantidade: z
          .number()
          .positive()
          .max(100000)
          .optional()
          .describe("Quantidade a dar baixa (obrigatória se consumir_tudo for false e itens não for informado)"),
        consumir_tudo: z
          .boolean()
          .default(false)
          .describe("Se true, dá baixa em todo o saldo restante do item sem exigir informar a quantidade decimal"),
        itens: z
          .array(
            z.object({
              item_id: z.string().uuid().describe("ID do item"),
              lot_id: z
                .string()
                .uuid()
                .optional()
                .describe("UUID opcional do lote específico a consumir neste item"),
              quantidade: z.number().positive().max(100000).optional().describe("Quantidade a baixar"),
              consumir_tudo: z
                .boolean()
                .optional()
                .describe("Se true, consome todo o saldo restante deste item"),
            }),
          )
          .min(1)
          .optional()
          .describe("Lista detalhada de itens para baixa em lote"),
        tipo: z
          .enum(["consumo", "descarte", "perda", "vencido", "saida"])
          .default("consumo")
          .describe(
            "Tipo/motivo da baixa: 'consumo' (uso habitual/alimentação), 'descarte' ou 'vencido' (estragou/expirou), ou 'perda' (avaria/quebra)",
          ),
        motivo: z
          .string()
          .optional()
          .describe("Observação ou justificativa detalhada da baixa"),
        incident_id: z
          .string()
          .uuid()
          .optional()
          .describe(
            "UUID opcional de um incidente (stock_incidents) para vincular esta baixa de perda/descarte",
          ),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase, userId } = context;
      const rawGroupId = (args as { group_id?: string }).group_id;

      if (rawGroupId && Array.isArray(context.groups) && context.groups.length > 0) {
        const groupResolution = resolveGroupOrError(context.groups, rawGroupId);
        if ("errorResult" in groupResolution) {
          return groupResolution.errorResult;
        }
      }

      type TargetConsumeItem = {
        item_id: string;
        lot_id?: string;
        quantidade?: number;
        consumir_tudo: boolean;
      };
      let targets: TargetConsumeItem[] = [];

      const rawItens = (
        args as {
          itens?: Array<{
            item_id: string;
            lot_id?: string;
            quantidade?: number;
            consumir_tudo?: boolean;
          }>;
        }
      ).itens;
      const rawItemIds = (args as { item_ids?: string[] }).item_ids;
      const rawItemId = (args as { item_id?: string }).item_id;
      const globalLotId = (args as { lot_id?: string }).lot_id;
      const globalConsumirTudo = Boolean((args as { consumir_tudo?: boolean }).consumir_tudo);
      const globalQuantidade = (args as { quantidade?: number }).quantidade;

      if (globalLotId && Array.isArray(rawItemIds) && rawItemIds.length > 0) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Não informe 'lot_id' global junto com 'item_ids'. Para múltiplos lotes/itens, utilize o array 'itens'.",
        );
      }

      if (Array.isArray(rawItens) && rawItens.length > 0) {
        targets = rawItens.map((it) => ({
          item_id: it.item_id,
          lot_id: it.lot_id,
          quantidade: it.quantidade,
          consumir_tudo: Boolean(it.consumir_tudo ?? globalConsumirTudo),
        }));
      } else if (Array.isArray(rawItemIds) && rawItemIds.length > 0) {
        targets = rawItemIds.map((id) => ({
          item_id: id,
          quantidade: globalQuantidade,
          consumir_tudo: globalConsumirTudo,
        }));
      } else if (rawItemId) {
        targets = [
          {
            item_id: rawItemId,
            lot_id: globalLotId,
            quantidade: globalQuantidade,
            consumir_tudo: globalConsumirTudo,
          },
        ];
      }

      if (targets.length === 0) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Informe ao menos um item ('item_id', 'item_ids' ou 'itens') para dar baixa no estoque.",
        );
      }

      // Consolidar e deduplicar targets por item_id + lot_id
      const consolidatedMap = new Map<string, TargetConsumeItem>();
      for (const t of targets) {
        const key = `${t.item_id}::${t.lot_id ?? ""}`;
        const existing = consolidatedMap.get(key);
        if (!existing) {
          consolidatedMap.set(key, { ...t });
        } else {
          existing.consumir_tudo = existing.consumir_tudo || t.consumir_tudo;
          if (!existing.consumir_tudo) {
            const currentQty = existing.quantidade ?? 0;
            const addedQty = t.quantidade ?? 0;
            existing.quantidade = currentQty + addedQty > 0 ? currentQty + addedQty : undefined;
          } else {
            existing.quantidade = undefined;
          }
        }
      }
      targets = Array.from(consolidatedMap.values());

      for (const t of targets) {
        if (!UUID_REGEX.test(t.item_id)) {
          return mcpErrorResult("INVALID_INPUT", "Todos os IDs de itens informados devem ser UUIDs válidos.");
        }
        if (t.lot_id !== undefined && !UUID_REGEX.test(t.lot_id)) {
          return mcpErrorResult("INVALID_INPUT", "Todos os 'lot_id' informados devem ser UUIDs válidos.");
        }
        if (!t.consumir_tudo && (!t.quantidade || t.quantidade <= 0)) {
          return mcpErrorResult(
            "INVALID_INPUT",
            "Informe uma quantidade positiva ou utilize 'consumir_tudo: true' para dar baixa.",
          );
        }
      }

      type StockRow = {
        id: string;
        group_id: string;
        nome: string;
        categoria?: string | null;
        quantidade: number;
        quantidade_minima?: number | null;
        unidade?: string;
        data_validade?: string | null;
        data_validade_alerta?: string | null;
        auto_adicionar_lista?: boolean | null;
        na_lista?: boolean | null;
      };

      const targetIds = Array.from(new Set(targets.map((t) => t.item_id)));
      let foundItems: StockRow[] = [];
      if (typeof supabase.from === "function") {
        const { data: dbItems, error: fetchError } = await supabase
          .from("stock_items")
          .select(
            "id, group_id, nome, categoria, quantidade, quantidade_minima, unidade, data_validade, data_validade_alerta, auto_adicionar_lista, na_lista",
          )
          .in("id", targetIds);

        if (fetchError) {
          return mcpDatabaseErrorResult(
            "consume_stock_item.fetch",
            "Falha ao consultar itens de estoque.",
            fetchError,
          );
        }

        foundItems = (Array.isArray(dbItems) ? dbItems : []) as StockRow[];
        if (foundItems.length !== targetIds.length) {
          return mcpErrorResult("NOT_FOUND", "Um ou mais itens de estoque não foram encontrados.");
        }

        for (const it of foundItems) {
          const accessErr = verifyItemGroupAccessOrError(it.group_id, context.groups, rawGroupId);
          if (accessErr) return accessErr;
        }
      }

      const rawTipo = (args as { tipo?: string }).tipo ?? "consumo";
      const effectiveTipo =
        rawTipo === "consumo"
          ? "saida"
          : rawTipo === "vencido"
            ? "descarte"
            : rawTipo;
      const rawMotivo = (args as { motivo?: string }).motivo;
      const rawIncidentId = (args as { incident_id?: string }).incident_id;
      const observacao =
        rawMotivo ??
        (rawTipo !== "consumo" && rawTipo !== "saida"
          ? `Baixa por ${rawTipo}`
          : "Consumo rápido");

      if (rawIncidentId !== undefined && !UUID_REGEX.test(rawIncidentId)) {
        return mcpErrorResult("INVALID_INPUT", "O 'incident_id' informado deve ser um UUID válido.");
      }

      if (rawIncidentId) {
        let incidentGroupId = rawGroupId;
        if (incidentGroupId && Array.isArray(context.groups) && context.groups.length > 0) {
          const groupResolution = resolveGroupOrError(context.groups, incidentGroupId);
          if ("errorResult" in groupResolution) {
            return groupResolution.errorResult;
          }
          incidentGroupId = groupResolution.groupId;
        } else if (foundItems.length > 0) {
          const distinctGroups = Array.from(new Set(foundItems.map((it) => it.group_id)));
          if (distinctGroups.length > 1) {
            return mcpErrorResult(
              "INVALID_INPUT",
              "Todos os itens vinculados a um mesmo 'incident_id' devem pertencer ao mesmo grupo.",
            );
          }
          incidentGroupId = distinctGroups[0];
        } else if (Array.isArray(context.groups) && context.groups.length > 0) {
          const groupResolution = resolveGroupOrError(context.groups, undefined);
          if ("errorResult" in groupResolution) {
            return groupResolution.errorResult;
          }
          incidentGroupId = groupResolution.groupId;
        }

        if (!incidentGroupId) {
          return mcpErrorResult(
            "INVALID_INPUT",
            "Não foi possível determinar o grupo para vincular o incidente.",
          );
        }

        const lossTipo: "perda" | "descarte" =
          rawTipo === "descarte" || rawTipo === "vencido" ? "descarte" : "perda";

        const rpcItems: Array<{
          stock_item_id: string;
          quantidade: number;
          tipo: "perda" | "descarte";
          observacao: string;
          add_to_shopping_list: boolean;
        }> = [];
        const incidentSummaries: string[] = [];

        for (const target of targets) {
          const item = foundItems.find((f) => f.id === target.item_id);
          const itemNome = item?.nome ?? "Item de estoque";
          const itemUnidade = item?.unidade ?? "Un";
          const currentQty = item ? Number(item.quantidade) || 0 : (target.quantidade ?? 0);
          const qtyToConsume = target.consumir_tudo ? currentQty : Number(target.quantidade);

          if (qtyToConsume <= 0) {
            return mcpErrorResult(
              "CONFLICT",
              `Item '${itemNome}' não possui saldo disponível para registrar ${lossTipo}.`,
            );
          }

          rpcItems.push({
            stock_item_id: target.item_id,
            quantidade: qtyToConsume,
            tipo: lossTipo,
            observacao,
            add_to_shopping_list: false,
          });

          const remaining = target.consumir_tudo ? 0 : Math.max(0, currentQty - qtyToConsume);
          incidentSummaries.push(
            `${itemNome}: ${qtyToConsume} ${itemUnidade} baixado(s) (${
              remaining <= 0
                ? "saldo zerado, alerta de validade limpo"
                : `saldo restante: ${remaining}`
            })`,
          );
        }

        const { error: rpcLossError } = await supabase.rpc("rpc_register_stock_loss", {
          p_group_id: incidentGroupId,
          p_items: rpcItems,
          p_incident_id: rawIncidentId,
          p_create_incident: false,
          p_titulo: null,
          p_categoria: "outro",
          p_ocorrido_em: null,
          p_observacoes: observacao,
          p_add_to_shopping_list: false,
          p_origem: "loss_incident",
          p_criado_por: userId,
        });

        if (rpcLossError) {
          return mcpDatabaseErrorResult(
            "rpc_register_stock_loss",
            "Falha ao registrar baixa vinculada ao incidente.",
            rpcLossError,
          );
        }

        const incidentActionLabel =
          lossTipo === "descarte"
            ? "Descarte registrado com sucesso."
            : "Perda registrada com sucesso.";
        const incidentText =
          targets.length === 1
            ? `${incidentActionLabel} (${incidentSummaries[0]})`
            : `${incidentActionLabel} (${targets.length} itens em lote):\n- ${incidentSummaries.join("\n- ")}`;

        return mcpTextResult(incidentText, {
          ok: true,
          tipo: rawTipo,
          incident_id: rawIncidentId,
          count: targets.length,
          summaries: incidentSummaries,
        });
      }

      const itemSummaries: string[] = [];

      for (const target of targets) {
        const item = foundItems.find((f) => f.id === target.item_id);
        const itemNome = item?.nome ?? "Item de estoque";
        const itemUnidade = item?.unidade ?? "Un";
        const currentQty = item ? Number(item.quantidade) || 0 : (target.quantidade ?? 0);
        let qtyToConsume = target.consumir_tudo ? currentQty : Number(target.quantidade);

        if (target.lot_id && target.consumir_tudo && typeof supabase.from === "function") {
          const lotsTable = supabase.from("stock_lots") as unknown as {
            select?: (cols: string) => {
              eq?: (col: string, val: string) => {
                maybeSingle?: () => Promise<{
                  data?: { id?: string; stock_item_id?: string; quantidade_restante?: number } | null;
                  error?: unknown;
                }>;
              };
            };
          };
          if (lotsTable && typeof lotsTable.select === "function") {
            const lotRes = await lotsTable
              .select("id, stock_item_id, quantidade_restante")
              .eq?.("id", target.lot_id)
              ?.maybeSingle?.();
            if (lotRes?.data && lotRes.data.stock_item_id === target.item_id) {
              qtyToConsume = Number(lotRes.data.quantidade_restante) || 0;
            }
          }
        }

        if (qtyToConsume > 0) {
          const rpcPayload: Record<string, unknown> = {
            p_stock_item_id: target.item_id,
            p_quantidade: qtyToConsume,
            p_tipo: effectiveTipo,
            p_observacao: observacao,
            p_origem: "quick_consume",
            p_criado_por: userId,
          };
          if (target.lot_id) {
            rpcPayload.p_lot_id = target.lot_id;
          }

          const { error: rpcErr } = await supabase.rpc("consume_stock_fifo", rpcPayload);

          if (rpcErr) {
            return mcpDatabaseErrorResult(
              "consume_stock_fifo",
              "Falha ao consumir estoque.",
              rpcErr,
            );
          }
        }

        const remaining =
          target.consumir_tudo && !target.lot_id
            ? 0
            : Math.max(0, currentQty - qtyToConsume);
        if ((remaining <= 0 || (target.consumir_tudo && !target.lot_id)) && typeof supabase.from === "function") {
          // Limpa alerta de validade apenas quando o saldo consolidado do item zerou
          const { error: updateError } = await supabase
            .from("stock_items")
            .update({
              data_validade: null,
              data_validade_alerta: null,
            })
            .eq("id", target.item_id);

          if (updateError) {
            return mcpDatabaseErrorResult(
              "consume_stock_item.clearValidityAlert",
              "Falha ao limpar alertas de validade do item zerado.",
              updateError,
            );
          }
        }

        // Auto-lista: adiciona 1 único item sem marca apenas quando a soma consolidada atingir o mínimo
        if (
          item?.auto_adicionar_lista === true &&
          remaining <= (Number(item.quantidade_minima) || 0) &&
          !item.na_lista &&
          typeof supabase.from === "function"
        ) {
          const listsTable = supabase.from("shopping_lists") as unknown as {
            select?: (cols: string) => {
              eq?: (col: string, val: string) => {
                eq?: (col2: string, val2: boolean) => {
                  limit?: (n: number) => {
                    maybeSingle?: () => Promise<{ data?: { id?: string } | null }>;
                  };
                };
              };
            };
          };
          const activeListRes = await listsTable
            ?.select?.("id")
            ?.eq?.("group_id", item.group_id)
            ?.eq?.("ativa", true)
            ?.limit?.(1)
            ?.maybeSingle?.();

          const activeListId = activeListRes?.data?.id;
          if (activeListId) {
            const baseName = extractStockProductIdentity(item.nome).baseProduct || item.nome;
            const { data: listItems } = await supabase
              .from("items")
              .select("id, nome, produto_base")
              .eq("list_id", activeListId);

            const alreadyExists = (Array.isArray(listItems) ? listItems : []).some((li) => {
              const typedLi = li as { nome?: string; produto_base?: string | null };
              return isSameStockBaseProduct(typedLi.produto_base || typedLi.nome || "", baseName);
            });

            if (!alreadyExists) {
              await supabase.from("items").insert({
                list_id: activeListId,
                nome: baseName,
                marca: null,
                produto_base: baseName,
                quantidade: "1 un",
                categoria: item.categoria ?? "Outros",
                comprado: false,
                criado_por: userId,
              });
            }

            await supabase
              .from("stock_items")
              .update({ na_lista: true })
              .eq("id", target.item_id);
          }
        }

        itemSummaries.push(
          `${itemNome}: ${qtyToConsume} ${itemUnidade} baixado(s) (${
            remaining <= 0 ? "saldo zerado, alerta de validade limpo" : `saldo restante: ${remaining}`
          })`,
        );
      }

      const actionLabel =
        rawTipo === "descarte" || rawTipo === "vencido"
          ? "Descarte registrado com sucesso."
          : rawTipo === "perda"
            ? "Perda registrada com sucesso."
            : "Consumo registrado com sucesso.";

      const text =
        targets.length === 1
          ? `${actionLabel} (${itemSummaries[0]})`
          : `${actionLabel} (${targets.length} itens em lote):\n- ${itemSummaries.join("\n- ")}`;

      return mcpTextResult(text, {
        ok: true,
        tipo: rawTipo,
        count: targets.length,
        summaries: itemSummaries,
      });
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "get_expiring_items",
    {
      title: "Get Expiring Items",
      description: "Lista itens que vencem nos próximos N dias ou apenas itens já vencidos",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        dias: z
          .number()
          .int()
          .min(0)
          .max(365)
          .optional()
          .describe(
            "Janela em dias para itens a vencer (padrão: preferência configurada no perfil do usuário ou 7 dias).",
          ),
        horas: z
          .number()
          .int()
          .min(1)
          .max(168)
          .optional()
          .describe(
            "Janela curta opcional em horas para itens altamente perecíveis (padrão: preferência configurada no perfil do usuário, se definida).",
          ),
        apenas_vencidos: z
          .boolean()
          .default(false)
          .describe("Se true, retorna apenas os itens cuja validade já expirou"),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractContext(extra);
      const { supabase } = context;
      const groupResolution = resolveGroupOrError(
        context.groups,
        (args as { group_id?: string }).group_id,
      );
      if ("errorResult" in groupResolution) {
        return groupResolution.errorResult;
      }
      const { groupId } = groupResolution;

      const typedArgs = args as {
        apenas_vencidos?: boolean;
        dias?: number;
        horas?: number;
      };
      const apenasVencidos = Boolean(typedArgs.apenas_vencidos);
      const today = new Date().toISOString().slice(0, 10);

      let cutoffIsoDate: string | null = null;
      if (!apenasVencidos) {
        const alertPrefs =
          typedArgs.dias !== undefined && typedArgs.horas !== undefined
            ? { days: typedArgs.dias, hours: typedArgs.horas }
            : await fetchUserExpiryAlertPreferences(context);
        const effectiveWindow = {
          days: typedArgs.dias ?? alertPrefs.days,
          hours:
            typedArgs.horas ?? (typedArgs.dias !== undefined ? null : alertPrefs.hours),
        };
        cutoffIsoDate = computeExpiryWindowCutoff(effectiveWindow).cutoffIsoDate;
      }

      const executeExpiringQuery = async (withArchivedFilter: boolean) => {
        let baseQuery = supabase
          .from("stock_items")
          .select("id, nome, quantidade, unidade, data_validade_alerta")
          .eq("group_id", groupId)
          .eq("validade_nao_aplica", false)
          .gt("quantidade", 0);

        if (withArchivedFilter) {
          baseQuery = baseQuery.is("archived_at", null);
        }

        if (apenasVencidos) {
          baseQuery = baseQuery.lt("data_validade_alerta", today);
        } else if (cutoffIsoDate) {
          baseQuery = baseQuery.lte("data_validade_alerta", cutoffIsoDate);
        }

        return await baseQuery.order("data_validade_alerta", { ascending: true });
      };

      let { data, error } = await executeExpiringQuery(true);
      if (error && isMissingArchivedAtColumnError(error)) {
        const fallbackRes = await executeExpiringQuery(false);
        data = fallbackRes.data;
        error = fallbackRes.error;
      }

      if (error) {
        return mcpDatabaseErrorResult(
          "get_expiring_items",
          "Falha ao carregar itens a vencer.",
          error,
        );
      }
      return mcpJsonResult(data || []);
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "get_low_stock_items",
    {
      title: "Get Low Stock Items",
      description: "Lista itens abaixo da quantidade mínima configurada",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractContext(extra);
      const { supabase } = context;
      const groupResolution = resolveGroupOrError(
        context.groups,
        (args as { group_id?: string }).group_id,
      );
      if ("errorResult" in groupResolution) {
        return groupResolution.errorResult;
      }
      const { groupId } = groupResolution;

      const executeLowStockQuery = async (withArchivedFilter: boolean) => {
        let query = supabase
          .from("stock_items")
          .select("id, nome, quantidade, quantidade_minima, unidade, categoria")
          .eq("group_id", groupId)
          .gt("quantidade_minima", 0);

        if (withArchivedFilter) {
          query = query.is("archived_at", null);
        }

        return await query;
      };

      let { data, error } = await executeLowStockQuery(true);
      if (error && isMissingArchivedAtColumnError(error)) {
        const fallbackRes = await executeLowStockQuery(false);
        data = fallbackRes.data;
        error = fallbackRes.error;
      }

      if (error) {
        return mcpDatabaseErrorResult(
          "get_low_stock_items",
          "Falha ao carregar itens com estoque baixo.",
          error,
        );
      }

      const filtered = (data || []).filter((item) => item.quantidade <= item.quantidade_minima);
      filtered.sort(
        (a, b) => b.quantidade_minima - b.quantidade - (a.quantidade_minima - a.quantidade),
      );

      return mcpJsonResult(filtered);
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "update_stock_item_validity",
    {
      title: "Update Stock Item Validity",
      description:
        "Atualiza a data de validade de um ou mais itens do estoque, calcula validade relativa por prazo em dias ('prazo_dias') ou marca como 'Não se aplica' (não perecível)",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        item_id: z
          .string()
          .uuid()
          .optional()
          .describe("ID de um único item do estoque a atualizar"),
        item_ids: z
          .array(z.string().uuid())
          .min(1)
          .optional()
          .describe("Lista de IDs de itens do estoque para atualização em lote"),
        data_validade: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato esperado: YYYY-MM-DD")
          .optional()
          .describe(
            "Nova data de validade no formato YYYY-MM-DD (obrigatória quando nao_aplica for false e prazo_dias não informado)",
          ),
        prazo_dias: z
          .number()
          .int()
          .min(1)
          .max(3650)
          .optional()
          .describe(
            "Prazo de validade em dias a partir da data de compra ou de hoje (ex: 14 para 2 semanas, 365 para 1 ano)",
          ),
        base_calculo: z
          .enum(["data_compra", "hoje"])
          .default("data_compra")
          .describe("Base para o cálculo com prazo_dias: 'data_compra' (padrão) ou 'hoje'"),
        nao_aplica: z
          .boolean()
          .default(false)
          .describe("Se true, marca o(s) item(ns) como 'Não se aplica' (não perecível) e limpa a data de validade"),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase } = context;
      const groups = context.groups;
      const groupId = (args as { group_id?: string }).group_id;

      if (groupId && Array.isArray(groups) && groups.length > 0) {
        const groupResolution = resolveGroupOrError(groups, groupId);
        if ("errorResult" in groupResolution) {
          return groupResolution.errorResult;
        }
      }

      const rawItemIds = (args as { item_ids?: string[] }).item_ids;
      const rawItemId = (args as { item_id?: string }).item_id;
      const itemIds = Array.from(
        new Set([
          ...(Array.isArray(rawItemIds) ? rawItemIds : []),
          ...(rawItemId ? [rawItemId] : []),
        ]),
      );

      if (itemIds.length === 0) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Informe ao menos um item ('item_id' ou 'item_ids') para atualizar a validade.",
        );
      }

      if (!itemIds.every((id) => UUID_REGEX.test(id))) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Todos os IDs de itens informados devem ser UUIDs válidos.",
        );
      }

      const naoAplica = Boolean((args as { nao_aplica?: boolean }).nao_aplica);
      const dataValidade = (args as { data_validade?: string }).data_validade;
      const rawPrazoDias = (args as { prazo_dias?: number }).prazo_dias;
      const prazoDias =
        rawPrazoDias !== undefined && !Number.isNaN(Number(rawPrazoDias)) && Number(rawPrazoDias) > 0
          ? Number(rawPrazoDias)
          : undefined;
      const baseCalculo =
        (args as { base_calculo?: "data_compra" | "hoje" }).base_calculo ?? "data_compra";

      if (!naoAplica) {
        if (!dataValidade && prazoDias === undefined) {
          return mcpErrorResult(
            "INVALID_INPUT",
            "Informe 'data_validade' (YYYY-MM-DD), 'prazo_dias' (número de dias) ou defina 'nao_aplica' como true para itens não perecíveis.",
          );
        }
        if (dataValidade) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(dataValidade)) {
            return mcpErrorResult(
              "INVALID_INPUT",
              "Formato inválido para 'data_validade'. Use YYYY-MM-DD.",
            );
          }
          if (!isValidIsoDate(dataValidade)) {
            return mcpErrorResult(
              "INVALID_INPUT",
              "Data de validade inválida. Informe uma data real no formato YYYY-MM-DD.",
            );
          }
        }
      }

      const today = new Date().toISOString().slice(0, 10);
      let fallbackHojeCount = 0;
      let catalogLearningCount = 0;

      // Mapa de data calculada/especificada -> IDs a atualizar
      const updatesMap = new Map<string | null, string[]>();

      if (naoAplica) {
        updatesMap.set(null, itemIds);
      } else if (dataValidade && prazoDias === undefined) {
        updatesMap.set(dataValidade, itemIds);
      } else if (prazoDias !== undefined) {
        const { data: dbItems, error: itemsFetchError } = await supabase
          .from("stock_items")
          .select("id, group_id, nome, product_id, data_compra")
          .in("id", itemIds);

        if (itemsFetchError) {
          return mcpDatabaseErrorResult(
            "update_stock_item_validity.fetch",
            "Falha ao consultar itens para cálculo de validade.",
            itemsFetchError,
          );
        }

        type StockValidityRow = {
          id: string;
          group_id: string;
          nome: string;
          product_id?: string | null;
          data_compra?: string | null;
        };

        const fetchedItems = (Array.isArray(dbItems) ? dbItems : []) as StockValidityRow[];

        for (const it of fetchedItems) {
          let baseDate = it.data_compra;
          if (baseCalculo === "data_compra" && !baseDate) {
            const { data: lotData } = await supabase
              .from("stock_lots")
              .select("data_compra")
              .eq("stock_item_id", it.id)
              .not("data_compra", "is", null)
              .order("data_compra", { ascending: false })
              .limit(1)
              .maybeSingle();

            if (lotData && (lotData as { data_compra?: string }).data_compra) {
              baseDate = (lotData as { data_compra: string }).data_compra;
            } else {
              baseDate = today;
              fallbackHojeCount += 1;
            }
          } else if (baseCalculo === "hoje" || !baseDate) {
            baseDate = today;
          }

          const baseObj = new Date(`${baseDate}T00:00:00.000Z`);
          baseObj.setUTCDate(baseObj.getUTCDate() + prazoDias);
          const computedDate = baseObj.toISOString().slice(0, 10);

          const bucket = updatesMap.get(computedDate) ?? [];
          bucket.push(it.id);
          updatesMap.set(computedDate, bucket);

          // Catalog Learning: atualizar product_catalog.validade_padrao_dias
          if (it.product_id) {
            const { error: catErr } = await supabase
              .from("product_catalog")
              .update({ validade_padrao_dias: prazoDias, perecivel: true })
              .eq("id", it.product_id);
            if (!catErr) {
              catalogLearningCount += 1;
            } else {
              console.error("[MCP] Falha ao atualizar catálogo do produto:", catErr);
            }
          } else if (it.group_id && it.nome) {
            const { data: catMatch, error: matchErr } = await supabase
              .from("product_catalog")
              .select("id")
              .eq("group_id", it.group_id)
              .ilike("nome", it.nome)
              .maybeSingle();

            if (!matchErr && catMatch && (catMatch as { id?: string }).id) {
              const { error: catErr } = await supabase
                .from("product_catalog")
                .update({ validade_padrao_dias: prazoDias, perecivel: true })
                .eq("id", (catMatch as { id: string }).id);
              if (!catErr) {
                catalogLearningCount += 1;
              } else {
                console.error("[MCP] Falha ao atualizar catálogo do produto por nome:", catErr);
              }
            }
          }
        }
      }

      for (const [targetDate, ids] of updatesMap.entries()) {
        const { error } = await supabase.rpc("rpc_bulk_update_stock_validity", {
          p_item_ids: ids,
          p_data_validade: naoAplica ? null : targetDate,
          p_nao_aplica: naoAplica,
        });

        if (error) {
          return mcpDatabaseErrorResult(
            "rpc_bulk_update_stock_validity",
            "Falha ao atualizar validade do estoque.",
            error,
          );
        }
      }

      const count = itemIds.length;
      const itemLabel = count === 1 ? "1 item atualizado" : `${count} itens atualizados`;
      const dateList = Array.from(updatesMap.keys()).filter(Boolean);
      let statusDetail = naoAplica
        ? "marcado(s) como 'Não se aplica' (não perecível)"
        : `validade definida para ${dateList.join(", ")}`;

      if (prazoDias !== undefined) {
        statusDetail += ` (+${prazoDias} dias a partir de ${baseCalculo === "data_compra" ? "data de compra" : "hoje"})`;
      }
      if (fallbackHojeCount > 0) {
        statusDetail += ` (fallback para 'hoje' utilizado em ${fallbackHojeCount} item(ns) sem data de compra)`;
      }
      if (catalogLearningCount > 0) {
        statusDetail += ` (catálogo aprendido: validade padrão de ${prazoDias} dias)`;
      }

      return mcpTextResult(`Validade atualizada com sucesso: ${itemLabel} (${statusDetail}).`);
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "add_stock_item",
    {
      title: "Add Stock Item",
      description:
        "Cria um item diretamente no estoque e registra movimentação auditada, SEM gerar registro financeiro de compra. Use quando: cadastrar itens antigos já existentes na despensa (carga inicial, origem 'estoque_inicial'), itens sem preço conhecido que não devem entrar nos gastos do mês, presentes ou doações (origem 'cadastro_manual'). Não use quando: o item veio de uma compra nova ou de uma compra recente que faltou lançar — nesses casos, use o fluxo de compra (add_item_to_list -> mark_item_as_bought -> finalize_shopping_list) para registrar histórico financeiro, preço e lote FIFO.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        nome: z.string().min(1).describe("Nome do item de estoque"),
        categoria: z.string().default("Outros").describe("Categoria do item"),
        quantidade: z.number().min(0).max(100000).default(1).describe("Quantidade inicial em estoque"),
        quantidade_minima: z
          .number()
          .min(0)
          .max(100000)
          .default(0)
          .describe("Quantidade mínima para alerta de reposição"),
        unidade: z
          .string()
          .default("Un")
          .describe("Unidade de medida (Un, Kg, g, L, mL, cx, pct)"),
        origem: z
          .enum(["estoque_inicial", "cadastro_manual"])
          .default("estoque_inicial")
          .describe(
            "Origem do item: 'estoque_inicial' (itens antigos já existentes na despensa sem registro de compra) ou 'cadastro_manual' (presente, doação ou ajuste manual sem compra)",
          ),
        data_validade: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato esperado: YYYY-MM-DD")
          .optional()
          .describe("Data de validade no formato YYYY-MM-DD (opcional)"),
        nao_aplica: z
          .boolean()
          .default(false)
          .describe("Se true, marca o item como não perecível ('Não se aplica')"),
        auto_adicionar_lista: z
          .boolean()
          .default(false)
          .describe("Se true, adiciona automaticamente na lista de compras ao atingir o mínimo"),
        marca: z
          .string()
          .max(120)
          .optional()
          .describe("Marca opcional do lote adquirido (ex: Camil, Namorado, Tio João)"),
        ean: z
          .string()
          .regex(/^\d{8,14}$/, "EAN deve conter entre 8 e 14 dígitos numéricos")
          .optional()
          .describe("Código de barras EAN/UPC opcional associado ao lote"),
        pack_size: z
          .number()
          .positive()
          .max(100000)
          .optional()
          .describe("Tamanho do pacote na unidade de estoque (ex: 5 para pacote de 5 kg)"),
        pack_unit: z
          .string()
          .max(20)
          .optional()
          .describe("Unidade do pack_size (ex: Kg, g, L, mL, Un)"),
        pack_label: z
          .string()
          .max(40)
          .optional()
          .describe("Rótulo da embalagem (ex: pacote, pct, caixa, fardo)"),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase, userId } = context;

      const groupResolution = resolveGroupOrError(
        context.groups,
        (args as { group_id?: string }).group_id,
      );
      if ("errorResult" in groupResolution) {
        return groupResolution.errorResult;
      }
      const { groupId } = groupResolution;

      const nome = String((args as { nome?: string }).nome ?? "").trim();
      if (!nome) {
        return mcpErrorResult("INVALID_INPUT", "Informe o nome do item de estoque.");
      }

      const quantidade = Number((args as { quantidade?: number }).quantidade ?? 1);
      if (Number.isNaN(quantidade) || quantidade < 0) {
        return mcpErrorResult("INVALID_INPUT", "A quantidade deve ser maior ou igual a zero.");
      }

      const quantidadeMinima = Number(
        (args as { quantidade_minima?: number }).quantidade_minima ?? 0,
      );
      if (Number.isNaN(quantidadeMinima) || quantidadeMinima < 0) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "A quantidade mínima deve ser maior ou igual a zero.",
        );
      }

      const naoAplica = Boolean((args as { nao_aplica?: boolean }).nao_aplica);
      const rawValidade = (args as { data_validade?: string }).data_validade;

      if (!naoAplica && rawValidade) {
        if (!isValidIsoDate(rawValidade)) {
          return mcpErrorResult(
            "INVALID_INPUT",
            "Data de validade inválida. Informe uma data real no formato YYYY-MM-DD.",
          );
        }
      }

      const effectiveValidade = naoAplica ? null : (rawValidade ?? null);
      const categoria =
        String((args as { categoria?: string }).categoria ?? "Outros").trim() || "Outros";
      const unidade = toUnit((args as { unidade?: string }).unidade ?? "Un");
      const origemCadastro = (args as { origem?: string }).origem ?? "estoque_inicial";
      const autoAdicionarLista = Boolean(
        (args as { auto_adicionar_lista?: boolean }).auto_adicionar_lista,
      );
      const explicitMarca = (args as { marca?: string }).marca?.trim() || null;
      const explicitEan = (args as { ean?: string }).ean?.trim() || null;
      const explicitPackSize = (args as { pack_size?: number }).pack_size ?? null;
      const explicitPackUnit = (args as { pack_unit?: string }).pack_unit?.trim() || null;
      const explicitPackLabel = (args as { pack_label?: string }).pack_label?.trim() || null;

      const identity = extractStockProductIdentity(nome, explicitMarca);
      const baseName = identity.baseProduct || nome;
      const resolvedMarca = explicitMarca ?? identity.brand ?? null;
      const resolvedPackSize =
        explicitPackSize ??
        (identity.size && toUnit(identity.size.unit) === unidade ? identity.size.value : null);
      const resolvedPackUnit = explicitPackUnit
        ? toUnit(explicitPackUnit)
        : resolvedPackSize
          ? unidade
          : null;
      const resolvedPackLabel = explicitPackLabel ?? (resolvedPackSize ? "pct" : null);
      const today = new Date().toISOString().slice(0, 10);

      const stockTable = supabase.from("stock_items") as unknown as {
        select?: (cols: string) => {
          eq?: (col: string, val: string) => Promise<{ data?: unknown; error?: unknown }>;
        };
        update?: (payload: Record<string, unknown>) => {
          eq?: (col: string, val: string) => {
            select?: (cols: string) => {
              maybeSingle?: () => Promise<{ data?: unknown; error?: unknown }>;
            };
          };
        };
        insert: (payload: Record<string, unknown>) => {
          select: (cols: string) => {
            maybeSingle: () => Promise<{ data?: unknown; error?: unknown }>;
          };
        };
      };

      let matchedExisting: {
        id: string;
        nome: string;
        unidade: string;
        quantidade: number;
        data_validade_alerta?: string | null;
      } | null = null;

      if (typeof stockTable.select === "function") {
        const existingRes = await stockTable
          .select("id, nome, unidade, quantidade, data_validade_alerta")
          .eq?.("group_id", groupId);
        if (!existingRes?.error && Array.isArray(existingRes?.data)) {
          const found = (
            existingRes.data as Array<{
              id: string;
              nome: string;
              unidade: string;
              quantidade: number;
              data_validade_alerta?: string | null;
            }>
          ).find(
            (row) =>
              toUnit(row.unidade) === unidade && isSameStockBaseProduct(row.nome, baseName),
          );
          matchedExisting = found ?? null;
        }
      }

      let targetItemRecord: Record<string, unknown> | null = null;
      let targetItemId: string | undefined;

      if (matchedExisting && typeof stockTable.update === "function") {
        const nextQty = (Number(matchedExisting.quantidade) || 0) + quantidade;
        const baseUpdate = {
          quantidade: nextQty,
          quantidade_atual: nextQty,
          ...(quantidade > 0 ? { data_compra: today } : {}),
        };
        let updateRes = await stockTable
          .update({
            ...baseUpdate,
            archived_at: null,
          })
          .eq?.("id", matchedExisting.id)
          ?.select?.(
            "id, group_id, nome, categoria, unidade, quantidade, quantidade_minima, data_validade_alerta, validade_nao_aplica, auto_adicionar_lista",
          )
          ?.maybeSingle?.();

        if (updateRes?.error && isMissingArchivedAtColumnError(updateRes.error)) {
          updateRes = await stockTable
            .update(baseUpdate)
            .eq?.("id", matchedExisting.id)
            ?.select?.(
              "id, group_id, nome, categoria, unidade, quantidade, quantidade_minima, data_validade_alerta, validade_nao_aplica, auto_adicionar_lista",
            )
            ?.maybeSingle?.();
        }

        if (updateRes?.error) {
          return mcpDatabaseErrorResult(
            "add_stock_item.update",
            "Falha ao consolidar item existente no estoque.",
            updateRes.error,
          );
        }
        targetItemRecord = (updateRes?.data as Record<string, unknown> | null) ?? {
          ...matchedExisting,
          quantidade: nextQty,
        };
        targetItemId = matchedExisting.id;
      } else {
        const insertPayload = {
          group_id: groupId,
          nome: baseName,
          categoria,
          unidade,
          quantidade,
          quantidade_atual: quantidade,
          quantidade_minima: quantidadeMinima,
          tamanho_porcao: 1,
          na_lista: false,
          auto_adicionar_lista: autoAdicionarLista,
          consumo_frequencia: "weekly",
          consumo_valor: 0,
          data_compra: quantidade > 0 ? today : null,
          data_validade: effectiveValidade,
          data_validade_alerta: effectiveValidade,
          validade_nao_aplica: naoAplica,
        };

        const { data: createdItem, error: insertError } = await supabase
          .from("stock_items")
          .insert(insertPayload)
          .select(
            "id, group_id, nome, categoria, unidade, quantidade, quantidade_minima, data_validade_alerta, validade_nao_aplica, auto_adicionar_lista",
          )
          .maybeSingle();

        if (insertError) {
          return mcpDatabaseErrorResult(
            "add_stock_item.insert",
            "Falha ao adicionar item no estoque.",
            insertError,
          );
        }

        targetItemRecord = (createdItem as Record<string, unknown> | null) ?? { ...insertPayload };
        targetItemId = (createdItem as { id?: string } | null)?.id;
      }

      let createdLotId: string | null = null;
      if (quantidade > 0 && targetItemId && typeof supabase.from === "function") {
        const lotsTable = supabase.from("stock_lots") as unknown as {
          insert?: (payload: Record<string, unknown>) => {
            select?: (cols: string) => {
              maybeSingle?: () => Promise<{ data?: { id?: string } | null; error?: unknown }>;
            };
          };
        };

        if (lotsTable && typeof lotsTable.insert === "function") {
          const lotInsertPayload = {
            stock_item_id: targetItemId,
            quantidade_inicial: quantidade,
            quantidade_restante: quantidade,
            unidade,
            data_compra: today,
            data_validade: effectiveValidade,
            created_by: userId,
            marca: resolvedMarca,
            nome_original: nome,
            ean: explicitEan,
            pack_size: resolvedPackSize,
            pack_unit: resolvedPackUnit,
            pack_label: resolvedPackLabel,
          };

          const lotRes = await lotsTable.insert(lotInsertPayload)?.select?.("id")?.maybeSingle?.();
          if (lotRes?.error) {
            return mcpDatabaseErrorResult(
              "add_stock_item.lot",
              "Falha ao registrar lote do item no estoque.",
              lotRes.error,
            );
          }
          if (lotRes?.data?.id) {
            createdLotId = lotRes.data.id;
          }
        }
      }

      if (quantidade > 0 && targetItemId) {
        const { error: movementError } = await supabase.from("stock_movements").insert({
          item_id: targetItemId,
          stock_item_id: targetItemId,
          ...(createdLotId ? { lot_id: createdLotId } : {}),
          tipo: origemCadastro === "estoque_inicial" ? "estoque_inicial" : "entrada",
          quantidade,
          unidade,
          observacao:
            origemCadastro === "estoque_inicial"
              ? "Carga de estoque inicial pré-existente"
              : "Cadastro manual de item",
          origem: origemCadastro === "estoque_inicial" ? "initial_stock" : "manual_entry",
          criado_por: userId,
        });

        if (movementError) {
          return mcpDatabaseErrorResult(
            "add_stock_item.movement",
            "Falha ao registrar movimentação no histórico de estoque.",
            movementError,
          );
        }
      }

      const itemSummary = targetItemRecord;
      return mcpTextResult(
        `Item '${baseName}' adicionado ao estoque com sucesso.\n${JSON.stringify(itemSummary, null, 2)}`,
        {
          ok: true,
          item: itemSummary,
          lot_id: createdLotId,
          marca: resolvedMarca,
          matched_existing: Boolean(matchedExisting),
        },
      );
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "set_stock_quantity",
    {
      title: "Set Stock Quantity",
      description:
        "Define a quantidade absoluta do item com auditoria em stock_movements (tipo = 'ajuste'). Use quando: corrigir inventário, contagem física ou erro na nota fiscal. Não use quando: registrar consumo diário ou descarte (use consume_stock_item) ou editar metadados sem alterar saldo (use update_stock_item).",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        item_id: z.string().uuid().describe("ID do item de estoque"),
        quantidade: z.number().min(0).max(100000).describe("Nova quantidade correta em estoque (>= 0)"),
        motivo: z
          .string()
          .optional()
          .describe("Motivo ou justificativa da correção (ex: 'Erro na nota fiscal', 'Contagem física divergente')"),
        observacao: z
          .string()
          .optional()
          .describe("Observação adicional da correção auditada"),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase, userId } = context;

      const itemId = String((args as { item_id?: string }).item_id ?? "");
      if (!UUID_REGEX.test(itemId)) {
        return mcpErrorResult("INVALID_INPUT", "ID do item inválido. Informe um UUID válido.");
      }

      const novaQuantidade = Number((args as { quantidade?: number }).quantidade);
      if (Number.isNaN(novaQuantidade) || !Number.isFinite(novaQuantidade) || novaQuantidade < 0) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "A quantidade deve ser um número maior ou igual a zero.",
        );
      }

      const rawGroupId = (args as { group_id?: string }).group_id;
      if (rawGroupId) {
        const groupResolution = resolveGroupOrError(context.groups, rawGroupId);
        if ("errorResult" in groupResolution) {
          return groupResolution.errorResult;
        }
      }

      const { data: existingItem, error: fetchError } = await supabase
        .from("stock_items")
        .select("id, group_id, nome, quantidade, unidade")
        .eq("id", itemId)
        .maybeSingle();

      if (fetchError) {
        return mcpDatabaseErrorResult(
          "stock.fetchItem",
          "Falha ao consultar item de estoque.",
          fetchError,
        );
      }
      if (!existingItem) {
        return mcpErrorResult("NOT_FOUND", "Item de estoque não encontrado.");
      }

      const accessErr = verifyItemGroupAccessOrError(
        (existingItem as { group_id?: string }).group_id,
        context.groups,
        rawGroupId,
      );
      if (accessErr) return accessErr;

      const previousQuantity = Number((existingItem as { quantidade?: number }).quantidade ?? 0);
      const unidade = String((existingItem as { unidade?: string }).unidade ?? "Un");
      const itemNome = String((existingItem as { nome?: string }).nome ?? itemId);

      const { error: updateError } = await supabase
        .from("stock_items")
        .update({
          quantidade: novaQuantidade,
          quantidade_atual: novaQuantidade,
        })
        .eq("id", itemId);

      if (updateError) {
        return mcpDatabaseErrorResult(
          "set_stock_quantity.update",
          "Falha ao ajustar quantidade do estoque.",
          updateError,
        );
      }

      const justificativa =
        (args as { motivo?: string }).motivo?.trim() ||
        (args as { observacao?: string }).observacao?.trim() ||
        "Balanço de inventário";
      const observacao = `[Correção Auditada] ${justificativa} (${previousQuantity} -> ${novaQuantidade})`;

      const { error: movementError } = await supabase.from("stock_movements").insert({
        item_id: itemId,
        stock_item_id: itemId,
        tipo: "ajuste",
        quantidade: novaQuantidade,
        unidade,
        observacao,
        origem: "adjustment",
        criado_por: userId,
      });

      if (movementError) {
        return mcpDatabaseErrorResult(
          "set_stock_quantity.movement",
          "Falha ao registrar auditoria de ajuste.",
          movementError,
        );
      }

      return mcpTextResult(
        `Quantidade de '${itemNome}' ajustada com sucesso: ${previousQuantity} -> ${novaQuantidade} ${unidade}.`,
      );
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "update_stock_item",
    {
      title: "Update Stock Item",
      description:
        "Edita metadados de um item de estoque (nome, categoria, unidade, quantidade_minima, auto_adicionar_lista). Use quando: renomear, recategorizar ou ajustar alertas. Não use quando: alterar saldo/quantidade em estoque (use consume_stock_item ou set_stock_quantity).",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        item_id: z.string().uuid().describe("ID do item de estoque a editar"),
        nome: z.string().min(1).optional().describe("Novo nome do item"),
        categoria: z.string().min(1).optional().describe("Nova categoria do item"),
        unidade: z.string().min(1).optional().describe("Nova unidade de medida"),
        quantidade_minima: z.number().min(0).max(100000).optional().describe("Nova quantidade mínima"),
        auto_adicionar_lista: z
          .boolean()
          .optional()
          .describe("Se deve adicionar automaticamente à lista de compras quando o estoque baixar"),
        arquivado: z
          .boolean()
          .optional()
          .describe(
            "Se true, arquiva o item preservando lotes e movimentações; se false, restaura o item arquivado",
          ),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase } = context;

      const itemId = String((args as { item_id?: string }).item_id ?? "");
      if (!UUID_REGEX.test(itemId)) {
        return mcpErrorResult("INVALID_INPUT", "ID do item inválido. Informe um UUID válido.");
      }

      const rawGroupId = (args as { group_id?: string }).group_id;
      if (rawGroupId) {
        const groupResolution = resolveGroupOrError(context.groups, rawGroupId);
        if ("errorResult" in groupResolution) {
          return groupResolution.errorResult;
        }
      }

      const updatePayload: Record<string, unknown> = {};

      if ((args as { nome?: string }).nome !== undefined) {
        const nome = String((args as { nome?: string }).nome).trim();
        if (!nome) {
          return mcpErrorResult("INVALID_INPUT", "O nome do item não pode ser vazio.");
        }
        updatePayload.nome = nome;
      }

      if ((args as { categoria?: string }).categoria !== undefined) {
        const categoria = String((args as { categoria?: string }).categoria).trim();
        if (!categoria) {
          return mcpErrorResult("INVALID_INPUT", "A categoria não pode ser vazia.");
        }
        updatePayload.categoria = categoria;
      }

      if ((args as { unidade?: string }).unidade !== undefined) {
        updatePayload.unidade = toUnit(String((args as { unidade?: string }).unidade));
      }

      if ((args as { quantidade_minima?: number }).quantidade_minima !== undefined) {
        const qMin = Number((args as { quantidade_minima?: number }).quantidade_minima);
        if (Number.isNaN(qMin) || qMin < 0) {
          return mcpErrorResult(
            "INVALID_INPUT",
            "A quantidade mínima deve ser maior ou igual a zero.",
          );
        }
        updatePayload.quantidade_minima = qMin;
      }

      if ((args as { auto_adicionar_lista?: boolean }).auto_adicionar_lista !== undefined) {
        updatePayload.auto_adicionar_lista = Boolean(
          (args as { auto_adicionar_lista?: boolean }).auto_adicionar_lista,
        );
      }

      if ((args as { arquivado?: boolean }).arquivado !== undefined) {
        updatePayload.archived_at = (args as { arquivado?: boolean }).arquivado
          ? new Date().toISOString()
          : null;
      }

      if (Object.keys(updatePayload).length === 0) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Informe ao menos um campo para atualizar (nome, categoria, unidade, quantidade_minima, auto_adicionar_lista ou arquivado).",
        );
      }

      const { data: existingItem, error: fetchError } = await supabase
        .from("stock_items")
        .select("id, group_id, nome")
        .eq("id", itemId)
        .maybeSingle();

      if (fetchError) {
        return mcpDatabaseErrorResult(
          "stock.fetchItem",
          "Falha ao consultar item de estoque.",
          fetchError,
        );
      }
      if (!existingItem) {
        return mcpErrorResult("NOT_FOUND", "Item de estoque não encontrado.");
      }

      const accessErr = verifyItemGroupAccessOrError(
        (existingItem as { group_id?: string }).group_id,
        context.groups,
        rawGroupId,
      );
      if (accessErr) return accessErr;

      const { error: updateError } = await supabase
        .from("stock_items")
        .update(updatePayload)
        .eq("id", itemId);

      if (updateError) {
        return mcpDatabaseErrorResult(
          "update_stock_item.update",
          "Falha ao atualizar item de estoque.",
          updateError,
        );
      }

      const finalName = String(
        updatePayload.nome ?? (existingItem as { nome?: string }).nome ?? itemId,
      );
      return mcpTextResult(`Item '${finalName}' atualizado com sucesso.`);
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "delete_stock_item",
    {
      title: "Delete Stock Item",
      description: "Exclui um item do estoque com validação de grupo",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        item_id: z.string().uuid().describe("ID do item de estoque a excluir"),
        dry_run: z
          .boolean()
          .default(false)
          .describe("Se true, simula a exclusão e retorna o preview do item sem removê-lo do banco"),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase } = context;

      const itemId = String((args as { item_id?: string }).item_id ?? "");
      if (!UUID_REGEX.test(itemId)) {
        return mcpErrorResult("INVALID_INPUT", "ID do item inválido. Informe um UUID válido.");
      }

      const rawGroupId = (args as { group_id?: string }).group_id;
      if (rawGroupId) {
        const groupResolution = resolveGroupOrError(context.groups, rawGroupId);
        if ("errorResult" in groupResolution) {
          return groupResolution.errorResult;
        }
      }

      const { data: existingItem, error: fetchError } = await supabase
        .from("stock_items")
        .select("id, group_id, nome, categoria, quantidade, unidade")
        .eq("id", itemId)
        .maybeSingle();

      if (fetchError) {
        return mcpDatabaseErrorResult(
          "stock.fetchItem",
          "Falha ao consultar item de estoque.",
          fetchError,
        );
      }
      if (!existingItem) {
        return mcpErrorResult("NOT_FOUND", "Item de estoque não encontrado.");
      }

      const accessErr = verifyItemGroupAccessOrError(
        (existingItem as { group_id?: string }).group_id,
        context.groups,
        rawGroupId,
      );
      if (accessErr) return accessErr;

      if ((args as { dry_run?: boolean }).dry_run) {
        const typedItem = existingItem as {
          id: string;
          nome?: string;
          categoria?: string;
          quantidade?: number;
          unidade?: string;
        };
        return mcpJsonResult({
          dry_run: true,
          action: "delete_stock_item",
          would_delete: {
            id: typedItem.id,
            nome: typedItem.nome ?? itemId,
            categoria: typedItem.categoria ?? null,
            quantidade: typedItem.quantidade ?? null,
            unidade: typedItem.unidade ?? null,
          },
        });
      }

      const { error: deleteError } = await supabase.from("stock_items").delete().eq("id", itemId);
      if (deleteError) {
        return mcpDatabaseErrorResult(
          "delete_stock_item.delete",
          "Falha ao excluir item de estoque.",
          deleteError,
        );
      }

      const itemNome = String((existingItem as { nome?: string }).nome ?? itemId);
      return mcpTextResult(`Item '${itemNome}' excluído do estoque com sucesso.`);
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "archive_stock_item",
    {
      title: "Archive Stock Item",
      description:
        "Arquiva ou restaura itens do estoque preservando lotes e histórico. Use quando: ocultar item fora de uso (arquivado=true) ou restaurar (arquivado=false). Não use quando: excluir definitivamente (delete_stock_item) ou dar baixa de consumo (consume_stock_item).",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        item_id: z
          .string()
          .uuid()
          .optional()
          .describe("ID de um único item de estoque"),
        item_ids: z
          .array(z.string().uuid())
          .min(1)
          .optional()
          .describe("Lista de IDs de itens de estoque para operação em lote"),
        arquivado: z
          .boolean()
          .default(true)
          .describe("true para arquivar (padrão) ou false para restaurar (desarquivar)"),
        dry_run: z
          .boolean()
          .default(false)
          .describe("Se true, simula a operação sem alterar o banco"),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase } = context;
      const typedArgs = args as {
        group_id?: string;
        item_id?: string;
        item_ids?: string[];
        arquivado?: boolean;
        dry_run?: boolean;
      };

      if (typedArgs.group_id) {
        const groupResolution = resolveGroupOrError(context.groups, typedArgs.group_id);
        if ("errorResult" in groupResolution) {
          return groupResolution.errorResult;
        }
      }

      const targetIds = Array.from(
        new Set([
          ...(Array.isArray(typedArgs.item_ids) ? typedArgs.item_ids : []),
          ...(typedArgs.item_id ? [typedArgs.item_id] : []),
        ]),
      );

      if (targetIds.length === 0) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Informe ao menos um item ('item_id' ou 'item_ids') para arquivar ou restaurar.",
        );
      }

      if (!targetIds.every((id) => UUID_REGEX.test(id))) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Todos os IDs de itens informados devem ser UUIDs válidos.",
        );
      }

      const arquivado = typedArgs.arquivado !== false;

      const { data: foundData, error: fetchError } = await supabase
        .from("stock_items")
        .select("id, group_id, nome, categoria, quantidade, unidade, archived_at")
        .in("id", targetIds);

      if (fetchError) {
        return mcpDatabaseErrorResult(
          "archive_stock_item.fetch",
          "Falha ao consultar itens de estoque.",
          fetchError,
        );
      }

      type ArchiveTargetRow = {
        id: string;
        group_id: string;
        nome: string;
        categoria?: string | null;
        quantidade?: number | null;
        unidade?: string | null;
        archived_at?: string | null;
      };

      const foundItems = (Array.isArray(foundData) ? foundData : []) as ArchiveTargetRow[];
      if (foundItems.length !== targetIds.length) {
        return mcpErrorResult("NOT_FOUND", "Um ou mais itens de estoque não foram encontrados.");
      }

      for (const item of foundItems) {
        const accessErr = verifyItemGroupAccessOrError(
          item.group_id,
          context.groups,
          typedArgs.group_id,
        );
        if (accessErr) return accessErr;
      }

      if (typedArgs.dry_run) {
        return mcpJsonResult({
          dry_run: true,
          action: arquivado ? "archive_stock_item" : "unarchive_stock_item",
          arquivado,
          preserves_history: true,
          items: foundItems.map((item) => ({
            id: item.id,
            nome: item.nome,
            categoria: item.categoria ?? null,
            quantidade: item.quantidade ?? 0,
            unidade: item.unidade ?? "Un",
            archived_at: item.archived_at ?? null,
          })),
        });
      }

      let persistedViaRpc = false;
      if (typeof supabase.rpc === "function") {
        const { error: rpcError } = await supabase.rpc("rpc_archive_stock_items", {
          p_item_ids: targetIds,
          p_archived: arquivado,
        });

        if (!rpcError) {
          persistedViaRpc = true;
        } else if (!isMissingRpcFunctionError(rpcError, "rpc_archive_stock_items")) {
          return mcpDatabaseErrorResult(
            "rpc_archive_stock_items",
            arquivado
              ? "Falha ao arquivar itens de estoque."
              : "Falha ao restaurar itens de estoque.",
            rpcError,
          );
        }
      }

      if (!persistedViaRpc) {
        if (arquivado) {
          const toArchiveIds = foundItems
            .filter((item) => !item.archived_at)
            .map((item) => item.id);
          if (toArchiveIds.length > 0) {
            const { error: updateError } = await supabase
              .from("stock_items")
              .update({ archived_at: new Date().toISOString() })
              .in("id", toArchiveIds);

            if (updateError) {
              return mcpDatabaseErrorResult(
                "archive_stock_item.update",
                "Falha ao arquivar itens de estoque.",
                updateError,
              );
            }
          }
        } else {
          const { error: updateError } = await supabase
            .from("stock_items")
            .update({ archived_at: null })
            .in("id", targetIds);

          if (updateError) {
            return mcpDatabaseErrorResult(
              "archive_stock_item.restore",
              "Falha ao restaurar itens de estoque.",
              updateError,
            );
          }
        }
      }

      const itemNames = foundItems.map((item) => item.nome).join(", ");
      const actionVerb = arquivado ? "arquivado(s)" : "restaurado(s)";
      const message =
        foundItems.length === 1
          ? `Item '${foundItems[0].nome}' ${arquivado ? "arquivado" : "restaurado"} com sucesso (histórico em stock_lots e stock_movements preservado).`
          : `${foundItems.length} itens ${actionVerb} com sucesso (${itemNames}) com histórico preservado.`;

      return mcpTextResult(message, {
        ok: true,
        arquivado,
        count: foundItems.length,
        item_ids: targetIds,
        preserves_history: true,
      });
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "find_duplicate_stock_items",
    {
      title: "Find Duplicate Stock Items",
      description:
        "Detecta itens duplicados ou similares no estoque do grupo por normalização textual e similaridade de tokens",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        limiar_similaridade: z
          .number()
          .min(0.5)
          .max(1)
          .default(0.75)
          .describe("Limiar de similaridade entre 0.5 e 1.0 (padrão 0.75)"),
        include_archived: z
          .boolean()
          .default(false)
          .describe("Se true, inclui itens arquivados na análise de duplicados (padrão false)"),
        ...paginationInputFields,
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractContext(extra);
      const { supabase } = context;

      const groupResolution = resolveGroupOrError(
        context.groups,
        (args as { group_id?: string }).group_id,
      );
      if ("errorResult" in groupResolution) {
        return groupResolution.errorResult;
      }
      const { groupId } = groupResolution;

      const threshold = Number(
        (args as { limiar_similaridade?: number }).limiar_similaridade ?? 0.75,
      );
      const includeArchived = Boolean((args as { include_archived?: boolean }).include_archived);

      const executeDuplicateQuery = async (withArchivedFilter: boolean) => {
        let query = supabase
          .from("stock_items")
          .select(
            "id, nome, categoria, quantidade, quantidade_minima, unidade, data_validade_alerta, validade_nao_aplica",
          )
          .eq("group_id", groupId);

        if (withArchivedFilter && !includeArchived) {
          query = query.is("archived_at", null);
        }

        return await query;
      };

      let { data, error } = await executeDuplicateQuery(true);
      if (error && isMissingArchivedAtColumnError(error)) {
        const fallbackRes = await executeDuplicateQuery(false);
        data = fallbackRes.data;
        error = fallbackRes.error;
      }

      if (error) {
        return mcpDatabaseErrorResult(
          "find_duplicate_stock_items",
          "Falha ao buscar itens para detecção de duplicados.",
          error,
        );
      }

      type CandidateStockRow = {
        id: string;
        nome: string;
        categoria?: string;
        quantidade?: number;
        quantidade_minima?: number;
        unidade?: string;
        data_validade_alerta?: string | null;
        validade_nao_aplica?: boolean;
      };

      const items = (Array.isArray(data) ? data : []) as CandidateStockRow[];
      const parent = items.map((_, idx) => idx);
      const findRoot = (i: number): number => {
        let root = i;
        while (parent[root] !== root) root = parent[root];
        let curr = i;
        while (curr !== root) {
          const nxt = parent[curr];
          parent[curr] = root;
          curr = nxt;
        }
        return root;
      };
      const union = (i: number, j: number) => {
        const rootI = findRoot(i);
        const rootJ = findRoot(j);
        if (rootI !== rootJ) parent[rootJ] = rootI;
      };

      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const sim = computeStockNameSimilarity(items[i].nome, items[j].nome);
          if (sim >= threshold) {
            union(i, j);
          }
        }
      }

      const clustersMap = new Map<number, CandidateStockRow[]>();
      for (let i = 0; i < items.length; i++) {
        const root = findRoot(i);
        const bucket = clustersMap.get(root) ?? [];
        bucket.push(items[i]);
        clustersMap.set(root, bucket);
      }

      const duplicateGroups = Array.from(clustersMap.values())
        .filter((cluster) => cluster.length >= 2)
        .map((cluster) => {
          const sorted = [...cluster].sort(
            (a, b) => (Number(b.quantidade) || 0) - (Number(a.quantidade) || 0),
          );
          const primary = sorted[0];
          const totalQty = cluster.reduce((sum, item) => sum + (Number(item.quantidade) || 0), 0);
          const hasActive = cluster.some((item) => (Number(item.quantidade) || 0) > 0);
          const hasZero = cluster.some((item) => (Number(item.quantidade) || 0) <= 0);
          const possui_item_zerado = hasActive && hasZero;

          const primaryIdentity = extractStockProductIdentity(primary.nome);
          return {
            chave_normalizada:
              tokenizeStockName(primary.nome).join(" ") ||
              normalizeStockNameForComparison(primary.nome),
            sugestao_nome_base: primaryIdentity.baseProduct || primary.nome,
            sugestao_item_principal_id: primary.id,
            sugestao_item_principal_nome: primary.nome,
            quantidade_total: totalQty,
            possui_item_zerado,
            itens: cluster,
          };
        });

      const typedArgs = args as {
        search?: string;
        limit?: number;
        offset?: number;
        compact?: boolean;
      };
      const filteredGroups = duplicateGroups.filter((group) =>
        matchesSearchQuery(
          typedArgs.search,
          group.sugestao_item_principal_nome,
          group.chave_normalizada,
          ...group.itens.map((item) => item.nome),
        ),
      );
      const paged = paginateItems(filteredGroups, typedArgs.limit, typedArgs.offset);
      const isCompact = typedArgs.compact !== false;
      const pagedGroups = isCompact
        ? paged.items.map((group) => ({
            ...group,
            itens: group.itens.map((item) => ({
              id: item.id,
              nome: item.nome,
              quantidade: item.quantidade ?? 0,
              unidade: item.unidade ?? "Un",
            })),
          }))
        : paged.items;

      return mcpJsonResult({
        total_grupos_duplicados: paged.total,
        total: paged.total,
        limit: paged.limit,
        offset: paged.offset,
        has_more: paged.has_more,
        duplicados: pagedGroups,
      });
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "merge_stock_items",
    {
      title: "Merge Stock Items",
      description:
        "Mescla itens duplicados de estoque em um item alvo (principal), consolidando quantidade, lotes e histórico de movimentações",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        target_item_id: z
          .string()
          .uuid()
          .describe("ID do item principal (alvo) que permanecerá no estoque"),
        source_item_id: z
          .string()
          .uuid()
          .optional()
          .describe("ID de um único item duplicado a ser mesclado e removido"),
        source_item_ids: z
          .array(z.string().uuid())
          .min(1)
          .optional()
          .describe("Lista de IDs dos itens duplicados a serem mesclados e removidos"),
        somar_quantidades: z
          .boolean()
          .default(true)
          .describe("Se true (padrão), soma as quantidades dos itens duplicados ao item alvo"),
        target_nome: z
          .string()
          .min(1)
          .max(160)
          .optional()
          .describe("Novo nome base opcional (sem marca) para o item principal consolidado"),
        dry_run: z
          .boolean()
          .default(false)
          .describe("Se true, simula a mesclagem e retorna o preview das alterações sem persistir no banco"),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase, userId } = context;

      const targetItemId = String((args as { target_item_id?: string }).target_item_id ?? "");
      if (!UUID_REGEX.test(targetItemId)) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "ID do item alvo ('target_item_id') inválido. Informe um UUID válido.",
        );
      }

      const rawSourceIds = (args as { source_item_ids?: string[] }).source_item_ids;
      const rawSourceId = (args as { source_item_id?: string }).source_item_id;
      const combinedSourceIds = Array.from(
        new Set([
          ...(Array.isArray(rawSourceIds) ? rawSourceIds : []),
          ...(rawSourceId ? [rawSourceId] : []),
        ]),
      ).filter((id) => id !== targetItemId);

      if (combinedSourceIds.length === 0) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Informe ao menos um item duplicado distinto do item principal ('source_item_id' ou 'source_item_ids').",
        );
      }

      if (!combinedSourceIds.every((id) => UUID_REGEX.test(id))) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Todos os IDs de itens duplicados devem ser UUIDs válidos.",
        );
      }

      const rawGroupId = (args as { group_id?: string }).group_id;
      if (rawGroupId) {
        const groupResolution = resolveGroupOrError(context.groups, rawGroupId);
        if ("errorResult" in groupResolution) {
          return groupResolution.errorResult;
        }
      }

      const allIds = [targetItemId, ...combinedSourceIds];
      const { data: foundItems, error: fetchError } = await supabase
        .from("stock_items")
        .select(
          "id, group_id, nome, categoria, quantidade, quantidade_minima, unidade, data_validade, data_validade_alerta, validade_nao_aplica, auto_adicionar_lista",
        )
        .in("id", allIds);

      if (fetchError) {
        return mcpDatabaseErrorResult(
          "merge_stock_items.fetch",
          "Falha ao consultar itens para mesclagem.",
          fetchError,
        );
      }

      type MergeStockRow = {
        id: string;
        group_id?: string;
        nome: string;
        categoria?: string;
        quantidade?: number;
        quantidade_minima?: number;
        unidade?: string;
        data_validade?: string | null;
        data_validade_alerta?: string | null;
        validade_nao_aplica?: boolean;
        auto_adicionar_lista?: boolean;
      };

      const rows = (Array.isArray(foundItems) ? foundItems : []) as MergeStockRow[];
      const targetItem = rows.find((r) => r.id === targetItemId);
      if (!targetItem) {
        return mcpErrorResult("NOT_FOUND", "Item principal (alvo) não encontrado.");
      }

      const sourceItems = rows.filter((r) => combinedSourceIds.includes(r.id));
      if (sourceItems.length !== combinedSourceIds.length) {
        return mcpErrorResult(
          "NOT_FOUND",
          "Um ou mais itens duplicados de origem não foram encontrados.",
        );
      }

      const accessErr = verifyItemGroupAccessOrError(targetItem.group_id, context.groups, rawGroupId);
      if (accessErr) return accessErr;
      if (
        targetItem.group_id &&
        sourceItems.some((s) => s.group_id && s.group_id !== targetItem.group_id)
      ) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Todos os itens da mesclagem devem pertencer ao mesmo grupo.",
        );
      }

      const somarQuantidades = (args as { somar_quantidades?: boolean }).somar_quantidades !== false;
      const rawTargetNome = (args as { target_nome?: string }).target_nome?.trim();
      const resolvedTargetNome = rawTargetNome
        ? extractStockProductIdentity(rawTargetNome).baseProduct || rawTargetNome
        : undefined;
      const addedQuantity = somarQuantidades
        ? sourceItems.reduce((acc, item) => acc + (Number(item.quantidade) || 0), 0)
        : 0;
      const finalQuantity = (Number(targetItem.quantidade) || 0) + addedQuantity;
      const finalMinQuantity = Math.max(
        Number(targetItem.quantidade_minima) || 0,
        ...sourceItems.map((s) => Number(s.quantidade_minima) || 0),
      );

      const candidateDates = [targetItem, ...sourceItems]
        .map((item) => item.data_validade_alerta ?? item.data_validade ?? null)
        .filter((d): d is string => typeof d === "string" && d.length > 0)
        .sort();
      const earliestValidity = candidateDates[0] ?? null;

      if ((args as { dry_run?: boolean }).dry_run) {
        const preservedBrands = Array.from(
          new Set(
            [targetItem, ...sourceItems]
              .map((it) => extractStockProductIdentity(it.nome).brand)
              .filter((b): b is string => Boolean(b)),
          ),
        );
        return mcpJsonResult({
          dry_run: true,
          action: "merge_stock_items",
          target_item: {
            id: targetItem.id,
            nome: resolvedTargetNome ?? targetItem.nome,
            current_quantity: Number(targetItem.quantidade) || 0,
            final_quantity: finalQuantity,
            final_min_quantity: finalMinQuantity,
            earliest_validity: earliestValidity,
            unidade: targetItem.unidade ?? "Un",
          },
          would_remove_sources: sourceItems.map((s) => ({
            id: s.id,
            nome: s.nome,
            quantidade: Number(s.quantidade) || 0,
          })),
          preserved_brands: preservedBrands,
          somar_quantidades: somarQuantidades,
        });
      }

      // 0. Preservar marcas e nomes originais nos lotes do item alvo e das origens antes da transferência/renomeação
      const lotsTable = supabase.from("stock_lots") as unknown as {
        select?: (cols: string) => {
          in?: (col: string, vals: string[]) => Promise<{ data?: unknown; error?: unknown }>;
        };
        update: (payload: Record<string, unknown>) => {
          eq?: (col: string, val: string) => Promise<{ error?: unknown }>;
          in: (col: string, vals: string[]) => Promise<{ error?: unknown }>;
        };
        insert?: (payload: Record<string, unknown>) => Promise<{ error?: unknown }>;
      };

      if (lotsTable && typeof lotsTable.select === "function") {
        const existingLotsRes = await lotsTable
          .select("id, stock_item_id, marca, nome_original, pack_size, pack_unit, pack_label")
          .in?.("stock_item_id", allIds);

        if (existingLotsRes?.error) {
          return mcpDatabaseErrorResult(
            "merge_stock_items.fetchLots",
            "Falha ao consultar lotes para preservação de marcas na mesclagem.",
            existingLotsRes.error,
          );
        }

        const existingLots = Array.isArray(existingLotsRes?.data)
          ? (existingLotsRes.data as Array<{
              id: string;
              stock_item_id: string;
              marca?: string | null;
              nome_original?: string | null;
              pack_size?: number | null;
              pack_unit?: string | null;
              pack_label?: string | null;
            }>)
          : [];

        const lotsByItem = new Map<string, typeof existingLots>();
        for (const lot of existingLots) {
          const list = lotsByItem.get(lot.stock_item_id) ?? [];
          list.push(lot);
          lotsByItem.set(lot.stock_item_id, list);
        }

        for (const item of [targetItem, ...sourceItems]) {
          const isTarget = item.id === targetItemId;
          const itemIdentity = extractStockProductIdentity(item.nome);
          const itemLots = lotsByItem.get(item.id) ?? [];

          for (const lot of itemLots) {
            const lotMarca = lot.marca ?? itemIdentity.brand ?? null;
            const lotOriginalName = lot.nome_original ?? item.nome;
            if ((lotMarca !== lot.marca || lotOriginalName !== lot.nome_original) && lotsTable.update) {
              const eqRes = await lotsTable
                .update({
                  ...(lotMarca !== lot.marca ? { marca: lotMarca } : {}),
                  ...(lotOriginalName !== lot.nome_original ? { nome_original: lotOriginalName } : {}),
                })
                .eq?.("id", lot.id);
              if (eqRes?.error) {
                return mcpDatabaseErrorResult(
                  "merge_stock_items.backfillLot",
                  "Falha ao preservar marca e nome original do lote na mesclagem.",
                  eqRes.error,
                );
              }
            }
          }

          if (
            itemLots.length === 0 &&
            (isTarget || somarQuantidades) &&
            (Number(item.quantidade) || 0) > 0 &&
            typeof lotsTable.insert === "function"
          ) {
            const itemUnit = toUnit(item.unidade ?? "Un");
            const inferredPackSize =
              itemIdentity.size && toUnit(itemIdentity.size.unit) === itemUnit
                ? itemIdentity.size.value
                : null;
            const insertLotRes = await lotsTable.insert({
              stock_item_id: targetItemId,
              quantidade_inicial: Number(item.quantidade),
              quantidade_restante: Number(item.quantidade),
              unidade: item.unidade ?? "Un",
              data_compra: new Date().toISOString().slice(0, 10),
              data_validade: item.data_validade_alerta ?? item.data_validade ?? null,
              created_by: userId,
              marca: itemIdentity.brand,
              nome_original: item.nome,
              pack_size: inferredPackSize,
              pack_unit: inferredPackSize ? itemUnit : null,
              pack_label: inferredPackSize ? "pct" : null,
            });
            if (insertLotRes?.error) {
              return mcpDatabaseErrorResult(
                "merge_stock_items.legacyLot",
                "Falha ao criar lote legado preservando marca na mesclagem.",
                insertLotRes.error,
              );
            }
          }
        }
      }

      // 1. Reatribuir lotes (stock_lots) dos itens duplicados para o item principal
      const { error: lotsError } = await supabase
        .from("stock_lots")
        .update({ stock_item_id: targetItemId })
        .in("stock_item_id", combinedSourceIds);

      if (lotsError) {
        return mcpDatabaseErrorResult(
          "merge_stock_items.lots",
          "Falha ao transferir lotes na mesclagem.",
          lotsError,
        );
      }

      // 2. Reatribuir movimentações (stock_movements) dos itens duplicados para o item principal
      const { error: movementsTransferError } = await supabase
        .from("stock_movements")
        .update({ item_id: targetItemId, stock_item_id: targetItemId })
        .in("stock_item_id", combinedSourceIds);

      if (movementsTransferError) {
        return mcpDatabaseErrorResult(
          "merge_stock_items.movementsTransfer",
          "Falha ao transferir histórico de movimentações na mesclagem.",
          movementsTransferError,
        );
      }

      // 3. Remover os itens duplicados de origem
      const { error: deleteError } = await supabase
        .from("stock_items")
        .delete()
        .in("id", combinedSourceIds);

      if (deleteError) {
        return mcpDatabaseErrorResult(
          "merge_stock_items.deleteSources",
          "Falha ao remover itens duplicados após mesclagem.",
          deleteError,
        );
      }

      // 4. Atualizar saldo e metadados consolidados no item principal
      const targetUpdatePayload: Record<string, unknown> = {
        ...(resolvedTargetNome ? { nome: resolvedTargetNome } : {}),
        quantidade: finalQuantity,
        quantidade_atual: finalQuantity,
        quantidade_minima: finalMinQuantity,
        auto_adicionar_lista:
          Boolean(targetItem.auto_adicionar_lista) ||
          sourceItems.some((s) => Boolean(s.auto_adicionar_lista)),
      };

      if (!targetItem.validade_nao_aplica && earliestValidity) {
        targetUpdatePayload.data_validade = earliestValidity;
        targetUpdatePayload.data_validade_alerta = earliestValidity;
      }

      const { error: updateTargetError } = await supabase
        .from("stock_items")
        .update(targetUpdatePayload)
        .eq("id", targetItemId);

      if (updateTargetError) {
        return mcpDatabaseErrorResult(
          "merge_stock_items.updateTarget",
          "Falha ao atualizar item principal na mesclagem.",
          updateTargetError,
        );
      }

      // 5. Registrar auditoria da mesclagem em stock_movements
      const mergedNames = sourceItems.map((s) => s.nome).join(", ");
      const { error: auditError } = await supabase.from("stock_movements").insert({
        item_id: targetItemId,
        stock_item_id: targetItemId,
        tipo: "ajuste",
        quantidade: finalQuantity,
        unidade: targetItem.unidade ?? "Un",
        observacao: `Mesclagem de duplicados (${mergedNames}) no item '${targetItem.nome}'`,
        origem: "merge",
        criado_por: userId,
      });

      if (auditError) {
        return mcpDatabaseErrorResult(
          "merge_stock_items.audit",
          "Falha ao registrar auditoria da mesclagem.",
          auditError,
        );
      }

      return mcpTextResult(
        `Mesclagem concluída com sucesso: ${sourceItems.length} item(ns) duplicado(s) (${mergedNames}) consolidado(s) em '${targetItem.nome}'. Quantidade final: ${finalQuantity} ${targetItem.unidade ?? "Un"}.`,
      );
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "register_stock_incident",
    {
      title: "Register Stock Incident",
      description:
        "Registra perda, descarte ou incidente em massa no estoque (ex.: queda de energia, geladeira desligada, vencimento em lote) de forma atômica via FIFO, criando ou anexando a um incidente e opcionalmente repondo itens na lista de compras. Use quando: registrar perdas, descartes ou incidentes em massa (1 ou mais itens). Não use quando: consumo habitual/uso diário (use consume_stock_item).",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        titulo: z
          .string()
          .min(1)
          .max(200)
          .optional()
          .describe(
            "Título do incidente (ex.: 'Queda de energia', 'Descarte de laticínios'). Recomendado ao criar novo incidente sem incident_id.",
          ),
        categoria: z
          .enum(["praga", "vencimento", "energia", "armazenamento", "acidente", "outro"])
          .default("outro")
          .describe(
            "Categoria do incidente ('praga', 'vencimento', 'energia', 'armazenamento', 'acidente', 'outro')",
          ),
        ocorrido_em: z
          .string()
          .optional()
          .describe("Data/hora do ocorrido em ISO-8601 (opcional; padrão agora)"),
        observacoes: z
          .string()
          .max(1000)
          .optional()
          .describe("Observações gerais sobre o incidente"),
        tipo: z
          .enum(["perda", "descarte"])
          .default("perda")
          .describe("Tipo padrão de baixa para os itens: 'perda' ou 'descarte'"),
        incident_id: z
          .string()
          .uuid()
          .optional()
          .describe(
            "UUID de um incidente existente para anexar estes itens (opcional; cria novo incidente se omitido)",
          ),
        adicionar_lista_compras: z
          .boolean()
          .default(false)
          .describe("Se true, adiciona os itens perdidos à lista de compras ativa sem duplicar"),
        itens: z
          .array(
            z.object({
              item_id: z.string().uuid().describe("UUID do item de estoque"),
              quantidade: z
                .number()
                .positive()
                .max(100000)
                .optional()
                .describe("Quantidade perdida/descartada (obrigatória se consumir_tudo for false)"),
              consumir_tudo: z
                .boolean()
                .default(false)
                .describe("Se true, dá baixa em todo o saldo restante do item"),
              tipo: z
                .enum(["perda", "descarte"])
                .optional()
                .describe("Sobrescreve o tipo ('perda' ou 'descarte') para este item"),
              observacao: z
                .string()
                .max(500)
                .optional()
                .describe("Observação específica deste item"),
              adicionar_lista_compras: z
                .boolean()
                .optional()
                .describe("Sobrescreve se este item deve ir para a lista de compras ativa"),
            }),
          )
          .min(1)
          .describe("Lista de itens afetados pelo incidente"),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase, userId } = context;

      const typedArgs = args as {
        group_id?: string;
        titulo?: string;
        categoria?: string;
        ocorrido_em?: string;
        observacoes?: string;
        tipo?: "perda" | "descarte";
        incident_id?: string;
        adicionar_lista_compras?: boolean;
        itens?: Array<{
          item_id: string;
          quantidade?: number;
          consumir_tudo?: boolean;
          tipo?: "perda" | "descarte";
          observacao?: string;
          adicionar_lista_compras?: boolean;
        }>;
      };

      const groupResolution = resolveGroupOrError(context.groups, typedArgs.group_id);
      if ("errorResult" in groupResolution) {
        return groupResolution.errorResult;
      }
      const { groupId } = groupResolution;

      if (typedArgs.incident_id !== undefined && !UUID_REGEX.test(typedArgs.incident_id)) {
        return mcpErrorResult("INVALID_INPUT", "O 'incident_id' informado deve ser um UUID válido.");
      }

      if (typedArgs.ocorrido_em !== undefined) {
        const parsedDate = new Date(typedArgs.ocorrido_em);
        if (Number.isNaN(parsedDate.getTime())) {
          return mcpErrorResult(
            "INVALID_INPUT",
            "Formato inválido para 'ocorrido_em'. Informe uma data/hora ISO-8601 válida.",
          );
        }
      }

      const rawItens = typedArgs.itens ?? [];
      if (rawItens.length === 0) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Informe ao menos um item em 'itens' para registrar o incidente.",
        );
      }

      const consolidatedMap = new Map<
        string,
        {
          item_id: string;
          quantidade?: number;
          consumir_tudo: boolean;
          tipo?: "perda" | "descarte";
          observacao?: string;
          adicionar_lista_compras?: boolean;
        }
      >();

      for (const item of rawItens) {
        if (!UUID_REGEX.test(item.item_id)) {
          return mcpErrorResult(
            "INVALID_INPUT",
            "Todos os IDs de itens informados devem ser UUIDs válidos.",
          );
        }
        const consumeAll = Boolean(item.consumir_tudo);
        if (!consumeAll && (!item.quantidade || item.quantidade <= 0)) {
          return mcpErrorResult(
            "INVALID_INPUT",
            "Informe uma quantidade positiva ou utilize 'consumir_tudo: true' para cada item.",
          );
        }

        const existing = consolidatedMap.get(item.item_id);
        if (!existing) {
          consolidatedMap.set(item.item_id, {
            item_id: item.item_id,
            quantidade: item.quantidade,
            consumir_tudo: consumeAll,
            tipo: item.tipo,
            observacao: item.observacao,
            adicionar_lista_compras: item.adicionar_lista_compras,
          });
        } else {
          existing.consumir_tudo = existing.consumir_tudo || consumeAll;
          if (!existing.consumir_tudo) {
            const sum = (existing.quantidade ?? 0) + (item.quantidade ?? 0);
            existing.quantidade = sum > 0 ? sum : undefined;
          } else {
            existing.quantidade = undefined;
          }
          if (item.tipo) existing.tipo = item.tipo;
          if (item.observacao) existing.observacao = item.observacao;
          if (item.adicionar_lista_compras !== undefined) {
            existing.adicionar_lista_compras = item.adicionar_lista_compras;
          }
        }
      }

      const targets = Array.from(consolidatedMap.values());
      const targetIds = targets.map((t) => t.item_id);

      type IncidentStockRow = {
        id: string;
        group_id: string;
        nome: string;
        quantidade: number;
        unidade?: string | null;
      };

      let foundItems: IncidentStockRow[] = [];
      if (typeof supabase.from === "function") {
        const { data: dbItems, error: fetchError } = await supabase
          .from("stock_items")
          .select("id, group_id, nome, quantidade, unidade")
          .in("id", targetIds);

        if (fetchError) {
          return mcpDatabaseErrorResult(
            "register_stock_incident.fetch",
            "Falha ao consultar itens de estoque.",
            fetchError,
          );
        }

        foundItems = (Array.isArray(dbItems) ? dbItems : []) as IncidentStockRow[];
        if (foundItems.length !== targetIds.length) {
          return mcpErrorResult("NOT_FOUND", "Um ou mais itens de estoque não foram encontrados.");
        }

        for (const it of foundItems) {
          const accessErr = verifyItemGroupAccessOrError(it.group_id, context.groups, groupId);
          if (accessErr) return accessErr;
        }
      }

      const defaultTipo: "perda" | "descarte" = typedArgs.tipo ?? "perda";
      const defaultAddToList = Boolean(typedArgs.adicionar_lista_compras);

      const rpcItems: Array<{
        stock_item_id: string;
        quantidade: number;
        tipo: "perda" | "descarte";
        observacao: string | null;
        add_to_shopping_list: boolean;
      }> = [];

      for (const target of targets) {
        const dbItem = foundItems.find((f) => f.id === target.item_id);
        const currentQty = dbItem ? Number(dbItem.quantidade) || 0 : (target.quantidade ?? 0);
        const qtyToLose = target.consumir_tudo ? currentQty : Number(target.quantidade);

        if (qtyToLose <= 0) {
          return mcpErrorResult(
            "CONFLICT",
            `Item '${dbItem?.nome ?? target.item_id}' não possui saldo disponível para registrar ${target.tipo ?? defaultTipo}.`,
          );
        }

        rpcItems.push({
          stock_item_id: target.item_id,
          quantidade: qtyToLose,
          tipo: target.tipo ?? defaultTipo,
          observacao: target.observacao?.trim() || null,
          add_to_shopping_list: target.adicionar_lista_compras ?? defaultAddToList,
        });
      }

      const { data, error: rpcError } = await supabase.rpc("rpc_register_stock_loss", {
        p_group_id: groupId,
        p_items: rpcItems,
        p_incident_id: typedArgs.incident_id ?? null,
        p_create_incident: !typedArgs.incident_id,
        p_titulo: typedArgs.titulo?.trim() || null,
        p_categoria: typedArgs.categoria?.trim() || "outro",
        p_ocorrido_em: typedArgs.ocorrido_em ?? null,
        p_observacoes: typedArgs.observacoes?.trim() || null,
        p_add_to_shopping_list: defaultAddToList,
        p_origem: "loss_incident",
        p_criado_por: userId,
      });

      if (rpcError) {
        return mcpDatabaseErrorResult(
          "rpc_register_stock_loss",
          "Falha ao registrar incidente de perda/descarte.",
          rpcError,
        );
      }

      type RpcLossResultRow = {
        incident_id: string | null;
        processed_items?: number;
        total_cost?: number;
        shopping_list_added?: number;
      };

      const row = (Array.isArray(data) ? data[0] : data) as RpcLossResultRow | null;
      if (!row) {
        return mcpErrorResult(
          "INTERNAL_ERROR",
          "Resposta vazia ao registrar incidente de perda/descarte.",
        );
      }

      const itemsProcessed = Number(row.processed_items ?? rpcItems.length);
      const totalQtyLost = rpcItems.reduce((sum, item) => sum + item.quantidade, 0);
      const totalCost = Number(row.total_cost ?? 0);
      const addedCount = Number(row.shopping_list_added ?? 0);

      return mcpJsonResult({
        ok: true,
        incident_id: row.incident_id,
        items_processed: itemsProcessed,
        total_quantity_lost: totalQtyLost,
        custo_total_estimado: totalCost,
        added_to_shopping_list_count: addedCount,
        mensagem: `Incidente registrado com sucesso (${itemsProcessed} item(ns), quantidade total ${totalQtyLost}, custo estimado R$ ${totalCost.toFixed(2)}${addedCount > 0 ? `, ${addedCount} item(ns) adicionado(s) à lista de compras` : ""}).`,
      });
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "list_stock_incidents",
    {
      title: "List Stock Incidents",
      description:
        "Lista incidentes de perda e descarte do estoque em ordem cronológica decrescente, com filtros opcionais de período, categoria, busca textual e inclusão opcional dos movimentos vinculados.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        data_inicio: z
          .string()
          .optional()
          .describe("Data/hora inicial em ISO-8601 (filtra ocorrido_em >= data_inicio)"),
        data_fim: z
          .string()
          .optional()
          .describe("Data/hora final em ISO-8601 (filtra ocorrido_em <= data_fim)"),
        categoria: z.string().optional().describe("Filtrar por categoria do incidente"),
        incluir_movimentos: z
          .boolean()
          .default(false)
          .describe(
            "Se true, inclui os movimentos de stock_movements vinculados a cada incidente",
          ),
        ...paginationInputFields,
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractContext(extra);
      const { supabase } = context;
      const typedArgs = args as {
        group_id?: string;
        data_inicio?: string;
        data_fim?: string;
        categoria?: string;
        incluir_movimentos?: boolean;
        search?: string;
        limit?: number;
        offset?: number;
        compact?: boolean;
      };

      const groupResolution = resolveGroupOrError(context.groups, typedArgs.group_id);
      if ("errorResult" in groupResolution) {
        return groupResolution.errorResult;
      }
      const { groupId } = groupResolution;

      let query = supabase
        .from("stock_incidents")
        .select(
          "id, group_id, titulo, categoria, ocorrido_em, observacoes, custo_total_estimado, criado_por, criado_em",
        )
        .eq("group_id", groupId)
        .order("ocorrido_em", { ascending: false });

      if (typedArgs.data_inicio) {
        query = query.gte("ocorrido_em", typedArgs.data_inicio);
      }
      if (typedArgs.data_fim) {
        query = query.lte("ocorrido_em", typedArgs.data_fim);
      }
      if (typedArgs.categoria) {
        query = query.eq("categoria", typedArgs.categoria);
      }

      const { data, error } = await query;
      if (error) {
        return mcpDatabaseErrorResult(
          "list_stock_incidents",
          "Falha ao listar incidentes de estoque.",
          error,
        );
      }

      type StockIncidentListRow = {
        id: string;
        group_id: string;
        titulo: string;
        categoria: string;
        ocorrido_em: string;
        observacoes: string | null;
        custo_total_estimado: number | string | null;
        criado_por: string | null;
        criado_em: string;
      };

      const rows = (Array.isArray(data) ? data : []) as StockIncidentListRow[];
      const filteredRows = rows.filter((row) =>
        matchesSearchQuery(typedArgs.search, row.titulo, row.categoria, row.observacoes),
      );
      const paged = paginateItems(filteredRows, typedArgs.limit, typedArgs.offset);

      type IncidentMovementRow = {
        id: string;
        stock_item_id: string;
        incident_id: string | null;
        tipo: string;
        quantidade: number | string;
        unidade: string;
        custo_unitario_ref: number | string | null;
        observacao: string | null;
        origem: string | null;
        criado_em: string;
      };

      const movementsByIncident = new Map<string, IncidentMovementRow[]>();
      if (typedArgs.incluir_movimentos && paged.items.length > 0) {
        const incidentIds = paged.items.map((item) => item.id);
        const { data: movementsData, error: movementsError } = await supabase
          .from("stock_movements")
          .select(
            "id, stock_item_id, incident_id, tipo, quantidade, unidade, custo_unitario_ref, observacao, origem, criado_em",
          )
          .in("incident_id", incidentIds)
          .order("criado_em", { ascending: false });

        if (movementsError) {
          return mcpDatabaseErrorResult(
            "list_stock_incidents.movements",
            "Falha ao carregar movimentos vinculados aos incidentes.",
            movementsError,
          );
        }

        for (const mov of (Array.isArray(movementsData)
          ? movementsData
          : []) as IncidentMovementRow[]) {
          if (!mov.incident_id) continue;
          const list = movementsByIncident.get(mov.incident_id) ?? [];
          list.push(mov);
          movementsByIncident.set(mov.incident_id, list);
        }
      }

      const isCompact = typedArgs.compact !== false;
      const incidents = paged.items.map((row) => {
        const base = isCompact
          ? {
              id: row.id,
              titulo: row.titulo,
              categoria: row.categoria,
              ocorrido_em: row.ocorrido_em,
              custo_total_estimado: Number(row.custo_total_estimado ?? 0),
            }
          : {
              id: row.id,
              group_id: row.group_id,
              titulo: row.titulo,
              categoria: row.categoria,
              ocorrido_em: row.ocorrido_em,
              observacoes: row.observacoes,
              custo_total_estimado: Number(row.custo_total_estimado ?? 0),
              criado_por: row.criado_por,
              criado_em: row.criado_em,
            };

        if (!typedArgs.incluir_movimentos) {
          return base;
        }

        const movs = (movementsByIncident.get(row.id) ?? []).map((mov) => ({
          id: mov.id,
          stock_item_id: mov.stock_item_id,
          tipo: mov.tipo,
          quantidade: Number(mov.quantidade ?? 0),
          unidade: mov.unidade,
          custo_unitario_ref:
            mov.custo_unitario_ref !== null ? Number(mov.custo_unitario_ref) : null,
          observacao: mov.observacao,
          origem: mov.origem,
          criado_em: mov.criado_em,
        }));

        return {
          ...base,
          movimentos: movs,
        };
      });

      return mcpJsonResult({
        total: paged.total,
        limit: paged.limit,
        offset: paged.offset,
        has_more: paged.has_more,
        incidents,
      });
    },
  );
};
