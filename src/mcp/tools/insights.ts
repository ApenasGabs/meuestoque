import { z } from "zod";
import { inferPurchaseDestination, type PurchaseDestination } from "../../domain/purchaseDestination";
import { type AuthenticatedContext } from "../auth";
import { isMissingAuditColumnError, loadMcpProfileNamesByIds } from "../audit";
import { extractContext } from "../context";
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
  resolveGroupOrError,
} from "../responses";

const isMissingDestinationOrDiscountError = (
  error: { code?: string; message?: string } | null | undefined,
): boolean => {
  if (!error) return false;
  if (isMissingAuditColumnError(error)) return true;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    msg.includes("destino_estoque") ||
    msg.includes("desconto")
  );
};

interface NonStockPurchaseItemRow {
  id: string;
  nome: string;
  categoria?: string | null;
  quantidade?: string | null;
  quantidade_num?: number | null;
  unidade?: string | null;
  preco?: number | null;
  preco_unitario?: number | null;
  preco_total?: number | null;
  desconto?: number | null;
  destino_estoque?: PurchaseDestination | null;
  data_validade?: string | null;
  shopping_lists?:
    | { group_id?: string | null; ativa?: boolean | null; closed_purchase_date?: string | null; finalizada_em?: string | null }
    | Array<{ group_id?: string | null; ativa?: boolean | null; closed_purchase_date?: string | null; finalizada_em?: string | null }>
    | null;
}

const fetchClosedNonStockPurchasedItems = async (
  supabase: AuthenticatedContext["supabase"],
  groupId: string,
  fromDate: string,
  toDate?: string,
  produto?: string,
): Promise<NonStockPurchaseItemRow[]> => {
  try {
    let query = supabase
      .from("items")
      .select(
        "id, nome, categoria, quantidade, quantidade_num, unidade, preco, preco_unitario, preco_total, desconto, destino_estoque, data_validade, shopping_lists!inner(group_id, ativa, closed_purchase_date, finalizada_em)",
      )
      .eq("shopping_lists.group_id", groupId)
      .eq("shopping_lists.ativa", false)
      .eq("comprado", true)
      .in("destino_estoque", ["freezer", "beverage"]);

    if (produto) {
      query = query.ilike("nome", `%${produto}%`);
    }

    const { data, error } = await query;
    if (error || !Array.isArray(data)) {
      return [];
    }

    return (data as unknown as NonStockPurchaseItemRow[]).filter((row) => {
      const parent = Array.isArray(row.shopping_lists) ? row.shopping_lists[0] : row.shopping_lists;
      const purchaseDate = (
        parent?.closed_purchase_date ??
        parent?.finalizada_em ??
        ""
      ).slice(0, 10);
      if (!purchaseDate) return false;
      if (purchaseDate < fromDate) return false;
      if (toDate && purchaseDate > toDate) return false;
      return true;
    });
  } catch {
    return [];
  }
};

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
} as const;



const DB_HISTORY_PAGE_SIZE = 1000;
const MAX_HISTORY_ROWS = 100000;

interface HistoryQueryResult<T = Record<string, unknown>> {
  data: T[] | null;
  error: { message?: string; code?: string } | null;
}

interface HistoryQueryBuilder<T = Record<string, unknown>> {
  range?: (from: number, to: number) => Promise<HistoryQueryResult<T>>;
  limit?: (count: number) => Promise<HistoryQueryResult<T>>;
}

/**
 * Fetches all matching history rows across PostgREST pages so in-memory search
 * and pagination operate on the complete dataset rather than a 500-row cap.
 *
 * @param buildQuery - Factory returning a fresh ordered Supabase query builder.
 * @returns Combined rows or the first database error encountered.
 * @example
 * const { data, error } = await fetchAllHistoryRows(() => supabase.from("stock_lots").select("*"));
 */
