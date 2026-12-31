import { z } from "zod";
import {
  ALCOHOLIC_BEVERAGE_TYPES,
  ALL_BEVERAGE_TYPES,
  BEVERAGE_CLASSIFICATION_LABELS,
  BEVERAGE_OPEN_URGENT_HOURS,
  BEVERAGE_PACKAGING_LABELS,
  BEVERAGE_STATUS_LABELS,
  BEVERAGE_STORAGE_LABELS,
  BEVERAGE_THERMAL_LABELS,
  BEVERAGE_TYPE_PRESETS,
  computeBeverageConsumption,
  computeBeverageSummary,
  computeOpenDeadlineIso,
  DEFAULT_BEVERAGE_DOSE_ML,
  formatVolumeMl,
  getBeverageAlert,
  getRemainingDosesInCurrentUnit,
  getTotalAvailableVolumeMl,
  getTotalRemainingDoses,
  isBeverageActive,
  NON_ALCOHOLIC_BEVERAGE_TYPES,
  parseBeverageIsoDate,
  type BeverageAlert,
  type BeverageAlertOptions,
  type BeverageClassification,
  type BeverageItem,
  type BeveragePackaging,
  type BeverageStatus,
  type BeverageStorageLocation,
  type BeverageThermalState,
  type BeverageType,
} from "../../domain/beverageRules";
import { type AuthenticatedContext } from "../auth";
import { logServerEvent } from "../../lib/serverLogger";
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
  resolveGroupOrError,
  type McpToolResult,
} from "../responses";

interface McpServerLike {
  registerTool: (name: string, config: unknown, handler: unknown) => void;
}

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
} as const;

const MISSING_BEVERAGE_TABLE_NOTICE =
  "Tabela public.beverage_items ainda não disponível no banco (migration 20261220_02_create_beverage_items.sql pendente).";

const isMissingBeverageTableError = (
  error: { code?: string; message?: string } | null | undefined,
): boolean => {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    (msg.includes("beverage_items") &&
      (msg.includes("schema cache") ||
        msg.includes("does not exist") ||
        msg.includes("could not find")))
  );
};

const handleBeverageDatabaseError = (
  logContext: string,
  safeMessage: string,
  error: unknown,
): McpToolResult => {
  const errObj =
    typeof error === "object" && error !== null
      ? (error as { code?: string; message?: string })
      : null;
  if (isMissingBeverageTableError(errObj)) {
    logServerEvent("warn", `mcp.${logContext}`, MISSING_BEVERAGE_TABLE_NOTICE, { error });
    return mcpErrorResult("DATABASE_ERROR", MISSING_BEVERAGE_TABLE_NOTICE);
  }
  return mcpDatabaseErrorResult(logContext, safeMessage, error);
};

interface BeverageItemRow {
  id: string;
  group_id: string;
  created_by: string | null;
  nome: string;
  marca: string | null;
  classificacao: BeverageClassification;
  tipo_bebida: BeverageType;
  teor_alcoolico: number | string | null;
  quantidade: number | string;
  volume_ml: number | string;
  volume_restante_ml: number | string;
  dose_padrao_ml: number | string;
  tipo_embalagem: BeveragePackaging;
  local_armazenamento: BeverageStorageLocation;
  estado_termico: BeverageThermalState;
  status: BeverageStatus;
  data_validade: string | null;
  validade_nao_aplica: boolean;
  data_abertura: string | null;
  dias_validade_aberta: number | null;
  limite_consumo_aberta: string | null;
  tags: string[] | null;
  observacoes: string | null;
  created_at: string;
  updated_at: string;
}

interface BeverageItemMcpView {
  id: string;
  group_id: string;
  nome: string;
  marca: string | null;
  classificacao: BeverageClassification;
  classificacao_label: string;
  tipo_bebida: BeverageType;
  tipo_bebida_label: string;
  teor_alcoolico: number | null;
  quantidade: number;
  volume_ml: number;
  volume_restante_ml: number;
  volume_total_disponivel_ml: number;
  volume_total_formatado: string;
  dose_padrao_ml: number;
  doses_restantes_unidade: number;
  doses_restantes_total: number;
  tipo_embalagem: BeveragePackaging;
  tipo_embalagem_label: string;
  local_armazenamento: BeverageStorageLocation;
  local_armazenamento_label: string;
  estado_termico: BeverageThermalState;
  estado_termico_label: string;
  status: BeverageStatus;
  status_label: string;
  data_validade: string | null;
  validade_nao_aplica: boolean;
  data_abertura: string | null;
  dias_validade_aberta: number | null;
  limite_consumo_aberta: string | null;
  tags: string[];
  observacoes: string | null;
  alerta: BeverageAlert;
}

const BEVERAGE_CLASSIFICATION_SCHEMA = z.enum(["alcoolica", "nao_alcoolica"]);

const BEVERAGE_TYPE_SCHEMA = z.enum(
  ALL_BEVERAGE_TYPES as [BeverageType, ...BeverageType[]],
);

const BEVERAGE_PACKAGING_SCHEMA = z.enum([
  "garrafa_vidro",
  "lata",
  "long_neck",
  "garrafa_pet",
  "caixa",
  "barril",
  "outro",
]);

const BEVERAGE_STORAGE_SCHEMA = z.enum([
  "adega",
  "geladeira",
  "porta_geladeira",
  "bar_armario",
  "cervejeira_freezer",
  "despensa",
  "outro",
]);

const BEVERAGE_THERMAL_SCHEMA = z.enum(["ambiente", "gelando", "gelada"]);

const BEVERAGE_STATUS_SCHEMA = z.enum(["fechada", "aberta", "consumida", "descartada"]);

