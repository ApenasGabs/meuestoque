import { z } from "zod";
import handleSupercookProxy from "../../../api/supercook";
import {
  buildStockIngredientInputs,
  type RecipeProvider,
  type StockIngredientSourceItem,
} from "../../services/recipeProvider";
import { SuperCookRecipeProvider } from "../../services/supercookRecipeProvider";
import { type AuthenticatedContext } from "../auth";
import { extractContext } from "../context";
import { GROUP_ID_DESCRIPTION } from "../pagination";
import { fetchUserExpiryAlertPreferences } from "../preferences";
import {
  mcpDatabaseErrorResult,
  mcpErrorResult,
  mcpJsonResult,
  resolveGroupOrError,
} from "../responses";

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
} as const;

interface McpServerLike {
  registerTool: (name: string, config: unknown, handler: unknown) => void;
}

export interface RegisterRecipeToolsOptions {
  recipeProvider?: RecipeProvider;
}

interface StockQueryRow {
  id?: string;
  nome?: string | null;
  quantidade?: number | string | null;
  categoria?: string | null;
  archived_at?: string | null;
  data_validade?: string | null;
  data_validade_alerta?: string | null;
  validade_nao_aplica?: boolean | null;
  product_catalog?:
    | { produto_base?: string | null }
    | Array<{ produto_base?: string | null }>
    | null;
}

interface FreezerQueryRow {
  id?: string;
  nome?: string | null;
  quantidade?: number | string | null;
  status?: string | null;
  validade_congelado?: string | null;
  limite_consumo_descongelado?: string | null;
}

const isMissingColumnOrRelationError = (error: unknown, identifiers: readonly string[]): boolean => {
  if (!error || typeof error !== "object") return false;
  const errObj = error as { code?: string; message?: string };
  const code = errObj.code ?? "";
  const message = (errObj.message ?? "").toLowerCase();
  const isSchemaError =
    code === "42703" ||
    code === "42P01" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    code === "PGRST200" ||
    message.includes("does not exist") ||
    message.includes("schema cache") ||
    message.includes("relationship");
  if (!isSchemaError) return false;
  return identifiers.some((id) => message.includes(id.toLowerCase()));
};

const createInProcessSupercookFetch = (): typeof fetch => {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const normalizedUrl = rawUrl.startsWith("http")
      ? rawUrl
      : `http://localhost${rawUrl.startsWith("/") ? "" : "/"}${rawUrl}`;
    const proxyRequest = new Request(normalizedUrl, init);
    return handleSupercookProxy(proxyRequest);
  };
};

let defaultProviderInstance: RecipeProvider | null = null;

const getDefaultRecipeProvider = (): RecipeProvider => {
  if (!defaultProviderInstance) {
    defaultProviderInstance = new SuperCookRecipeProvider({
      baseUrl: "/api/supercook",
      fetchImpl: createInProcessSupercookFetch(),
    });
  }
  return defaultProviderInstance;
};

const extractProdutoBaseFromStockRow = (row: StockQueryRow): string | null => {
  const catalog = Array.isArray(row.product_catalog)
    ? row.product_catalog[0]
    : row.product_catalog;
  const base = catalog?.produto_base;
  return typeof base === "string" && base.trim() ? base.trim() : null;
};

const fetchActiveStockIngredients = async (
  supabase: AuthenticatedContext["supabase"],
  groupId: string,
): Promise<{ items: StockIngredientSourceItem[]; error: { message?: string; code?: string } | null }> => {
  const runStockQuery = async (withArchived: boolean, withCatalog: boolean) => {
    const fields = [
      "id",
      "nome",
      "quantidade",
      "categoria",
      "data_validade",
      "data_validade_alerta",
      "validade_nao_aplica",
      ...(withArchived ? ["archived_at"] : []),
      ...(withCatalog ? ["product_catalog(produto_base)"] : []),
    ].join(", ");

    let query = supabase
      .from("stock_items")
      .select(fields)
      .eq("group_id", groupId)
      .gt("quantidade", 0);

    if (withArchived && typeof (query as { is?: unknown }).is === "function") {
      query = query.is("archived_at", null);
    }

    return await query;
  };

  let withArchived = true;
  let withCatalog = true;
  let res = await runStockQuery(withArchived, withCatalog);

  if (res.error && isMissingColumnOrRelationError(res.error, ["product_catalog", "produto_base"])) {
    withCatalog = false;
    res = await runStockQuery(withArchived, withCatalog);
  }
  if (res.error && isMissingColumnOrRelationError(res.error, ["archived_at"])) {
    withArchived = false;
    res = await runStockQuery(withArchived, withCatalog);
  }

  if (res.error) {
    return { items: [], error: res.error };
  }

  const rows = (Array.isArray(res.data) ? res.data : []) as StockQueryRow[];
  const stockItems: StockIngredientSourceItem[] = rows
    .filter((row) => typeof row.nome === "string" && row.nome.trim().length > 0)
    .map((row) => ({
      id: row.id,
      nome: String(row.nome).trim(),
      produto_base: extractProdutoBaseFromStockRow(row),
      categoria: typeof row.categoria === "string" ? row.categoria.trim() : null,
      quantidade: Number(row.quantidade ?? 0),
      archived_at: row.archived_at ?? null,
      data_validade: row.data_validade ?? null,
      data_validade_alerta: row.data_validade_alerta ?? null,
      validade_nao_aplica: row.validade_nao_aplica ?? false,
      source: "stock",
    }));

  return { items: stockItems, error: null };
};