const fetchAllHistoryRows = async <T = Record<string, unknown>>(
  buildQuery: () => unknown,
): Promise<HistoryQueryResult<T>> => {
  const firstQuery = buildQuery() as HistoryQueryBuilder<T>;

  if (typeof firstQuery.range === "function") {
    const allRows: T[] = [];
    let pageOffset = 0;

    while (pageOffset < MAX_HISTORY_ROWS) {
      const pageQuery = (pageOffset === 0 ? firstQuery : buildQuery()) as HistoryQueryBuilder<T>;
      const { data, error } = await pageQuery.range!(
        pageOffset,
        pageOffset + DB_HISTORY_PAGE_SIZE - 1,
      );
      if (error) {
        return { data: null, error };
      }
      const chunk = Array.isArray(data) ? data : [];
      allRows.push(...chunk);
      if (chunk.length < DB_HISTORY_PAGE_SIZE) {
        break;
      }
      pageOffset += DB_HISTORY_PAGE_SIZE;
    }

    return { data: allRows, error: null };
  }

  if (typeof firstQuery.limit === "function") {
    return firstQuery.limit(MAX_HISTORY_ROWS);
  }

  return await (firstQuery as unknown as Promise<HistoryQueryResult<T>>);
};

export const registerInsightTools = (server: unknown) => {
  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "get_consumption_history",
    {
      title: "Get Consumption History",
      description: "Histórico de consumo de um produto (ou todos) nos últimos N dias",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        produto: z.string().optional().describe("Alias legado de busca por nome do produto"),
        dias: z.number().int().min(1).max(365).default(30),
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

      const dias = Number((args as { dias?: number }).dias ?? 30);
      const threshold = new Date();
      threshold.setDate(threshold.getDate() - dias);
      const thresholdISO = threshold.toISOString();

      const produtoFilter = (args as { produto?: string }).produto;
      const { data, error } = await fetchAllHistoryRows(() => {
        let query = supabase
          .from("stock_movements")
          .select("criado_em, quantidade, tipo, stock_items!stock_movements_stock_item_id_fkey!inner(nome, unidade, group_id)")
          .eq("stock_items.group_id", groupId)
          .in("tipo", ["consumo", "saida", "consumo_auto"])
          .gte("criado_em", thresholdISO)
          .order("criado_em", { ascending: false });

        if (produtoFilter) {
          query = query.ilike("stock_items.nome", `%${produtoFilter}%`);
        }

        return query;
      });
      if (error) {
        return mcpDatabaseErrorResult(
          "get_consumption_history",
          "Falha ao carregar histórico de consumo.",
          error,
        );
      }

      const formatted = (data || []).map((d) => ({
        data: d.criado_em,
        nome: (d.stock_items as unknown as Record<string, unknown>).nome as string,
        unidade: (d.stock_items as unknown as Record<string, unknown>).unidade as string,
        quantidade: d.quantidade as number,
        tipo: d.tipo as string,
      }));

      const typedArgs = args as {
        search?: string;
        limit?: number;
        offset?: number;
        compact?: boolean;
      };
      const filtered = formatted.filter((row) => matchesSearchQuery(typedArgs.search, row.nome));
      const paged = paginateItems(filtered, typedArgs.limit, typedArgs.offset);
      const isCompact = typedArgs.compact !== false;
      const items = isCompact
        ? paged.items.map((row) => ({
            data: row.data,
            nome: row.nome,
            unidade: row.unidade,
            quantidade: row.quantidade,
          }))
        : paged.items;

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
    "get_spending_summary",
    {
      title: "Get Spending Summary",
      description: "Resumo de gastos em um período",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        de: z.string(),
        ate: z.string(),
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

      const { data, error } = await supabase
        .from("stock_lots")
        .select("custo_total, stock_items!inner(categoria, group_id)")
        .eq("stock_items.group_id", groupId)
        .gte("data_compra", (args as { de: string }).de)
        .lte("data_compra", (args as { ate: string }).ate);

      if (error) {
        return mcpDatabaseErrorResult(
          "get_spending_summary",
          "Falha ao carregar resumo de gastos.",
          error,
        );
      }

      const de = (args as { de: string }).de;
      const ate = (args as { ate: string }).ate;
      const nonStockItems = await fetchClosedNonStockPurchasedItems(supabase, groupId, de, ate);

      const porCategoria = (data || []).reduce(
        (acc: Record<string, { total_gasto: number; num_compras: number }>, row: unknown) => {
          const cat =
            ((row as Record<string, unknown>).stock_items as Record<string, string>)?.categoria ||
            "Outros";
          if (!acc[cat]) {
            acc[cat] = { total_gasto: 0, num_compras: 0 };
          }
          acc[cat].total_gasto = Number(
            (acc[cat].total_gasto + (Number((row as Record<string, number>).custo_total) || 0)).toFixed(2),
          );
          acc[cat].num_compras += 1;
          return acc;
        },
        {},
      );

      for (const item of nonStockItems) {
        const dest = inferPurchaseDestination(item.categoria, item.destino_estoque);
        const cat =
          item.categoria?.trim() || (dest === "freezer" ? "Congelados" : "Adega");
        const cost = Number(item.preco_total ?? item.preco ?? 0);
        if (!porCategoria[cat]) {
          porCategoria[cat] = { total_gasto: 0, num_compras: 0 };
        }
        porCategoria[cat].total_gasto = Number((porCategoria[cat].total_gasto + cost).toFixed(2));
        porCategoria[cat].num_compras += 1;
      }

      const totalGeral = Number(
        Object.values(porCategoria)
          .reduce((sum, entry) => sum + entry.total_gasto, 0)
          .toFixed(2),
      );
      const totalCompras = Object.values(porCategoria).reduce(
        (sum, entry) => sum + entry.num_compras,
        0,
      );

      return mcpJsonResult({
        moeda: "BRL",
        periodo: { de, ate },
        total_geral: totalGeral,
        total_compras: totalCompras,
        por_categoria: porCategoria,
      });
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "get_price_trend",
    {
      title: "Get Price Trend",
      description: "Tendência de preço de um produto nas cotações Tenda",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        produto: z.string().min(1),
        dias: z.number().int().min(1).max(365).default(30),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractContext(extra);
      const { supabase } = context;

      const threshold = new Date();
      threshold.setDate(threshold.getDate() - (args as { dias: number }).dias);

      const { data, error } = await supabase
        .from("store_price_history")
        .select("data_cotacao, preco, loja, filial_nome, filial_id")
        .ilike("produto_nome", `%${(args as { produto?: string }).produto}%`)
        .gte("data_cotacao", threshold.toISOString())
        .order("data_cotacao", { ascending: false })
        .limit(30);

      if (error) {
        return mcpDatabaseErrorResult(
          "get_price_trend",
          "Falha ao consultar tendência de preços.",
          error,
        );
      }
      return mcpJsonResult(data || []);
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "get_purchase_history",
    {
      title: "Get Purchase History",
      description: "Histórico de compras e entradas de lotes de produtos no estoque por período",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        produto: z
          .string()
          .optional()
          .describe("Filtro por nome do produto (busca parcial case-insensitive)"),
        dias: z
          .number()
          .int()
          .min(1)
          .max(365)
          .default(90)
          .describe("Número de dias para buscar compras passadas (padrão 90)"),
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

      const dias = Number((args as { dias?: number }).dias ?? 90);
      const threshold = new Date();
      threshold.setDate(threshold.getDate() - dias);
      const thresholdDate = threshold.toISOString().slice(0, 10);

      const produto = (args as { produto?: string }).produto?.trim();
      const { data, error } = await fetchAllHistoryRows(() => {
        let query = supabase
          .from("stock_lots")
          .select(`
          id,
          data_compra,
          quantidade_inicial,
          quantidade_restante,
          unidade,
          custo_unitario,
          custo_total,
          data_validade,
          stock_items!inner(id, nome, categoria, group_id)
        `)
          .eq("stock_items.group_id", groupId)
          .gte("data_compra", thresholdDate);

        if (produto) {
          query = query.ilike("stock_items.nome", `%${produto}%`);
        }

        return query.order("data_compra", { ascending: false });
      });
      if (error) {
        return mcpDatabaseErrorResult(
          "get_purchase_history",
          "Falha ao carregar histórico de compras.",
          error,
        );
      }

      type LotRecord = {
        id: string;
        data_compra: string | null;
        quantidade_inicial: number | null;
        quantidade_restante: number | null;
        unidade: string | null;
        custo_unitario: number | null;
        custo_total: number | null;
        data_validade: string | null;
        stock_items:
          | { id: string; nome: string; categoria?: string; group_id: string }
          | { id: string; nome: string; categoria?: string; group_id: string }[];
      };

      const lots = (data || []) as unknown as LotRecord[];
      const nonStockItems = await fetchClosedNonStockPurchasedItems(
        supabase,
        groupId,
        thresholdDate,
        undefined,
        produto,
      );

      const formattedLots = lots.map((lot) => {
        const itemObj = Array.isArray(lot.stock_items) ? lot.stock_items[0] : lot.stock_items;
        return {
          nome: itemObj?.nome ?? "Item desconhecido",
          categoria: itemObj?.categoria ?? null,
          destino: "stock" as PurchaseDestination,
          data_compra: lot.data_compra,
          quantidade_inicial: lot.quantidade_inicial,
          quantidade_restante: lot.quantidade_restante,
          unidade: lot.unidade,
          custo_unitario: lot.custo_unitario,
          custo_total: lot.custo_total,
          data_validade: lot.data_validade,
        };
      });

      const formattedNonStock = nonStockItems.map((item) => {
        const parent = Array.isArray(item.shopping_lists)
          ? item.shopping_lists[0]
          : item.shopping_lists;
        const purchaseDate = (
          parent?.closed_purchase_date ??
          parent?.finalizada_em ??
          ""
        ).slice(0, 10) || null;
        const destino = inferPurchaseDestination(item.categoria, item.destino_estoque);
        const totalCost =
          item.preco_total !== undefined && item.preco_total !== null
            ? Number(item.preco_total)
            : item.preco !== undefined && item.preco !== null
              ? Number(item.preco)
              : null;
        return {
          nome: item.nome,
          categoria: item.categoria ?? (destino === "freezer" ? "Congelados" : "Adega"),
          destino,
          data_compra: purchaseDate,
          quantidade_inicial: item.quantidade_num ?? null,
          quantidade_restante: null,
          unidade: item.unidade ?? null,
          custo_unitario: item.preco_unitario ?? null,
          custo_total: totalCost,
          data_validade: item.data_validade ?? null,
        };
      });

      const formatted = [...formattedLots, ...formattedNonStock].sort((a, b) =>
        (b.data_compra ?? "").localeCompare(a.data_compra ?? ""),
      );

      const typedArgs = args as {
        search?: string;
        limit?: number;
        offset?: number;
        compact?: boolean;
      };
      const filtered = formatted.filter((lot) =>
        matchesSearchQuery(typedArgs.search, lot.nome, lot.categoria),
      );
      const paged = paginateItems(filtered, typedArgs.limit, typedArgs.offset);
      const isCompact = typedArgs.compact !== false;
      const items = isCompact
        ? paged.items.map((lot) => ({
            nome: lot.nome,
            data_compra: lot.data_compra,
            quantidade_inicial: lot.quantidade_inicial,
            unidade: lot.unidade,
            custo_total: lot.custo_total,
          }))
        : paged.items.map((lot) => ({
            nome: lot.nome,
            destino: lot.destino,
            data_compra: lot.data_compra,
            quantidade_inicial: lot.quantidade_inicial,
            quantidade_restante: lot.quantidade_restante,
            unidade: lot.unidade,
            custo_unitario: lot.custo_unitario,
            custo_total: lot.custo_total,
            data_validade: lot.data_validade,
          }));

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
    "get_stock_as_of",
    {
      title: "Get Stock Snapshot As Of Date (Time-Travel)",
      description:
        "Reconstrói o estado temporal do estoque (quantidades e valor financeiro estimado) em uma data/hora específica no passado a partir do livro-razão imutável (stock_movements)",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        as_of: z
          .string()
          .min(10)
          .describe("Data ou timestamp ISO-8601 do corte temporal (ex: '2026-10-15' ou '2026-10-15T23:59:59Z')"),
        produto: z
          .string()
          .optional()
          .describe("Filtro opcional por nome do produto (busca parcial case-insensitive)"),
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
      const { groupId, groupName } = groupResolution;

      const rawAsOf = String((args as { as_of?: string }).as_of ?? "").trim();
      const normalizedAsOf = /^\d{4}-\d{2}-\d{2}$/.test(rawAsOf)
        ? `${rawAsOf}T23:59:59.999Z`
        : rawAsOf;
      const parsedDate = new Date(normalizedAsOf);
      if (Number.isNaN(parsedDate.getTime())) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Parâmetro 'as_of' inválido. Informe uma data ISO-8601 válida (ex: '2026-10-15' ou '2026-10-15T18:30:00Z').",
        );
      }

      const asOfIso = parsedDate.toISOString();
      const produto = (args as { produto?: string }).produto?.trim() || null;

      type AsOfRow = {
        stock_item_id: string;
        nome: string;
        categoria: string;
        unidade: string;
        quantidade_as_of: number;
        custo_unitario_medio_ref: number;
        valor_estimado_as_of: number;
        ultimo_movimento_em: string | null;
        total_movimentos: number;
      };

      const supabaseWithRpc = supabase as unknown as {
        rpc?: (
          fn: string,
          params: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { message?: string; code?: string } | null }>;
      };

      if (typeof supabaseWithRpc.rpc === "function") {
        const { data: rpcData, error: rpcError } = await supabaseWithRpc.rpc(
          "rpc_get_stock_as_of",
          {
            p_group_id: groupId,
            p_as_of: asOfIso,
            p_product_search: produto,
          },
        );

        if (!rpcError && Array.isArray(rpcData)) {
          const rows = (rpcData as AsOfRow[]).map((row) => ({
            stock_item_id: row.stock_item_id,
            nome: row.nome,
            categoria: row.categoria,
            unidade: row.unidade,
            quantidade_as_of: Number(row.quantidade_as_of ?? 0),
            custo_unitario_medio_ref: Number(row.custo_unitario_medio_ref ?? 0),
            valor_estimado_as_of: Number(row.valor_estimado_as_of ?? 0),
            ultimo_movimento_em: row.ultimo_movimento_em,
            total_movimentos: Number(row.total_movimentos ?? 0),
          }));

          const typedArgs = args as {
            search?: string;
            limit?: number;
            offset?: number;
            compact?: boolean;
          };
          const filteredRows = rows.filter((row) =>
            matchesSearchQuery(typedArgs.search, row.nome, row.categoria),
          );
          const paged = paginateItems(filteredRows, typedArgs.limit, typedArgs.offset);
          const isCompact = typedArgs.compact !== false;
          const itens = isCompact
            ? paged.items.map((row) => ({
                stock_item_id: row.stock_item_id,
                nome: row.nome,
                unidade: row.unidade,
                quantidade_as_of: row.quantidade_as_of,
                valor_estimado_as_of: row.valor_estimado_as_of,
              }))
            : paged.items;

          return mcpJsonResult({
            as_of: asOfIso,
            group_id: groupId,
            group_name: groupName ?? null,
            total_itens: filteredRows.length,
            valor_total_estimado: Number(
              filteredRows.reduce((acc, r) => acc + r.valor_estimado_as_of, 0).toFixed(2),
            ),
            total: paged.total,
            limit: paged.limit,
            offset: paged.offset,
            has_more: paged.has_more,
            itens,
          });
        }

        if (rpcError && rpcError.code !== "PGRST202" && rpcError.code !== "42883") {
          return mcpDatabaseErrorResult(
            "get_stock_as_of.rpc",
            "Falha ao consultar snapshot temporal do estoque.",
            rpcError,
          );
        }
      }

      let query = supabase
        .from("stock_movements")
        .select(
          "id, stock_item_id, item_id, tipo, quantidade, custo_unitario_ref, criado_em, stock_items!stock_movements_stock_item_id_fkey!inner(id, nome, categoria, unidade, group_id)",
        )
        .eq("stock_items.group_id", groupId)
        .lte("criado_em", asOfIso)
        .order("criado_em", { ascending: true })
        .limit(1000);

      if (produto) {
        query = query.ilike("stock_items.nome", `%${produto}%`);
      }

      const { data, error } = await query;
      if (error) {
        return mcpDatabaseErrorResult(
          "get_stock_as_of.fallback",
          "Falha ao reconstruir snapshot temporal do estoque.",
          error,
        );
      }

      type MovementJoinRow = {
        id: string;
        stock_item_id?: string | null;
        item_id?: string | null;
        tipo: string;
        quantidade: number | null;
        custo_unitario_ref?: number | null;
        criado_em: string;
        stock_items:
          | { id: string; nome: string; categoria?: string; unidade?: string; group_id: string }
          | { id: string; nome: string; categoria?: string; unidade?: string; group_id: string }[];
      };

      type Aggregator = {
        stock_item_id: string;
        nome: string;
        categoria: string;
        unidade: string;
        qty: number;
        costSum: number;
        costCount: number;
        lastMovementAt: string | null;
        totalMovements: number;
      };

      const byItem = new Map<string, Aggregator>();
      const rows = (data || []) as unknown as MovementJoinRow[];

      for (const mv of rows) {
        const itemObj = Array.isArray(mv.stock_items) ? mv.stock_items[0] : mv.stock_items;
        const itemId = mv.stock_item_id ?? mv.item_id ?? itemObj?.id;
        if (!itemId) continue;

        const existing = byItem.get(itemId) ?? {
          stock_item_id: itemId,
          nome: itemObj?.nome ?? "Item desconhecido",
          categoria: itemObj?.categoria ?? "Outros",
          unidade: itemObj?.unidade ?? "Un",
          qty: 0,
          costSum: 0,
          costCount: 0,
          lastMovementAt: null,
          totalMovements: 0,
        };

        const qty = Number(mv.quantidade ?? 0);
        if (mv.tipo === "ajuste") {
          existing.qty = qty;
        } else if (mv.tipo === "entrada" || mv.tipo === "estoque_inicial") {
          existing.qty += qty;
        } else if (mv.tipo === "saida" || mv.tipo === "consumo" || mv.tipo === "consumo_auto") {
          existing.qty -= qty;
        }

        const unitCost = Number(mv.custo_unitario_ref ?? 0);
        if (Number.isFinite(unitCost) && unitCost > 0) {
          existing.costSum += unitCost;
          existing.costCount += 1;
        }

        if (!existing.lastMovementAt || mv.criado_em > existing.lastMovementAt) {
          existing.lastMovementAt = mv.criado_em;
        }
        existing.totalMovements += 1;
        byItem.set(itemId, existing);
      }

      const snapshotItems: AsOfRow[] = Array.from(byItem.values())
        .map((agg) => {
          const clampedQty = Math.max(0, Number(agg.qty.toFixed(4)));
          const avgCost =
            agg.costCount > 0 ? Number((agg.costSum / agg.costCount).toFixed(2)) : 0;
          return {
            stock_item_id: agg.stock_item_id,
            nome: agg.nome,
            categoria: agg.categoria,
            unidade: agg.unidade,
            quantidade_as_of: clampedQty,
            custo_unitario_medio_ref: avgCost,
            valor_estimado_as_of: Number((clampedQty * avgCost).toFixed(2)),
            ultimo_movimento_em: agg.lastMovementAt,
            total_movimentos: agg.totalMovements,
          };
        })
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

      const typedArgs = args as {
        search?: string;
        limit?: number;
        offset?: number;
        compact?: boolean;
      };
      const filteredSnapshot = snapshotItems.filter((row) =>
        matchesSearchQuery(typedArgs.search, row.nome, row.categoria),
      );
      const paged = paginateItems(filteredSnapshot, typedArgs.limit, typedArgs.offset);
      const isCompact = typedArgs.compact !== false;
      const itens = isCompact
        ? paged.items.map((row) => ({
            stock_item_id: row.stock_item_id,
            nome: row.nome,
            unidade: row.unidade,
            quantidade_as_of: row.quantidade_as_of,
            valor_estimado_as_of: row.valor_estimado_as_of,
          }))
        : paged.items;

      return mcpJsonResult({
        as_of: asOfIso,
        group_id: groupId,
        group_name: groupName ?? null,
        total_itens: filteredSnapshot.length,
        valor_total_estimado: Number(
          filteredSnapshot.reduce((acc, r) => acc + r.valor_estimado_as_of, 0).toFixed(2),
        ),
        total: paged.total,
        limit: paged.limit,
        offset: paged.offset,
        has_more: paged.has_more,
        itens,
      });
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "get_shopping_history",
    {
      title: "Get Shopping History",
      description:
        "Lista compras já finalizadas (listas fechadas) com seus itens, IDs de item para ajuste retroativo e trilha de auditoria (atualizado_em, updated_by, updated_by_name).",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        dias: z
          .number()
          .int()
          .min(1)
          .max(3650)
          .default(90)
          .describe("Janela em dias para consultar compras finalizadas (padrão 90)"),
        include_unbought: z
          .boolean()
          .default(false)
          .describe("Se true, inclui também itens não comprados das listas fechadas"),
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
      const { groupId, groupName } = groupResolution;

      const typedArgs = args as {
        dias?: number;
        include_unbought?: boolean;
        search?: string;
        limit?: number;
        offset?: number;
        compact?: boolean;
      };

      const dias = Number(typedArgs.dias ?? 90);
      const threshold = new Date();
      threshold.setDate(threshold.getDate() - dias);
      const thresholdIso = threshold.toISOString();

      const selectWithAudit =
        "id, ativa, finalizada_em, closed_purchase_date, total, group_id, updated_by, atualizado_em, items(id, nome, quantidade, quantidade_num, unidade, categoria, comprado, preco, preco_unitario, preco_total, desconto, destino_estoque, atualizado_em, updated_by)";
      const selectWithAuditLegacy =
        "id, ativa, finalizada_em, closed_purchase_date, total, group_id, updated_by, atualizado_em, items(id, nome, quantidade, quantidade_num, unidade, categoria, comprado, preco, preco_unitario, preco_total, atualizado_em, updated_by)";
      const selectBase =
        "id, ativa, finalizada_em, closed_purchase_date, total, group_id, items(id, nome, quantidade, quantidade_num, unidade, categoria, comprado, preco, preco_unitario, preco_total)";

      type HistoryItemRow = {
        id: string;
        nome: string;
        quantidade: string;
        quantidade_num?: number | null;
        unidade?: string | null;
        categoria: string;
        comprado: boolean;
        preco?: number | null;
        preco_unitario?: number | null;
        preco_total?: number | null;
        desconto?: number | null;
        destino_estoque?: PurchaseDestination | null;
        atualizado_em?: string | null;
        updated_by?: string | null;
      };

      type HistoryListRow = {
        id: string;
        ativa: boolean;
        finalizada_em: string | null;
        closed_purchase_date: string | null;
        total: number | null;
        group_id: string;
        atualizado_em?: string | null;
        updated_by?: string | null;
        items?: HistoryItemRow[];
      };

      const executeHistoryQuery = async (selectExpr: string) => {
        return supabase
          .from("shopping_lists")
          .select(selectExpr)
          .eq("group_id", groupId)
          .eq("ativa", false)
          .order("finalizada_em", { ascending: false })
          .limit(200);
      };

      let { data, error } = await executeHistoryQuery(selectWithAudit);
      if (error && isMissingDestinationOrDiscountError(error)) {
        const legacyAuditRes = await executeHistoryQuery(selectWithAuditLegacy);
        data = legacyAuditRes.data;
        error = legacyAuditRes.error;
      }
      if (error && isMissingAuditColumnError(error)) {
        const fallbackRes = await executeHistoryQuery(selectBase);
        data = fallbackRes.data;
        error = fallbackRes.error;
      }

      if (error) {
        return mcpDatabaseErrorResult(
          "get_shopping_history",
          "Falha ao carregar histórico de compras fechadas.",
          error,
        );
      }

      const includeUnbought = Boolean(typedArgs.include_unbought);
      const rawLists = (Array.isArray(data) ? data : []) as unknown as HistoryListRow[];

      const withinWindow = rawLists.filter((list) => {
        const refDate = list.finalizada_em ?? list.closed_purchase_date;
        if (!refDate) return true;
        return refDate >= thresholdIso.slice(0, 10);
      });

      const auditIds: Array<string | null | undefined> = [];
      for (const list of withinWindow) {
        auditIds.push(list.updated_by);
        for (const item of list.items ?? []) {
          auditIds.push(item.updated_by);
        }
      }
      const profileNames = await loadMcpProfileNamesByIds(supabase, auditIds);

      const formattedLists = withinWindow.map((list) => {
        const visibleItems = (list.items ?? []).filter((item) =>
          includeUnbought ? true : Boolean(item.comprado),
        );
        return {
          list_id: list.id,
          closed_purchase_date: list.closed_purchase_date ?? null,
          finalizada_em: list.finalizada_em ?? null,
          total: list.total !== null && list.total !== undefined ? Number(list.total) : null,
          atualizado_em: list.atualizado_em ?? null,
          updated_by: list.updated_by ?? null,
          updated_by_name: list.updated_by ? (profileNames.get(list.updated_by) ?? null) : null,
          items: visibleItems.map((item) => ({
            item_id: item.id,
            nome: item.nome,
            quantidade: item.quantidade,
            quantidade_num: item.quantidade_num ?? null,
            unidade: item.unidade ?? null,
            categoria: item.categoria,
            comprado: Boolean(item.comprado),
            preco: item.preco ?? null,
            preco_unitario: item.preco_unitario ?? null,
            preco_total: item.preco_total ?? item.preco ?? null,
            desconto: Number(item.desconto ?? 0),
            destino_estoque: inferPurchaseDestination(item.categoria, item.destino_estoque),
            atualizado_em: item.atualizado_em ?? null,
            updated_by: item.updated_by ?? null,
            updated_by_name: item.updated_by
              ? (profileNames.get(item.updated_by) ?? null)
              : null,
          })),
        };
      });

      const filteredLists = formattedLists.filter((list) => {
        if (!typedArgs.search?.trim()) return true;
        return (
          matchesSearchQuery(
            typedArgs.search,
            list.closed_purchase_date,
            list.updated_by_name,
          ) ||
          list.items.some((item) =>
            matchesSearchQuery(typedArgs.search, item.nome, item.categoria, item.updated_by_name),
          )
        );
      });

      const paged = paginateItems(filteredLists, typedArgs.limit, typedArgs.offset);
      const isCompact = typedArgs.compact !== false;
      const lists = isCompact
        ? paged.items.map((list) => ({
            list_id: list.list_id,
            closed_purchase_date: list.closed_purchase_date,
            finalizada_em: list.finalizada_em,
            total: list.total,
            atualizado_em: list.atualizado_em,
            updated_by: list.updated_by,
            updated_by_name: list.updated_by_name,
            items_count: list.items.length,
            items: list.items.map((item) => ({
              item_id: item.item_id,
              nome: item.nome,
              quantidade: item.quantidade,
              preco_total: item.preco_total,
              desconto: item.desconto,
              destino_estoque: item.destino_estoque,
              atualizado_em: item.atualizado_em,
              updated_by: item.updated_by,
              updated_by_name: item.updated_by_name,
            })),
          }))
        : paged.items;

      return mcpJsonResult({
        group_id: groupId,
        group_name: groupName ?? null,
        total: paged.total,
        limit: paged.limit,
        offset: paged.offset,
        has_more: paged.has_more,
        lists,
      });
    },
  );
};