const mapRowToBeverageItem = (row: BeverageItemRow): BeverageItem => ({
  id: row.id,
  group_id: row.group_id,
  created_by: row.created_by ?? null,
  nome: row.nome,
  marca: row.marca ?? null,
  classificacao: row.classificacao,
  tipo_bebida: row.tipo_bebida,
  teor_alcoolico:
    row.teor_alcoolico === null || row.teor_alcoolico === undefined
      ? null
      : Number(row.teor_alcoolico),
  quantidade: Number(row.quantidade),
  volume_ml: Number(row.volume_ml),
  volume_restante_ml: Number(row.volume_restante_ml),
  dose_padrao_ml: Number(row.dose_padrao_ml) || DEFAULT_BEVERAGE_DOSE_ML,
  tipo_embalagem: row.tipo_embalagem,
  local_armazenamento: row.local_armazenamento,
  estado_termico: row.estado_termico,
  status: row.status,
  data_validade: row.data_validade ?? null,
  validade_nao_aplica: Boolean(row.validade_nao_aplica),
  data_abertura: row.data_abertura ?? null,
  dias_validade_aberta:
    row.dias_validade_aberta === null || row.dias_validade_aberta === undefined
      ? null
      : Number(row.dias_validade_aberta),
  limite_consumo_aberta: row.limite_consumo_aberta ?? null,
  tags: Array.isArray(row.tags) ? row.tags : [],
  observacoes: row.observacoes ?? null,
  created_at: row.created_at,
  updated_at: row.updated_at,
});

const toBeverageMcpView = (
  item: BeverageItem,
  now: Date = new Date(),
  alertOptions?: BeverageAlertOptions,
): BeverageItemMcpView => {
  const totalVolumeMl = getTotalAvailableVolumeMl(item);
  return {
    id: item.id,
    group_id: item.group_id,
    nome: item.nome,
    marca: item.marca,
    classificacao: item.classificacao,
    classificacao_label: BEVERAGE_CLASSIFICATION_LABELS[item.classificacao],
    tipo_bebida: item.tipo_bebida,
    tipo_bebida_label: BEVERAGE_TYPE_PRESETS[item.tipo_bebida].label,
    teor_alcoolico: item.teor_alcoolico,
    quantidade: item.quantidade,
    volume_ml: item.volume_ml,
    volume_restante_ml: item.volume_restante_ml,
    volume_total_disponivel_ml: totalVolumeMl,
    volume_total_formatado: formatVolumeMl(totalVolumeMl),
    dose_padrao_ml: item.dose_padrao_ml,
    doses_restantes_unidade: getRemainingDosesInCurrentUnit(item),
    doses_restantes_total: getTotalRemainingDoses(item),
    tipo_embalagem: item.tipo_embalagem,
    tipo_embalagem_label: BEVERAGE_PACKAGING_LABELS[item.tipo_embalagem],
    local_armazenamento: item.local_armazenamento,
    local_armazenamento_label: BEVERAGE_STORAGE_LABELS[item.local_armazenamento],
    estado_termico: item.estado_termico,
    estado_termico_label: BEVERAGE_THERMAL_LABELS[item.estado_termico],
    status: item.status,
    status_label: BEVERAGE_STATUS_LABELS[item.status],
    data_validade: item.data_validade,
    validade_nao_aplica: item.validade_nao_aplica,
    data_abertura: item.data_abertura,
    dias_validade_aberta: item.dias_validade_aberta,
    limite_consumo_aberta: item.limite_consumo_aberta,
    tags: item.tags,
    observacoes: item.observacoes,
    alerta: getBeverageAlert(item, now, alertOptions),
  };
};

const toCompactBeverageView = (view: BeverageItemMcpView): Record<string, unknown> => ({
  id: view.id,
  nome: view.nome,
  marca: view.marca,
  classificacao: view.classificacao,
  tipo_bebida: view.tipo_bebida,
  tipo_bebida_label: view.tipo_bebida_label,
  teor_alcoolico: view.teor_alcoolico,
  quantidade: view.quantidade,
  volume_ml: view.volume_ml,
  volume_restante_ml: view.volume_restante_ml,
  dose_padrao_ml: view.dose_padrao_ml,
  doses_restantes_unidade: view.doses_restantes_unidade,
  estado_termico: view.estado_termico,
  local_armazenamento: view.local_armazenamento,
  status: view.status,
  data_validade: view.data_validade,
  validade_nao_aplica: view.validade_nao_aplica,
  limite_consumo_aberta: view.limite_consumo_aberta,
  alerta: view.alerta.level === "ok" ? null : view.alerta,
});

const resolveGroup = (
  context: AuthenticatedContext,
  requestedGroupId?: string,
): { groupId: string } | { errorResult: McpToolResult } => {
  const resolution = resolveGroupOrError(context.groups, requestedGroupId);
  if ("errorResult" in resolution) {
    return resolution;
  }
  return { groupId: resolution.groupId };
};

const validateTypeClassificationCoherence = (
  tipoBebida: BeverageType,
  classificacao: BeverageClassification,
): string | null => {
  const expected = BEVERAGE_TYPE_PRESETS[tipoBebida].classificacao;
  if (expected !== classificacao) {
    return `tipo_bebida "${tipoBebida}" pertence à classificação "${expected}", não "${classificacao}".`;
  }
  return null;
};

const validateAbvForClassification = (
  classificacao: BeverageClassification,
  teorAlcoolico: number | null | undefined,
): string | null => {
  if (teorAlcoolico === null || teorAlcoolico === undefined) {
    return null;
  }
  if (teorAlcoolico < 0 || teorAlcoolico > 100) {
    return "teor_alcoolico deve estar entre 0 e 100 (% ABV).";
  }
  if (classificacao === "nao_alcoolica" && teorAlcoolico > 0.5) {
    return "Bebidas não alcoólicas não podem ter teor_alcoolico acima de 0.5% ABV.";
  }
  return null;
};

const matchesBeverageSearch = (item: BeverageItem, search: string): boolean => {
  const presetLabel = BEVERAGE_TYPE_PRESETS[item.tipo_bebida].label;
  const classificationLabel = BEVERAGE_CLASSIFICATION_LABELS[item.classificacao];
  const storageLabel = BEVERAGE_STORAGE_LABELS[item.local_armazenamento];
  const fields: Array<string | null | undefined> = [
    item.nome,
    item.marca,
    item.tipo_bebida,
    presetLabel,
    item.classificacao,
    classificationLabel,
    item.local_armazenamento,
    storageLabel,
    ...item.tags,
  ];
  return matchesSearchQuery(search, ...fields);
};