const fetchActiveFreezerIngredients = async (
  supabase: AuthenticatedContext["supabase"],
  groupId: string,
): Promise<StockIngredientSourceItem[]> => {
  try {
    let query = supabase
      .from("freezer_items")
      .select("id, nome, quantidade, status, validade_congelado, limite_consumo_descongelado")
      .eq("group_id", groupId)
      .gt("quantidade", 0);

    if (typeof (query as { in?: unknown }).in === "function") {
      query = query.in("status", ["congelado", "descongelando", "pronto"]);
    }

    const { data, error } = await query;
    if (error || !Array.isArray(data)) {
      return [];
    }

    return (data as FreezerQueryRow[])
      .filter((row) => typeof row.nome === "string" && row.nome.trim().length > 0)
      .map((row) => ({
        id: row.id,
        nome: String(row.nome).trim(),
        produto_base: null,
        quantidade: Number(row.quantidade ?? 0),
        status: row.status ?? "congelado",
        validade_congelado: row.validade_congelado ?? null,
        limite_consumo_descongelado: row.limite_consumo_descongelado ?? null,
        source: "freezer",
      }));
  } catch {
    return [];
  }
};

/**
 * Registra as tools MCP de recomendação de receitas a partir do estoque ativo.
 *
 * @param server - Instância compatível com `registerTool`
 * @param options - Opções de injeção de dependência (ex: `recipeProvider` em testes)
 */
export const registerRecipeTools = (
  server: unknown,
  options: RegisterRecipeToolsOptions = {},
): void => {
  const provider = options.recipeProvider ?? getDefaultRecipeProvider();

  (server as McpServerLike).registerTool(
    "suggest_recipes_from_stock",
    {
      title: "Suggest Recipes From Stock",
      description:
        "Sugere receitas compatíveis com os itens disponíveis em stock_items e freezer_items (quantidade > 0), priorizando ingredientes próximos do vencimento quando solicitado.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        mode: z
          .enum(["all", "ready", "missing_one"])
          .default("all")
          .describe(
            "Filtro de compatibilidade: 'all' (todas), 'ready' (posso fazer agora, 0 faltantes) ou 'missing_one' (falta 1 ingrediente).",
          ),
        prioritize_expiring: z
          .boolean()
          .default(true)
          .describe(
            "Se true (padrão), prioriza receitas que aproveitam ingredientes próximos da validade.",
          ),
        query: z
          .string()
          .optional()
          .describe("Palavra-chave opcional para filtrar receitas (ex: 'frango', 'bolo')."),
        meal: z
          .string()
          .optional()
          .describe("Filtro opcional de refeição/categoria (ex: 'almoço', 'sobremesa')."),
        diet: z
          .string()
          .optional()
          .describe("Filtro opcional de dieta (ex: 'sem glúten', 'vegetariana')."),
        video_only: z
          .boolean()
          .default(false)
          .describe("Se true, retorna apenas receitas com vídeo."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(30)
          .default(10)
          .describe("Máximo de receitas retornadas (padrão 10, máximo 30)."),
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
        mode?: "all" | "ready" | "missing_one";
        prioritize_expiring?: boolean;
        query?: string;
        meal?: string;
        diet?: string;
        video_only?: boolean;
        limit?: number;
      };

      const [alertWindow, stockResult, freezerItems] = await Promise.all([
        fetchUserExpiryAlertPreferences(context),
        fetchActiveStockIngredients(supabase, groupId),
        fetchActiveFreezerIngredients(supabase, groupId),
      ]);

      if (stockResult.error) {
        return mcpDatabaseErrorResult(
          "suggest_recipes_from_stock",
          "Erro ao consultar estoque para sugerir receitas.",
          stockResult.error,
        );
      }

      const ingredients = buildStockIngredientInputs(
        [...stockResult.items, ...freezerItems],
        { alertWindow },
      );

      if (ingredients.length === 0) {
        return mcpJsonResult({
          group_id: groupId,
          provider: provider.providerName,
          total_ingredients: 0,
          normalized_ingredients: [],
          expiring_ingredients: [],
          total_available_now: 0,
          total_possibilities: 0,
          returned: 0,
          recipes: [],
          message:
            "Nenhum item ativo com quantidade > 0 no estoque ou freezer para sugerir receitas.",
        });
      }

      try {
        const searchResult = await provider.searchRecipes(ingredients, {
          mode: typedArgs.mode ?? "all",
          prioritizeExpiring: typedArgs.prioritize_expiring ?? true,
          query: typedArgs.query,
          meal: typedArgs.meal,
          diet: typedArgs.diet,
          videoOnly: Boolean(typedArgs.video_only),
          limit: typedArgs.limit ?? 10,
        });

        return mcpJsonResult({
          group_id: groupId,
          provider: searchResult.provider,
          total_ingredients: ingredients.length,
          normalized_ingredients: searchResult.normalizedIngredients,
          expiring_ingredients: searchResult.expiringIngredients,
          total_available_now: searchResult.totalAvailableNow,
          total_possibilities: searchResult.totalPossibilities,
          returned: searchResult.recipes.length,
          recipes: searchResult.recipes.map((recipe) => ({
            id: recipe.id,
            title: recipe.title,
            domain: recipe.domain,
            used_ingredients: recipe.usedIngredients,
            missing_ingredients: recipe.missingIngredients,
            missing_count: recipe.missingCount,
            uses_expiring_ingredient: recipe.usesExpiringIngredient,
            has_video: recipe.hasVideo,
            image_url: recipe.imageUrl,
          })),
        });
      } catch (err: unknown) {
        const message =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : "Serviço de receitas temporariamente indisponível.";
        return mcpErrorResult("INTERNAL_ERROR", message);
      }
    },
  );
};