/**
 * Registers all Adega / Beverage MCP tools (`list_beverage_items`, `add_beverage_item`,
 * `update_beverage_item`, `open_beverage_item`, `consume_beverage_item`, `get_beverage_alerts`).
 *
 * @param server - MCP server instance exposing `registerTool`.
 * @returns Nothing.
 */
export const registerBeverageTools = (server: unknown): void => {
  const mcpServer = server as McpServerLike;

  mcpServer.registerTool(
    "list_beverage_items",
    {
      title: "List Beverage Items",
      description:
        "Lista bebidas da Adega (alcoólicas e não alcoólicas) com busca sem acento em nome, marca, tipo_bebida (ex: tequila, licor, cachaca, vodka, saque, vinho, cerveja, refrigerante) e tags. Use antes de consumir doses ou atualizar uma bebida.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        classificacao: BEVERAGE_CLASSIFICATION_SCHEMA.optional().describe(
          "Filtrar por alcoolica ou nao_alcoolica.",
        ),
        tipo_bebida: BEVERAGE_TYPE_SCHEMA.optional().describe(
          "Filtrar pelo tipo específico (ex: tequila, licor, cachaca, vodka, saque, conhaque, whisky, vinho, cerveja, refrigerante).",
        ),
        estado_termico: BEVERAGE_THERMAL_SCHEMA.optional().describe(
          "Filtrar por estado térmico: ambiente, gelando ou gelada.",
        ),
        local_armazenamento: BEVERAGE_STORAGE_SCHEMA.optional().describe(
          "Filtrar por local de armazenamento (adega, geladeira, bar_armario, etc.).",
        ),
        status: BEVERAGE_STATUS_SCHEMA.optional().describe(
          "Filtrar por status específico: fechada, aberta, consumida ou descartada.",
        ),
        include_inactive: z
          .boolean()
          .optional()
          .describe("Se true, inclui bebidas consumidas e descartadas (padrão: false)."),
        ...paginationInputFields,
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractContext(extra);
      const { supabase } = context;
      const typed = args as {
        group_id?: string;
        classificacao?: BeverageClassification;
        tipo_bebida?: BeverageType;
        estado_termico?: BeverageThermalState;
        local_armazenamento?: BeverageStorageLocation;
        status?: BeverageStatus;
        include_inactive?: boolean;
        search?: string;
        limit?: number;
        offset?: number;
        compact?: boolean;
      };

      const groupRes = resolveGroup(context, typed.group_id);
      if ("errorResult" in groupRes) return groupRes.errorResult;

      let query = supabase
        .from("beverage_items")
        .select("*")
        .eq("group_id", groupRes.groupId)
        .order("updated_at", { ascending: false });

      if (typed.classificacao) {
        query = query.eq("classificacao", typed.classificacao);
      }
      if (typed.tipo_bebida) {
        query = query.eq("tipo_bebida", typed.tipo_bebida);
      }
      if (typed.estado_termico) {
        query = query.eq("estado_termico", typed.estado_termico);
      }
      if (typed.local_armazenamento) {
        query = query.eq("local_armazenamento", typed.local_armazenamento);
      }
      if (typed.status) {
        query = query.eq("status", typed.status);
      } else if (!typed.include_inactive) {
        query = query.in("status", ["fechada", "aberta"]);
      }

      const { data, error } = await query;
      if (error) {
        if (isMissingBeverageTableError(error)) {
          logServerEvent("warn", "mcp.list_beverage_items.select", MISSING_BEVERAGE_TABLE_NOTICE, {
            error,
          });
          const pagedEmpty = paginateItems([], typed.limit, typed.offset);
          return mcpJsonResult({
            group_id: groupRes.groupId,
            resumo: {
              total_bebidas: 0,
              total_unidades: 0,
              volume_total_ml: 0,
              volume_total_formatado: formatVolumeMl(0),
              alcoolicas: 0,
              nao_alcoolicas: 0,
              geladas: 0,
              abertas: 0,
              alertas: 0,
            },
            total: 0,
            limit: pagedEmpty.limit,
            offset: pagedEmpty.offset,
            has_more: false,
            items: [],
            migration_pending: true,
            aviso: MISSING_BEVERAGE_TABLE_NOTICE,
          });
        }
        return mcpDatabaseErrorResult(
          "list_beverage_items.select",
          "Falha ao listar bebidas da Adega.",
          error,
        );
      }

      const allItems = ((data ?? []) as BeverageItemRow[]).map(mapRowToBeverageItem);
      const filtered = typed.search
        ? allItems.filter((item) => matchesBeverageSearch(item, typed.search as string))
        : allItems;

      const now = new Date();
      const summary = computeBeverageSummary(filtered, now);
      const paged = paginateItems(filtered, typed.limit, typed.offset);

      const compact = typed.compact ?? true;
      const views = paged.items.map((item) => toBeverageMcpView(item, now));
      const serializedItems = compact ? views.map(toCompactBeverageView) : views;

      return mcpJsonResult({
        group_id: groupRes.groupId,
        resumo: {
          total_bebidas: summary.totalItems,
          total_unidades: summary.totalUnits,
          volume_total_ml: summary.totalVolumeMl,
          volume_total_formatado: formatVolumeMl(summary.totalVolumeMl),
          alcoolicas: summary.alcoholicCount,
          nao_alcoolicas: summary.nonAlcoholicCount,
          geladas: summary.chilledCount,
          abertas: summary.openCount,
          alertas: summary.alertCount,
        },
        total: paged.total,
        limit: paged.limit,
        offset: paged.offset,
        has_more: paged.has_more,
        items: serializedItems,
      });
    },
  );

  mcpServer.registerTool(
    "add_beverage_item",
    {
      title: "Add Beverage Item",
      description:
        "Cadastra uma bebida diretamente na Adega (tabela beverage_items), SEM gerar registro financeiro de compra. Use quando: cadastrar carga inicial de bebidas já existentes em casa, presentes ou itens sem registro de compra. Não use quando: a bebida veio de uma compra nova ou compra recente — nesses casos, use o fluxo de compra (add_item_to_list com destino 'beverage' ou categoria 'Adega'/'Bebidas' -> mark_item_as_bought -> finalize_shopping_list), ou add_item_to_closed_list se pertence a uma compra já fechada no histórico.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        nome: z.string().min(1).max(160).describe("Nome da bebida (ex: José Cuervo Ouro, Heineken)."),
        marca: z.string().max(120).optional().describe("Marca ou produtor (opcional)."),
        tipo_bebida: BEVERAGE_TYPE_SCHEMA.describe(
          "Tipo específico da bebida (ex: tequila, licor, cachaca, vodka, saque, conhaque, whisky, gin, rum, vinho, espumante, cerveja, refrigerante, suco, agua).",
        ),
        classificacao: BEVERAGE_CLASSIFICATION_SCHEMA.optional().describe(
          "Classificação (alcoolica ou nao_alcoolica). Se omitido, derivada automaticamente do tipo_bebida.",
        ),
        teor_alcoolico: z
          .number()
          .min(0)
          .max(100)
          .optional()
          .describe("Teor alcoólico em % ABV (ex: 4.7, 13.5, 40)."),
        quantidade: z
          .number()
          .int()
          .min(1)
          .max(10000)
          .optional()
          .describe("Quantidade de recipientes/garrafas/latas (padrão: 1)."),
        volume_ml: z
          .number()
          .int()
          .min(1)
          .max(100000)
          .optional()
          .describe("Volume unitário em ml (ex: 350, 750, 1000, 2000). Usa preset do tipo se omitido."),
        volume_restante_ml: z
          .number()
          .int()
          .min(1)
          .max(100000)
          .optional()
          .describe("Volume restante em ml da unidade atual (mínimo 1 ml; padrão: igual a volume_ml)."),
        dose_padrao_ml: z
          .number()
          .int()
          .min(1)
          .max(10000)
          .optional()
          .describe("Tamanho da dose padrão em ml para consumo (padrão: 50 ml)."),
        tipo_embalagem: BEVERAGE_PACKAGING_SCHEMA.optional().describe(
          "Tipo de embalagem (garrafa_vidro, lata, long_neck, garrafa_pet, caixa, barril, outro).",
        ),
        local_armazenamento: BEVERAGE_STORAGE_SCHEMA.optional().describe(
          "Local de armazenamento (adega, geladeira, porta_geladeira, bar_armario, cervejeira_freezer, despensa, outro).",
        ),
        estado_termico: BEVERAGE_THERMAL_SCHEMA.optional().describe(
          "Estado térmico atual: ambiente, gelando ou gelada (padrão: ambiente).",
        ),
        data_validade: z
          .string()
          .optional()
          .describe("Data de validade no formato YYYY-MM-DD (opcional se validade_nao_aplica=true)."),
        validade_nao_aplica: z
          .boolean()
          .optional()
          .describe("Marcar true para destilados puros sem data de validade."),
        dias_validade_aberta: z
          .number()
          .int()
          .min(0)
          .max(3650)
          .optional()
          .describe("Dias recomendados para consumo após abrir (usa preset do tipo se omitido)."),
        tags: z.array(z.string().max(40)).max(20).optional().describe("Tags opcionais para busca."),
        observacoes: z.string().max(500).optional().describe("Observações livres."),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase } = context;
      const typed = args as {
        group_id?: string;
        nome: string;
        marca?: string;
        tipo_bebida: BeverageType;
        classificacao?: BeverageClassification;
        teor_alcoolico?: number;
        quantidade?: number;
        volume_ml?: number;
        volume_restante_ml?: number;
        dose_padrao_ml?: number;
        tipo_embalagem?: BeveragePackaging;
        local_armazenamento?: BeverageStorageLocation;
        estado_termico?: BeverageThermalState;
        data_validade?: string;
        validade_nao_aplica?: boolean;
        dias_validade_aberta?: number;
        tags?: string[];
        observacoes?: string;
      };

      const groupRes = resolveGroup(context, typed.group_id);
      if ("errorResult" in groupRes) return groupRes.errorResult;

      const preset = BEVERAGE_TYPE_PRESETS[typed.tipo_bebida];
      const classificacao: BeverageClassification = typed.classificacao ?? preset.classificacao;

      const coherenceError = validateTypeClassificationCoherence(typed.tipo_bebida, classificacao);
      if (coherenceError) {
        return mcpErrorResult("INVALID_INPUT", coherenceError);
      }

      const abvError = validateAbvForClassification(classificacao, typed.teor_alcoolico);
      if (abvError) {
        return mcpErrorResult("INVALID_INPUT", abvError);
      }

      if (typed.validade_nao_aplica === true && typed.data_validade) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Não informe data_validade quando validade_nao_aplica for true.",
        );
      }

      if (typed.data_validade && !parseBeverageIsoDate(typed.data_validade)) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "data_validade inválida. Use o formato YYYY-MM-DD.",
        );
      }

      const volumeMl = typed.volume_ml ?? preset.defaultVolumeMl;
      const volumeRestanteMl = typed.volume_restante_ml ?? volumeMl;
      if (volumeRestanteMl > volumeMl) {
        return mcpErrorResult(
          "INVALID_INPUT",
          `volume_restante_ml (${volumeRestanteMl}) não pode ser maior que volume_ml (${volumeMl}).`,
        );
      }

      const validadeNaoAplica =
        typed.validade_nao_aplica ??
        (typed.data_validade ? false : preset.defaultValidityNotApplicable);
      const isPartiallyConsumed = volumeRestanteMl < volumeMl;
      const nowIso = new Date().toISOString();
      const diasValidadeAberta =
        typed.dias_validade_aberta !== undefined
          ? typed.dias_validade_aberta
          : preset.defaultOpenDays;

      const payload = {
        group_id: groupRes.groupId,
        created_by: context.userId,
        nome: typed.nome.trim(),
        marca: typed.marca?.trim() || null,
        classificacao,
        tipo_bebida: typed.tipo_bebida,
        teor_alcoolico: typed.teor_alcoolico ?? null,
        quantidade: typed.quantidade ?? 1,
        volume_ml: volumeMl,
        volume_restante_ml: volumeRestanteMl,
        dose_padrao_ml: typed.dose_padrao_ml ?? preset.defaultDoseMl,
        tipo_embalagem: typed.tipo_embalagem ?? preset.defaultPackaging,
        local_armazenamento: typed.local_armazenamento ?? preset.defaultStorage,
        estado_termico: typed.estado_termico ?? "ambiente",
        status: isPartiallyConsumed ? ("aberta" as const) : ("fechada" as const),
        data_validade: validadeNaoAplica ? null : (typed.data_validade ?? null),
        validade_nao_aplica: validadeNaoAplica,
        data_abertura: isPartiallyConsumed ? nowIso : null,
        dias_validade_aberta: diasValidadeAberta,
        limite_consumo_aberta: isPartiallyConsumed
          ? computeOpenDeadlineIso(nowIso, diasValidadeAberta)
          : null,
        tags: (typed.tags ?? []).map((t) => t.trim()).filter(Boolean),
        observacoes: typed.observacoes?.trim() || null,
      };

      const { data, error } = await supabase
        .from("beverage_items")
        .insert(payload)
        .select("*")
        .single();

      if (error) {
        return handleBeverageDatabaseError(
          "add_beverage_item.insert",
          "Falha ao cadastrar bebida na Adega.",
          error,
        );
      }

      const created = mapRowToBeverageItem(data as BeverageItemRow);
      return mcpJsonResult({
        message: `Bebida "${created.nome}" adicionada à Adega.`,
        item: toBeverageMcpView(created),
      });
    },
  );

  mcpServer.registerTool(
    "update_beverage_item",
    {
      title: "Update Beverage Item",
      description:
        "Atualiza atributos de uma bebida na Adega (quantidade, teor_alcoolico, estado_termico, local_armazenamento, dose_padrao_ml, data_validade, validade_nao_aplica, volume_restante_ml ou status). Para consumir doses use consume_beverage_item.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        item_id: z.string().uuid().describe("UUID da bebida em beverage_items."),
        nome: z.string().min(1).max(160).optional(),
        marca: z.string().max(120).optional(),
        classificacao: BEVERAGE_CLASSIFICATION_SCHEMA.optional(),
        tipo_bebida: BEVERAGE_TYPE_SCHEMA.optional(),
        teor_alcoolico: z.number().min(0).max(100).optional(),
        quantidade: z.number().int().min(0).max(10000).optional(),
        volume_ml: z.number().int().min(1).max(100000).optional(),
        volume_restante_ml: z.number().int().min(0).max(100000).optional(),
        dose_padrao_ml: z.number().int().min(1).max(10000).optional(),
        tipo_embalagem: BEVERAGE_PACKAGING_SCHEMA.optional(),
        local_armazenamento: BEVERAGE_STORAGE_SCHEMA.optional(),
        estado_termico: BEVERAGE_THERMAL_SCHEMA.optional(),
        status: BEVERAGE_STATUS_SCHEMA.optional(),
        data_validade: z.string().optional().describe("YYYY-MM-DD."),
        validade_nao_aplica: z.boolean().optional(),
        dias_validade_aberta: z.number().int().min(0).max(3650).optional(),
        tags: z.array(z.string().max(40)).max(20).optional(),
        observacoes: z.string().max(500).optional(),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase } = context;
      const typed = args as {
        group_id?: string;
        item_id: string;
        nome?: string;
        marca?: string;
        classificacao?: BeverageClassification;
        tipo_bebida?: BeverageType;
        teor_alcoolico?: number;
        quantidade?: number;
        volume_ml?: number;
        volume_restante_ml?: number;
        dose_padrao_ml?: number;
        tipo_embalagem?: BeveragePackaging;
        local_armazenamento?: BeverageStorageLocation;
        estado_termico?: BeverageThermalState;
        status?: BeverageStatus;
        data_validade?: string;
        validade_nao_aplica?: boolean;
        dias_validade_aberta?: number;
        tags?: string[];
        observacoes?: string;
      };

      const groupRes = resolveGroup(context, typed.group_id);
      if ("errorResult" in groupRes) return groupRes.errorResult;

      const { data: existingRow, error: fetchError } = await supabase
        .from("beverage_items")
        .select("*")
        .eq("id", typed.item_id)
        .eq("group_id", groupRes.groupId)
        .maybeSingle();

      if (fetchError) {
        return handleBeverageDatabaseError(
          "update_beverage_item.fetch",
          "Falha ao buscar bebida na Adega.",
          fetchError,
        );
      }

      if (!existingRow) {
        return mcpErrorResult("NOT_FOUND", `Bebida ${typed.item_id} não encontrada neste grupo.`);
      }

      const existing = mapRowToBeverageItem(existingRow as BeverageItemRow);
      const nextTipoBebida = typed.tipo_bebida ?? existing.tipo_bebida;
      const nextClassificacao =
        typed.classificacao ??
        (typed.tipo_bebida !== undefined
          ? BEVERAGE_TYPE_PRESETS[typed.tipo_bebida].classificacao
          : existing.classificacao);

      const coherenceError = validateTypeClassificationCoherence(nextTipoBebida, nextClassificacao);
      if (coherenceError) {
        return mcpErrorResult("INVALID_INPUT", coherenceError);
      }

      const nextAbv =
        typed.teor_alcoolico !== undefined ? typed.teor_alcoolico : existing.teor_alcoolico;

      const abvError = validateAbvForClassification(nextClassificacao, nextAbv);
      if (abvError) {
        return mcpErrorResult("INVALID_INPUT", abvError);
      }

      if (typed.validade_nao_aplica === true && typed.data_validade) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Não informe data_validade quando validade_nao_aplica for true.",
        );
      }

      if (typed.data_validade && !parseBeverageIsoDate(typed.data_validade)) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "data_validade inválida. Use o formato YYYY-MM-DD.",
        );
      }

      const isInactiveStatus = (s: BeverageStatus): boolean =>
        s === "consumida" || s === "descartada";

      let nextStatus: BeverageStatus = typed.status ?? existing.status;
      let nextQuantity = typed.quantidade ?? existing.quantidade;
      const nextVolumeMl = typed.volume_ml ?? existing.volume_ml;
      let nextVolumeRestante = typed.volume_restante_ml ?? existing.volume_restante_ml;

      if (isInactiveStatus(nextStatus)) {
        if (typed.quantidade !== undefined && typed.quantidade > 0) {
          return mcpErrorResult(
            "INVALID_INPUT",
            `Bebida com status "${nextStatus}" não pode ter quantidade > 0.`,
          );
        }
        nextQuantity = 0;
        nextVolumeRestante = 0;
      } else if (nextQuantity === 0) {
        if (typed.status !== undefined) {
          return mcpErrorResult(
            "INVALID_INPUT",
            `Bebida com status "${nextStatus}" exige quantidade >= 1.`,
          );
        }
        nextStatus = "consumida";
        nextVolumeRestante = 0;
      } else if (nextStatus === "fechada") {
        if (typed.volume_restante_ml !== undefined && typed.volume_restante_ml < nextVolumeMl) {
          return mcpErrorResult(
            "INVALID_INPUT",
            "Bebida fechada deve ter volume_restante_ml igual a volume_ml.",
          );
        }
        nextVolumeRestante = nextVolumeMl;
      } else if (nextStatus === "aberta") {
        if (nextVolumeRestante <= 0) {
          nextVolumeRestante = nextVolumeMl;
        }
      }

      if (nextVolumeRestante > nextVolumeMl) {
        return mcpErrorResult(
          "INVALID_INPUT",
          `volume_restante_ml (${nextVolumeRestante}) não pode ser maior que volume_ml (${nextVolumeMl}).`,
        );
      }

      const updates: Record<string, unknown> = {};
      if (typed.nome !== undefined) updates.nome = typed.nome.trim();
      if (typed.marca !== undefined) updates.marca = typed.marca.trim() || null;
      if (typed.tipo_bebida !== undefined) updates.tipo_bebida = typed.tipo_bebida;
      if (typed.classificacao !== undefined || nextClassificacao !== existing.classificacao) {
        updates.classificacao = nextClassificacao;
      }
      if (typed.teor_alcoolico !== undefined) updates.teor_alcoolico = typed.teor_alcoolico;
      if (typed.quantidade !== undefined || nextQuantity !== existing.quantidade) {
        updates.quantidade = nextQuantity;
      }
      if (typed.volume_ml !== undefined) updates.volume_ml = typed.volume_ml;
      if (
        typed.volume_restante_ml !== undefined ||
        nextVolumeRestante !== existing.volume_restante_ml
      ) {
        updates.volume_restante_ml = nextVolumeRestante;
      }
      if (typed.dose_padrao_ml !== undefined) updates.dose_padrao_ml = typed.dose_padrao_ml;
      if (typed.tipo_embalagem !== undefined) updates.tipo_embalagem = typed.tipo_embalagem;
      if (typed.local_armazenamento !== undefined) {
        updates.local_armazenamento = typed.local_armazenamento;
      }
      if (typed.estado_termico !== undefined) updates.estado_termico = typed.estado_termico;
      if (typed.dias_validade_aberta !== undefined) {
        updates.dias_validade_aberta = typed.dias_validade_aberta;
      }
      if (typed.tags !== undefined) {
        updates.tags = typed.tags.map((t) => t.trim()).filter(Boolean);
      }
      if (typed.observacoes !== undefined) updates.observacoes = typed.observacoes.trim() || null;

      if (typed.validade_nao_aplica !== undefined) {
        updates.validade_nao_aplica = typed.validade_nao_aplica;
        if (typed.validade_nao_aplica) {
          updates.data_validade = null;
        }
      }
      if (typed.data_validade !== undefined) {
        updates.data_validade = typed.data_validade;
        updates.validade_nao_aplica = false;
      }

      if (typed.status !== undefined || nextStatus !== existing.status) {
        updates.status = nextStatus;
      }

      if (nextStatus === "fechada" && existing.status !== "fechada") {
        updates.data_abertura = null;
        updates.limite_consumo_aberta = null;
      } else if (nextStatus === "aberta") {
        const openDays = typed.dias_validade_aberta ?? existing.dias_validade_aberta;
        if (existing.status !== "aberta") {
          const nowIso = new Date().toISOString();
          updates.data_abertura = nowIso;
          updates.limite_consumo_aberta = computeOpenDeadlineIso(nowIso, openDays);
        } else if (typed.dias_validade_aberta !== undefined) {
          const baseOpenedAt = existing.data_abertura ?? new Date().toISOString();
          updates.data_abertura = baseOpenedAt;
          updates.limite_consumo_aberta = computeOpenDeadlineIso(baseOpenedAt, openDays);
        }
      }

      if (Object.keys(updates).length === 0) {
        return mcpErrorResult("INVALID_INPUT", "Nenhum campo válido informado para atualização.");
      }

      const { data: updatedRow, error: updateError } = await supabase
        .from("beverage_items")
        .update(updates)
        .eq("id", typed.item_id)
        .eq("group_id", groupRes.groupId)
        .select("*")
        .single();

      if (updateError) {
        return handleBeverageDatabaseError(
          "update_beverage_item.update",
          "Falha ao atualizar bebida na Adega.",
          updateError,
        );
      }

      const updated = mapRowToBeverageItem(updatedRow as BeverageItemRow);
      return mcpJsonResult({
        message: `Bebida "${updated.nome}" atualizada.`,
        item: toBeverageMcpView(updated),
      });
    },
  );

  mcpServer.registerTool(
    "open_beverage_item",
    {
      title: "Open Beverage Item",
      description:
        "Marca uma bebida fechada como aberta, registrando a data de abertura e calculando o prazo recomendado pós-abertura.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        item_id: z.string().uuid().describe("UUID da bebida a abrir."),
        dias_validade_aberta: z
          .number()
          .int()
          .min(0)
          .max(3650)
          .optional()
          .describe("Sobrescreve o prazo em dias após abrir (opcional)."),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase } = context;
      const typed = args as {
        group_id?: string;
        item_id: string;
        dias_validade_aberta?: number;
      };

      const groupRes = resolveGroup(context, typed.group_id);
      if ("errorResult" in groupRes) return groupRes.errorResult;

      const { data: existingRow, error: fetchError } = await supabase
        .from("beverage_items")
        .select("*")
        .eq("id", typed.item_id)
        .eq("group_id", groupRes.groupId)
        .maybeSingle();

      if (fetchError) {
        return handleBeverageDatabaseError(
          "open_beverage_item.fetch",
          "Falha ao buscar bebida na Adega.",
          fetchError,
        );
      }

      if (!existingRow) {
        return mcpErrorResult("NOT_FOUND", `Bebida ${typed.item_id} não encontrada neste grupo.`);
      }

      const existing = mapRowToBeverageItem(existingRow as BeverageItemRow);
      if (!isBeverageActive(existing)) {
        return mcpErrorResult(
          "INVALID_INPUT",
          `Bebida "${existing.nome}" não está ativa (status: ${existing.status}).`,
        );
      }

      if (existing.status === "aberta" && typed.dias_validade_aberta === undefined) {
        return mcpErrorResult(
          "INVALID_INPUT",
          `Bebida "${existing.nome}" já está aberta desde ${existing.data_abertura ?? "data anterior"}.`,
        );
      }

      const openedAtIso =
        existing.status === "aberta" && existing.data_abertura
          ? existing.data_abertura
          : new Date().toISOString();
      const openDays =
        typed.dias_validade_aberta !== undefined
          ? typed.dias_validade_aberta
          : existing.dias_validade_aberta;
      const limite = computeOpenDeadlineIso(openedAtIso, openDays);

      const { data: updatedRow, error: updateError } = await supabase
        .from("beverage_items")
        .update({
          status: "aberta",
          data_abertura: openedAtIso,
          dias_validade_aberta: openDays,
          limite_consumo_aberta: limite,
        })
        .eq("id", typed.item_id)
        .eq("group_id", groupRes.groupId)
        .select("*")
        .single();

      if (updateError) {
        return handleBeverageDatabaseError(
          "open_beverage_item.update",
          "Falha ao abrir bebida na Adega.",
          updateError,
        );
      }

      const updated = mapRowToBeverageItem(updatedRow as BeverageItemRow);
      return mcpJsonResult({
        message: `Bebida "${updated.nome}" marcada como aberta.`,
        item: toBeverageMcpView(updated),
      });
    },
  );

  mcpServer.registerTool(
    "consume_beverage_item",
    {
      title: "Consume Beverage Item",
      description:
        "Consome uma bebida da Adega em doses (padrão 50 ml por dose — ex: doses: 2 consome 100 ml), volume_ml customizado ou unidades inteiras (ex: latas). Abre automaticamente garrafas fechadas e desconta unidades ao zerar o frasco.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        item_id: z.string().uuid().describe("UUID da bebida em beverage_items."),
        doses: z
          .number()
          .min(0.25)
          .max(200)
          .optional()
          .describe("Número de doses a consumir (cada dose = dose_padrao_ml da bebida, padrão 50 ml)."),
        volume_ml: z
          .number()
          .int()
          .min(1)
          .max(100000)
          .optional()
          .describe("Volume explícito em ml a consumir (alternativa a doses/unidades)."),
        unidades: z
          .number()
          .int()
          .min(1)
          .max(1000)
          .optional()
          .describe("Número de recipientes inteiros a consumir (ex: 1 lata ou 2 long necks)."),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase } = context;
      const typed = args as {
        group_id?: string;
        item_id: string;
        doses?: number;
        volume_ml?: number;
        unidades?: number;
      };

      const groupRes = resolveGroup(context, typed.group_id);
      if ("errorResult" in groupRes) return groupRes.errorResult;

      const modesProvided = [
        typed.doses !== undefined,
        typed.volume_ml !== undefined,
        typed.unidades !== undefined,
      ].filter(Boolean).length;

      if (modesProvided > 1) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Informe apenas um modo de consumo por vez: doses, volume_ml ou unidades.",
        );
      }

      const { data: existingRow, error: fetchError } = await supabase
        .from("beverage_items")
        .select("*")
        .eq("id", typed.item_id)
        .eq("group_id", groupRes.groupId)
        .maybeSingle();

      if (fetchError) {
        return handleBeverageDatabaseError(
          "consume_beverage_item.fetch",
          "Falha ao buscar bebida na Adega.",
          fetchError,
        );
      }

      if (!existingRow) {
        return mcpErrorResult("NOT_FOUND", `Bebida ${typed.item_id} não encontrada neste grupo.`);
      }

      const existing = mapRowToBeverageItem(existingRow as BeverageItemRow);
      if (!isBeverageActive(existing)) {
        return mcpErrorResult(
          "INVALID_INPUT",
          `Bebida "${existing.nome}" não possui saldo ativo (status: ${existing.status}).`,
        );
      }

      const doseMl = existing.dose_padrao_ml > 0 ? existing.dose_padrao_ml : DEFAULT_BEVERAGE_DOSE_ML;
      let requestedVolumeMl: number;
      if (typed.volume_ml !== undefined) {
        requestedVolumeMl = typed.volume_ml;
      } else if (typed.unidades !== undefined) {
        requestedVolumeMl = typed.unidades * existing.volume_ml;
      } else {
        const doses = typed.doses ?? 1;
        requestedVolumeMl = Math.max(1, Math.round(doses * doseMl));
      }

      const plan = computeBeverageConsumption(existing, requestedVolumeMl);
      if (plan.volumeConsumedMl <= 0) {
        return mcpErrorResult("INVALID_INPUT", "Não há volume disponível para consumir.");
      }

      const { data: updatedRow, error: updateError } = await supabase
        .from("beverage_items")
        .update({
          quantidade: plan.nextQuantity,
          volume_restante_ml: plan.nextVolumeRemainingMl,
          status: plan.nextStatus,
          data_abertura: plan.nextDataAbertura,
          limite_consumo_aberta: plan.nextLimiteConsumoAberta,
        })
        .eq("id", typed.item_id)
        .eq("group_id", groupRes.groupId)
        .select("*")
        .single();

      if (updateError) {
        return handleBeverageDatabaseError(
          "consume_beverage_item.update",
          "Falha ao registrar consumo da bebida.",
          updateError,
        );
      }

      const updated = mapRowToBeverageItem(updatedRow as BeverageItemRow);
      const view = toBeverageMcpView(updated);

      return mcpJsonResult({
        message: `Consumido ${plan.volumeConsumedMl} ml (${plan.dosesConsumed} dose(s)) de "${updated.nome}".`,
        consumo: {
          doses_consumidas: plan.dosesConsumed,
          volume_consumido_ml: plan.volumeConsumedMl,
          unidades_finalizadas: plan.unitsFinished,
          abriu_automaticamente: plan.openedAutomatically,
        },
        item: view,
      });
    },
  );

  mcpServer.registerTool(
    "get_beverage_alerts",
    {
      title: "Get Beverage Alerts",
      description:
        "Retorna bebidas da Adega vencidas, vencendo na janela configurada (padrão: preferência do usuário ou 7 dias) ou abertas com prazo pós-abertura expirado/urgente.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        expiring_in_days: z
          .number()
          .int()
          .min(0)
          .max(365)
          .optional()
          .describe(
            "Janela em dias para bebidas vencendo em breve (padrão: preferência configurada no perfil do usuário ou 7 dias).",
          ),
        open_urgent_hours: z
          .number()
          .int()
          .min(1)
          .max(168)
          .optional()
          .describe(
            "Janela curta em horas para bebidas abertas perto do limite de consumo (padrão: preferência configurada no perfil do usuário ou 24h).",
          ),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractContext(extra);
      const { supabase } = context;
      const typed = args as {
        group_id?: string;
        expiring_in_days?: number;
        open_urgent_hours?: number;
      };

      const groupRes = resolveGroup(context, typed.group_id);
      if ("errorResult" in groupRes) return groupRes.errorResult;

      const alertPrefs =
        typed.expiring_in_days !== undefined && typed.open_urgent_hours !== undefined
          ? { days: typed.expiring_in_days, hours: typed.open_urgent_hours }
          : await fetchUserExpiryAlertPreferences(context);
      const windowDays = typed.expiring_in_days ?? alertPrefs.days;
      const urgentHours =
        typed.open_urgent_hours ??
        (typed.expiring_in_days !== undefined
          ? BEVERAGE_OPEN_URGENT_HOURS
          : (alertPrefs.hours ?? BEVERAGE_OPEN_URGENT_HOURS));
      const alertOptions: BeverageAlertOptions = {
        expiringSoonDays: windowDays,
        openUrgentHours: urgentHours,
      };

      const { data, error } = await supabase
        .from("beverage_items")
        .select("*")
        .eq("group_id", groupRes.groupId)
        .in("status", ["fechada", "aberta"]);

      if (error) {
        if (isMissingBeverageTableError(error)) {
          logServerEvent("warn", "mcp.get_beverage_alerts.select", MISSING_BEVERAGE_TABLE_NOTICE, {
            error,
          });
          return mcpJsonResult({
            group_id: groupRes.groupId,
            janela_dias: windowDays,
            janela_horas_aberta: urgentHours,
            total_alertas: 0,
            criticos: 0,
            avisos: 0,
            items: [],
            migration_pending: true,
            aviso: MISSING_BEVERAGE_TABLE_NOTICE,
          });
        }
        return mcpDatabaseErrorResult(
          "get_beverage_alerts.select",
          "Falha ao consultar alertas de bebidas.",
          error,
        );
      }

      const now = new Date();
      const items = ((data ?? []) as BeverageItemRow[])
        .map(mapRowToBeverageItem)
        .filter((item) => item.quantidade > 0);
      const alerts = items
        .map((item) => toBeverageMcpView(item, now, alertOptions))
        .filter((view) => view.alerta.level !== "ok")
        .sort((a, b) => {
          if (a.alerta.level === b.alerta.level) return 0;
          return a.alerta.level === "error" ? -1 : 1;
        });

      return mcpJsonResult({
        group_id: groupRes.groupId,
        janela_dias: windowDays,
        janela_horas_aberta: urgentHours,
        total_alertas: alerts.length,
        criticos: alerts.filter((a) => a.alerta.level === "error").length,
        avisos: alerts.filter((a) => a.alerta.level === "warning").length,
        items: alerts.map(toCompactBeverageView),
      });
    },
  );
};

export const BEVERAGE_ENUMS_CONTEXT = {
  classificacoes: Object.entries(BEVERAGE_CLASSIFICATION_LABELS).map(([value, label]) => ({
    value,
    label,
  })),
  tipos_alcoolicos: ALCOHOLIC_BEVERAGE_TYPES.map((value) => ({
    value,
    label: BEVERAGE_TYPE_PRESETS[value].label,
    default_volume_ml: BEVERAGE_TYPE_PRESETS[value].defaultVolumeMl,
    default_open_days: BEVERAGE_TYPE_PRESETS[value].defaultOpenDays,
  })),
  tipos_nao_alcoolicos: NON_ALCOHOLIC_BEVERAGE_TYPES.map((value) => ({
    value,
    label: BEVERAGE_TYPE_PRESETS[value].label,
    default_volume_ml: BEVERAGE_TYPE_PRESETS[value].defaultVolumeMl,
    default_open_days: BEVERAGE_TYPE_PRESETS[value].defaultOpenDays,
  })),
  embalagens: Object.entries(BEVERAGE_PACKAGING_LABELS).map(([value, label]) => ({
    value,
    label,
  })),
  locais_armazenamento: Object.entries(BEVERAGE_STORAGE_LABELS).map(([value, label]) => ({
    value,
    label,
  })),
  estados_termicos: Object.entries(BEVERAGE_THERMAL_LABELS).map(([value, label]) => ({
    value,
    label,
  })),
  status: Object.entries(BEVERAGE_STATUS_LABELS).map(([value, label]) => ({
    value,
    label,
  })),
  dose_padrao_ml: DEFAULT_BEVERAGE_DOSE_ML,
};
