import { z } from "zod";
import {
  computeDefrostDeadlineIso,
  computeFreezerSummary,
  computeSuggestedFreezerExpiry,
  DEFROST_URGENT_DAYS,
  formatLocalIsoDate,
  FREEZER_CATEGORY_PRESETS,
  getCompartmentLabel,
  getFreezerExpiryAlert,
  getTotalAvailablePortions,
  normalizeFreezerUnit,
  parseLocalIsoDate,
  type DefrostMethod,
  type FreezerCategory,
  type FreezerExpiryAlert,
  type FreezerExpiryAlertOptions,
  type FreezerItem,
  type FreezerOrigin,
  type FreezerPackaging,
  type FreezerStatus,
  type FreezerUnit,
} from "../../domain/freezerRules";
import { type AuthenticatedContext } from "../auth";
import { extractContext, extractWriteContext } from "../context";
import { fetchUserExpiryAlertPreferences } from "../preferences";
import { GROUP_ID_DESCRIPTION } from "../pagination";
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

interface FreezerItemRow {
  id: string;
  group_id: string;
  created_by: string | null;
  nome: string;
  origem: FreezerOrigin;
  categoria_freezer: FreezerCategory;
  tags: string[] | null;
  data_congelamento: string;
  validade_congelado: string;
  dias_validade_descongelado: number;
  sugestao_automatica_validade: boolean;
  quantidade: number | string;
  unidade: string;
  porcoes_por_recipiente: number;
  peso_estimado: number | null;
  tipo_embalagem: FreezerPackaging;
  compartimento: string;
  status: FreezerStatus;
  data_inicio_descongelamento: string | null;
  limite_consumo_descongelado: string | null;
  metodo_descongelamento: DefrostMethod;
  observacoes: string | null;
  created_at: string;
  updated_at: string;
}

interface FreezerItemMcpView {
  id: string;
  group_id: string;
  nome: string;
  origem: FreezerOrigin;
  categoria_freezer: FreezerCategory;
  tags: string[];
  data_congelamento: string;
  validade_congelado: string;
  dias_validade_descongelado: number;
  sugestao_automatica_validade: boolean;
  quantidade: number;
  unidade: FreezerUnit;
  porcoes_por_recipiente: number;
  porcoes_disponiveis: number;
  peso_estimado: number | null;
  tipo_embalagem: FreezerPackaging;
  compartimento: string;
  compartimento_label: string;
  status: FreezerStatus;
  data_inicio_descongelamento: string | null;
  limite_consumo_descongelado: string | null;
  metodo_descongelamento: DefrostMethod;
  observacoes: string | null;
  alerta: FreezerExpiryAlert;
}

const FREEZER_ORIGIN_SCHEMA = z.enum(["caseiro", "industrializado"]);

const FREEZER_CATEGORY_SCHEMA = z.enum([
  "pratos_prontos",
  "carnes_aves_peixes",
  "legumes_vegetais",
  "frutas_polpas",
  "paes_massas",
  "molhos_caldos",
  "sobremesas_sorvetes",
  "outros",
]);

const FREEZER_UNIT_SCHEMA = z.enum(["pote", "pct", "un", "kg", "g", "porcao", "porção"]);

const FREEZER_PACKAGING_SCHEMA = z.enum([
  "pote_plastico",
  "saco_ziploc",
  "embalagem_vacuo",
  "pote_vidro",
  "marmita_aluminio",
  "filme_plastico",
]);

const FREEZER_STATUS_SCHEMA = z.enum([
  "congelado",
  "descongelando",
  "pronto",
  "consumido",
  "descartado",
]);

const DEFROST_METHOD_SCHEMA = z.enum([
  "geladeira_lento",
  "microondas",
  "direto_panela",
  "banho_maria",
]);

const ACTIVE_FREEZER_STATUSES: FreezerStatus[] = ["congelado", "descongelando", "pronto"];
const MIN_CONSUMED_PORTIONS = 0.01;
const MIN_QUANTITY_STEP = 0.001;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const roundQuantity = (value: number): number => Math.round(Math.max(0, value) * 1000) / 1000;

const isValidIsoDate = (dateStr: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  return parseLocalIsoDate(dateStr) !== null;
};

const normalizeTags = (rawTags: string[] | undefined): string[] => {
  if (!Array.isArray(rawTags)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const tag of rawTags) {
    const clean = String(tag).trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
};

const mapRowToFreezerItem = (row: FreezerItemRow): FreezerItem => ({
  id: row.id,
  group_id: row.group_id,
  created_by: row.created_by,
  nome: row.nome,
  origem: row.origem,
  categoria_freezer: row.categoria_freezer,
  tags: Array.isArray(row.tags) ? row.tags : [],
  data_congelamento: row.data_congelamento.slice(0, 10),
  validade_congelado: row.validade_congelado.slice(0, 10),
  dias_validade_descongelado: Number(row.dias_validade_descongelado) || 0,
  sugestao_automatica_validade: Boolean(row.sugestao_automatica_validade),
  quantidade: Number(row.quantidade) || 0,
  unidade: normalizeFreezerUnit(row.unidade),
  porcoes_por_recipiente: Math.max(1, Number(row.porcoes_por_recipiente) || 1),
  peso_estimado: row.peso_estimado !== null ? Number(row.peso_estimado) : null,
  tipo_embalagem: row.tipo_embalagem,
  compartimento: row.compartimento,
  status: row.status,
  data_inicio_descongelamento: row.data_inicio_descongelamento,
  limite_consumo_descongelado: row.limite_consumo_descongelado,
  metodo_descongelamento: row.metodo_descongelamento,
  observacoes: row.observacoes,
  created_at: row.created_at,
  updated_at: row.updated_at,
});

const formatFreezerItemForMcp = (
  item: FreezerItem,
  now: Date,
  alertOptions?: FreezerExpiryAlertOptions,
): FreezerItemMcpView => {
  const alert = getFreezerExpiryAlert(item, now, alertOptions);
  return {
    id: item.id,
    group_id: item.group_id,
    nome: item.nome,
    origem: item.origem,
    categoria_freezer: item.categoria_freezer,
    tags: item.tags,
    data_congelamento: item.data_congelamento,
    validade_congelado: item.validade_congelado,
    dias_validade_descongelado: item.dias_validade_descongelado,
    sugestao_automatica_validade: item.sugestao_automatica_validade,
    quantidade: item.quantidade,
    unidade: item.unidade,
    porcoes_por_recipiente: item.porcoes_por_recipiente,
    porcoes_disponiveis: getTotalAvailablePortions(item),
    peso_estimado: item.peso_estimado,
    tipo_embalagem: item.tipo_embalagem,
    compartimento: item.compartimento,
    compartimento_label: getCompartmentLabel(item.compartimento),
    status: item.status,
    data_inicio_descongelamento: item.data_inicio_descongelamento,
    limite_consumo_descongelado: item.limite_consumo_descongelado,
    metodo_descongelamento: item.metodo_descongelamento,
    observacoes: item.observacoes,
    alerta: alert,
  };
};

const getFrozenDaysRemaining = (item: FreezerItem, now: Date): number | null => {
  const expiryDate = parseLocalIsoDate(item.validade_congelado);
  if (!expiryDate) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.ceil((expiryDate.getTime() - today.getTime()) / MS_PER_DAY);
};

const jsonTextResult = (payload: unknown): McpToolResult => mcpJsonResult(payload);

/**
 * Registra as tools MCP de gerenciamento de Produtos Congelados (`freezer_items`)
 * no servidor MCP (`list_freezer_items`, `add_freezer_item`, `start_freezer_thaw`,
 * `update_freezer_item_status` e `get_freezer_alerts`).
 *
 * @param server - Instancia do servidor MCP fornecida por `createMcpHandler`
 * @returns Nao retorna valor; os handlers registrados validam escopo, grupo e regras de dominio
 * @throws {Error} Os handlers registrados lancam erros amigaveis de autenticacao/escopo, validacao, conflito concorrente ou banco de dados
 * @example
 * const mcp = createMcpHandler((server) => {
 *   registerFreezerTools(server);
 * });
 */
export const registerFreezerTools = (server: unknown): void => {
  const mcpServer = server as McpServerLike;

  mcpServer.registerTool(
    "list_freezer_items",
    {
      title: "List Freezer Items",
      description:
        "Lista os produtos congelados do freezer do grupo com filtros por status, categoria, compartimento, vencimento proximo ou busca textual",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        status: FREEZER_STATUS_SCHEMA.optional().describe(
          "Filtrar por status (congelado, descongelando, pronto, consumido, descartado). Por padrao lista apenas itens ativos",
        ),
        categoria_freezer: FREEZER_CATEGORY_SCHEMA.optional().describe(
          "Filtrar por categoria do freezer",
        ),
        compartimento: z
          .string()
          .optional()
          .describe("Filtrar por compartimento/gaveta do freezer (ex: gaveta_meio_1, porta)"),
        expiring_in_days: z
          .number()
          .int()
          .min(0)
          .max(365)
          .optional()
          .describe(
            "Filtrar itens ativos que vencem em ate N dias (no freezer ou no prazo pos-descongelamento)",
          ),
        search: z
          .string()
          .optional()
          .describe("Busca parcial case-insensitive em nome, tags ou observacoes"),
        incluir_historico: z
          .boolean()
          .optional()
          .default(false)
          .describe(
            "Se true, inclui tambem itens consumidos e descartados quando status nao for informado",
          ),
      }),
    },
    async (
      args: Record<string, unknown>,
      extra: { authInfo?: AuthenticatedContext },
    ): Promise<McpToolResult> => {
      const context = extractContext(extra);
      const { supabase } = context;
      const typedArgs = args as {
        group_id?: string;
        status?: FreezerStatus;
        categoria_freezer?: FreezerCategory;
        compartimento?: string;
        expiring_in_days?: number;
        search?: string;
        incluir_historico?: boolean;
      };

      const groupResolution = resolveGroupOrError(context.groups, typedArgs.group_id);
      if ("errorResult" in groupResolution) {
        return groupResolution.errorResult;
      }
      const { groupId, groupName } = groupResolution;

      let query = supabase
        .from("freezer_items")
        .select("*")
        .eq("group_id", groupId)
        .order("validade_congelado", { ascending: true });

      if (typedArgs.status) {
        query = query.eq("status", typedArgs.status);
      } else if (!typedArgs.incluir_historico) {
        query = query.in("status", ACTIVE_FREEZER_STATUSES);
      }

      if (typedArgs.categoria_freezer) {
        query = query.eq("categoria_freezer", typedArgs.categoria_freezer);
      }

      const compartimento = typedArgs.compartimento?.trim();
      if (compartimento) {
        query = query.eq("compartimento", compartimento);
      }

      const { data, error } = await query;
      if (error) {
        return mcpDatabaseErrorResult(
          "list_freezer_items",
          "Falha ao listar itens do freezer.",
          error,
        );
      }

      const now = new Date();
      let items = ((data ?? []) as FreezerItemRow[]).map(mapRowToFreezerItem);

      const searchQuery = typedArgs.search?.trim().toLowerCase();
      if (searchQuery) {
        items = items.filter((item) => {
          const matchesName = item.nome.toLowerCase().includes(searchQuery);
          const matchesTags = item.tags.some((tag) => tag.toLowerCase().includes(searchQuery));
          const matchesNotes = (item.observacoes ?? "").toLowerCase().includes(searchQuery);
          return matchesName || matchesTags || matchesNotes;
        });
      }

      if (typedArgs.expiring_in_days !== undefined) {
        const maxDays = typedArgs.expiring_in_days;
        items = items.filter((item) => {
          if (item.status === "consumido" || item.status === "descartado") {
            return false;
          }
          const alert = getFreezerExpiryAlert(item, now);
          if (alert.daysRemaining === null) return false;
          return alert.daysRemaining <= maxDays;
        });
      }

      const formatted = items.map((item) => formatFreezerItemForMcp(item, now));
      const totalPortions =
        Math.round(formatted.reduce((acc, item) => acc + item.porcoes_disponiveis, 0) * 100) / 100;

      return jsonTextResult({
        group_id: groupId,
        group_name: groupName ?? null,
        total_itens: formatted.length,
        total_porcoes: totalPortions,
        itens: formatted,
      });
    },
  );

  mcpServer.registerTool(
    "add_freezer_item",
    {
      title: "Add Freezer Item",
      description:
        "Cadastra um produto congelado diretamente no freezer, SEM gerar registro financeiro de compra. Use quando: cadastrar preparo caseiro/marmitas feitas em casa (origem 'caseiro'), sobras congeladas ou carga inicial de congelados já existentes no freezer sem compra nova. Não use quando: o item congelado veio de uma compra nova ou compra recente — nesses casos, use o fluxo de compra (add_item_to_list com destino 'freezer' ou categoria 'Congelados' -> mark_item_as_bought -> finalize_shopping_list), ou add_item_to_closed_list se pertence a uma compra já fechada no histórico.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        nome: z.string().min(1).describe("Nome do alimento ou preparo congelado"),
        origem: FREEZER_ORIGIN_SCHEMA.optional()
          .default("caseiro")
          .describe("Origem do produto: caseiro ou industrializado"),
        categoria_freezer: FREEZER_CATEGORY_SCHEMA.optional()
          .default("outros")
          .describe("Categoria do freezer usada para presets de validade"),
        tags: z.array(z.string()).optional().default([]).describe("Tags opcionais do item"),
        data_congelamento: z
          .string()
          .optional()
          .describe("Data de congelamento YYYY-MM-DD (padrao: hoje)"),
        validade_congelado: z
          .string()
          .optional()
          .describe(
            "Data de validade no freezer YYYY-MM-DD. Se omitida, e calculada automaticamente conforme a categoria",
          ),
        dias_validade_descongelado: z
          .number()
          .int()
          .min(0)
          .max(365)
          .optional()
          .describe(
            "Dias seguros na geladeira apos descongelamento. Se omitido, usa o preset da categoria",
          ),
        quantidade: z
          .number()
          .min(0)
          .max(100000)
          .optional()
          .default(1)
          .describe("Quantidade de recipientes/unidades (padrao: 1)"),
        unidade: FREEZER_UNIT_SCHEMA.optional()
          .default("pote")
          .describe("Unidade de medida (pote, pct, un, kg, g, porcao)"),
        porcoes_por_recipiente: z
          .number()
          .int()
          .min(1)
          .max(1000)
          .optional()
          .default(1)
          .describe("Numero de porcoes por recipiente/unidade (padrao: 1)"),
        peso_estimado: z
          .number()
          .int()
          .min(0)
          .max(100000)
          .optional()
          .describe("Peso estimado em gramas (opcional)"),
        tipo_embalagem: FREEZER_PACKAGING_SCHEMA.optional()
          .default("pote_plastico")
          .describe("Tipo de embalagem utilizada"),
        compartimento: z
          .string()
          .optional()
          .default("gaveta_meio_1")
          .describe("Compartimento ou gaveta do freezer"),
        metodo_descongelamento: DEFROST_METHOD_SCHEMA.optional().describe(
          "Metodo preferencial de descongelamento. Se omitido, usa o preset da categoria",
        ),
        observacoes: z.string().nullable().optional().describe("Observacoes de preparo ou uso"),
      }),
    },
    async (
      args: Record<string, unknown>,
      extra: { authInfo?: AuthenticatedContext },
    ): Promise<McpToolResult> => {
      const context = extractWriteContext(extra);
      const { supabase, userId } = context;
      const typedArgs = args as {
        group_id?: string;
        nome?: string;
        origem?: FreezerOrigin;
        categoria_freezer?: FreezerCategory;
        tags?: string[];
        data_congelamento?: string;
        validade_congelado?: string;
        dias_validade_descongelado?: number;
        quantidade?: number;
        unidade?: string;
        porcoes_por_recipiente?: number;
        peso_estimado?: number | null;
        tipo_embalagem?: FreezerPackaging;
        compartimento?: string;
        metodo_descongelamento?: DefrostMethod;
        observacoes?: string | null;
      };

      const groupResolution = resolveGroupOrError(context.groups, typedArgs.group_id);
      if ("errorResult" in groupResolution) {
        return groupResolution.errorResult;
      }
      const { groupId } = groupResolution;

      const nome = (typedArgs.nome ?? "").trim();
      if (!nome) {
        return mcpErrorResult("INVALID_INPUT", "Informe o nome do produto congelado.");
      }

      const now = new Date();
      const dataCongelamento = typedArgs.data_congelamento?.trim() || formatLocalIsoDate(now);
      if (!isValidIsoDate(dataCongelamento)) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Parametro 'data_congelamento' invalido. Informe uma data no formato YYYY-MM-DD.",
        );
      }

      const categoria: FreezerCategory = typedArgs.categoria_freezer ?? "outros";
      const preset = FREEZER_CATEGORY_PRESETS[categoria] ?? FREEZER_CATEGORY_PRESETS.outros;

      const hasExplicitExpiry = Boolean(typedArgs.validade_congelado?.trim());
      const validadeCongelado = hasExplicitExpiry
        ? typedArgs.validade_congelado!.trim()
        : computeSuggestedFreezerExpiry(dataCongelamento, categoria);

      if (!isValidIsoDate(validadeCongelado)) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Parametro 'validade_congelado' invalido. Informe uma data no formato YYYY-MM-DD.",
        );
      }

      const rawQuantity = typedArgs.quantidade ?? 1;
      if (!Number.isFinite(rawQuantity) || rawQuantity < 0) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Informe uma quantidade valida (maior ou igual a zero).",
        );
      }

      const diasValidadeDescongelado =
        typedArgs.dias_validade_descongelado !== undefined
          ? Math.max(0, Math.round(typedArgs.dias_validade_descongelado))
          : preset.defrostedDays;

      const metodoDescongelamento: DefrostMethod =
        typedArgs.metodo_descongelamento ?? preset.defaultMethod;

      const porcoesPorRecipiente = Math.max(1, Math.round(typedArgs.porcoes_por_recipiente ?? 1));
      const pesoEstimado =
        typedArgs.peso_estimado !== undefined && typedArgs.peso_estimado !== null
          ? Math.max(0, Math.round(typedArgs.peso_estimado))
          : null;

      const insertPayload = {
        group_id: groupId,
        created_by: userId,
        nome,
        origem: typedArgs.origem ?? "caseiro",
        categoria_freezer: categoria,
        tags: normalizeTags(typedArgs.tags),
        data_congelamento: dataCongelamento,
        validade_congelado: validadeCongelado,
        dias_validade_descongelado: diasValidadeDescongelado,
        sugestao_automatica_validade: !hasExplicitExpiry,
        quantidade: roundQuantity(rawQuantity),
        unidade: normalizeFreezerUnit(typedArgs.unidade ?? "pote"),
        porcoes_por_recipiente: porcoesPorRecipiente,
        peso_estimado: pesoEstimado,
        tipo_embalagem: typedArgs.tipo_embalagem ?? "pote_plastico",
        compartimento: typedArgs.compartimento?.trim() || "gaveta_meio_1",
        status: "congelado" as FreezerStatus,
        data_inicio_descongelamento: null,
        limite_consumo_descongelado: null,
        metodo_descongelamento: metodoDescongelamento,
        observacoes: typedArgs.observacoes?.trim() ? typedArgs.observacoes.trim() : null,
      };

      const { data, error } = await supabase
        .from("freezer_items")
        .insert(insertPayload)
        .select("*")
        .single();

      if (error || !data) {
        return mcpDatabaseErrorResult(
          "add_freezer_item",
          `Falha ao cadastrar item congelado '${nome}'.`,
          error,
        );
      }

      const created = mapRowToFreezerItem(data as FreezerItemRow);
      return jsonTextResult({
        mensagem: `Item congelado '${created.nome}' cadastrado com validade ate ${created.validade_congelado}.`,
        item: formatFreezerItemForMcp(created, now),
      });
    },
  );

  mcpServer.registerTool(
    "start_freezer_thaw",
    {
      title: "Start Freezer Thaw",
      description:
        "Inicia o descongelamento de um item com status 'congelado', registrando início, método e prazo limite na geladeira. Use quando: tirar item do freezer para descongelar. Não use quando: consumir porções ou alterar status para pronto/consumido/descartado (use update_freezer_item_status).",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        item_id: z.string().uuid().describe("UUID do item congelado"),
        metodo_descongelamento: DEFROST_METHOD_SCHEMA.optional().describe(
          "Metodo de descongelamento (opcional; mantem o atual se omitido)",
        ),
        dias_validade_descongelado: z
          .number()
          .int()
          .min(0)
          .max(365)
          .optional()
          .describe("Sobrescreve os dias seguros de consumo apos descongelamento (opcional)"),
      }),
    },
    async (
      args: Record<string, unknown>,
      extra: { authInfo?: AuthenticatedContext },
    ): Promise<McpToolResult> => {
      const context = extractWriteContext(extra);
      const { supabase } = context;
      const typedArgs = args as {
        group_id?: string;
        item_id: string;
        metodo_descongelamento?: DefrostMethod;
        dias_validade_descongelado?: number;
      };

      const groupResolution = resolveGroupOrError(context.groups, typedArgs.group_id);
      if ("errorResult" in groupResolution) {
        return groupResolution.errorResult;
      }
      const { groupId } = groupResolution;

      const { data: existingRow, error: fetchError } = await supabase
        .from("freezer_items")
        .select("*")
        .eq("id", typedArgs.item_id)
        .eq("group_id", groupId)
        .maybeSingle();

      if (fetchError) {
        return mcpDatabaseErrorResult(
          "freezer.fetchItem",
          "Falha ao localizar item do freezer.",
          fetchError,
        );
      }
      if (!existingRow) {
        return mcpErrorResult(
          "NOT_FOUND",
          `Item congelado nao encontrado no grupo especificado (ID: ${typedArgs.item_id}).`,
        );
      }

      const existing = mapRowToFreezerItem(existingRow as FreezerItemRow);
      if (existing.status !== "congelado") {
        const deadlineDetail = existing.limite_consumo_descongelado
          ? ` (prazo limite original: ${existing.limite_consumo_descongelado})`
          : "";
        return mcpErrorResult(
          "CONFLICT",
          `Nao e possivel iniciar descongelamento do item '${existing.nome}' pois seu status atual e '${existing.status}'${deadlineDetail}. Apenas itens com status 'congelado' podem iniciar descongelamento.`,
        );
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const effectiveDefrostDays =
        typedArgs.dias_validade_descongelado !== undefined
          ? Math.max(0, Math.round(typedArgs.dias_validade_descongelado))
          : existing.dias_validade_descongelado;
      const limiteConsumo = computeDefrostDeadlineIso(nowIso, effectiveDefrostDays);
      const metodo = typedArgs.metodo_descongelamento ?? existing.metodo_descongelamento;

      const { data: updatedRow, error: updateError } = await supabase
        .from("freezer_items")
        .update({
          status: "descongelando",
          data_inicio_descongelamento: nowIso,
          limite_consumo_descongelado: limiteConsumo,
          metodo_descongelamento: metodo,
          dias_validade_descongelado: effectiveDefrostDays,
        })
        .eq("id", typedArgs.item_id)
        .eq("group_id", groupId)
        .eq("status", "congelado")
        .select("*")
        .maybeSingle();

      if (updateError) {
        return mcpDatabaseErrorResult(
          "start_freezer_thaw.update",
          `Falha ao iniciar descongelamento do item '${existing.nome}'.`,
          updateError,
        );
      }
      if (!updatedRow) {
        return mcpErrorResult(
          "CONFLICT",
          `Conflito de atualizacao concorrente ao iniciar descongelamento de '${existing.nome}'. Tente novamente.`,
        );
      }

      const updated = mapRowToFreezerItem(updatedRow as FreezerItemRow);
      return jsonTextResult({
        mensagem: `Descongelamento iniciado para '${updated.nome}' (${updated.metodo_descongelamento}). Prazo limite para consumo: ${updated.limite_consumo_descongelado}.`,
        item: formatFreezerItemForMcp(updated, now),
      });
    },
  );

  mcpServer.registerTool(
    "update_freezer_item_status",
    {
      title: "Update Freezer Item Status or Consume Portions",
      description:
        "Consome porções de um item congelado (abatendo quantidade e promovendo para 'consumido' ao zerar) ou altera status (pronto, consumido, descartado, congelado). Use quando: registrar consumo de porções ou finalizar/descartar o item. Não use quando: iniciar descongelamento de um item 'congelado' (use start_freezer_thaw para calcular o prazo seguro).",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        item_id: z.string().uuid().describe("UUID do item congelado"),
        status: FREEZER_STATUS_SCHEMA.optional().describe(
          "Novo status desejado (congelado, descongelando, pronto, consumido, descartado)",
        ),
        porcoes_consumidas: z
          .number()
          .min(MIN_CONSUMED_PORTIONS)
          .max(10000)
          .optional()
          .describe(
            "Quantidade de porcoes consumidas (minimo 0.01) para descontar proporcionalmente de porcoes_por_recipiente. Quando zerar, o status muda automaticamente para 'consumido'",
          ),
        observacoes: z
          .string()
          .nullable()
          .optional()
          .describe("Observacoes opcionais a atualizar no item"),
        incident_id: z
          .string()
          .uuid()
          .optional()
          .describe(
            "UUID opcional de um incidente (stock_incidents) para vincular ao descartar/atualizar o item",
          ),
      }),
    },
    async (
      args: Record<string, unknown>,
      extra: { authInfo?: AuthenticatedContext },
    ): Promise<McpToolResult> => {
      const context = extractWriteContext(extra);
      const { supabase } = context;
      const typedArgs = args as {
        group_id?: string;
        item_id: string;
        status?: FreezerStatus;
        porcoes_consumidas?: number;
        observacoes?: string | null;
        incident_id?: string;
      };

      const groupResolution = resolveGroupOrError(context.groups, typedArgs.group_id);
      if ("errorResult" in groupResolution) {
        return groupResolution.errorResult;
      }
      const { groupId } = groupResolution;

      if (!typedArgs.status && typedArgs.porcoes_consumidas === undefined) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Informe 'status' ou 'porcoes_consumidas' para atualizar o item congelado.",
        );
      }

      if (
        typedArgs.porcoes_consumidas !== undefined &&
        (!Number.isFinite(typedArgs.porcoes_consumidas) ||
          typedArgs.porcoes_consumidas < MIN_CONSUMED_PORTIONS)
      ) {
        return mcpErrorResult(
          "INVALID_INPUT",
          `Parametro 'porcoes_consumidas' deve ser um numero maior ou igual a ${MIN_CONSUMED_PORTIONS}.`,
        );
      }

      if (
        typedArgs.porcoes_consumidas !== undefined &&
        (typedArgs.status === "descartado" || typedArgs.status === "congelado")
      ) {
        return mcpErrorResult(
          "INVALID_INPUT",
          `Combinacao contraditoria: nao e possivel informar 'porcoes_consumidas' junto com status '${typedArgs.status}'.`,
        );
      }

      const { data: existingRow, error: fetchError } = await supabase
        .from("freezer_items")
        .select("*")
        .eq("id", typedArgs.item_id)
        .eq("group_id", groupId)
        .maybeSingle();

      if (fetchError) {
        return mcpDatabaseErrorResult(
          "freezer.fetchItem",
          "Falha ao localizar item do freezer.",
          fetchError,
        );
      }
      if (!existingRow) {
        return mcpErrorResult(
          "NOT_FOUND",
          `Item congelado nao encontrado no grupo especificado (ID: ${typedArgs.item_id}).`,
        );
      }

      const existing = mapRowToFreezerItem(existingRow as FreezerItemRow);
      if (typedArgs.status === "descongelando" && existing.status === "congelado") {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Para iniciar o descongelamento de um item 'congelado' e calcular o prazo limite seguro, utilize a tool 'start_freezer_thaw'.",
        );
      }

      const now = new Date();
      const nowIso = now.toISOString();

      let nextQty = existing.quantidade;
      let nextStatus: FreezerStatus = typedArgs.status ?? existing.status;

      if (typedArgs.porcoes_consumidas !== undefined) {
        if (
          existing.status === "consumido" ||
          existing.status === "descartado" ||
          existing.quantidade <= 0
        ) {
          return mcpErrorResult(
            "CONFLICT",
            `Nao e possivel consumir porcoes de '${existing.nome}' pois o item esta com status '${existing.status}' e saldo ${existing.quantidade}.`,
          );
        }

        const portionsPerUnit = Math.max(1, existing.porcoes_por_recipiente || 1);
        const currentPortions = getTotalAvailablePortions(existing);
        const nextPortions = Math.max(0, currentPortions - typedArgs.porcoes_consumidas);
        nextQty =
          nextPortions <= MIN_QUANTITY_STEP
            ? 0
            : roundQuantity(nextPortions / portionsPerUnit);

        if (existing.quantidade > 0 && nextQty >= existing.quantidade) {
          nextQty = roundQuantity(Math.max(0, existing.quantidade - MIN_QUANTITY_STEP));
        }

        if (nextQty <= 0) {
          if (typedArgs.status && typedArgs.status !== "consumido") {
            return mcpErrorResult(
              "INVALID_INPUT",
              `Combinacao contraditoria: o consumo zerou o saldo de '${existing.nome}', incompativel com status '${typedArgs.status}'.`,
            );
          }
          nextStatus = "consumido";
        } else if (typedArgs.status === "consumido") {
          return mcpErrorResult(
            "INVALID_INPUT",
            `Combinacao contraditoria: o consumo de ${typedArgs.porcoes_consumidas} porcao(oes) ainda deixa saldo restante (${nextQty} ${existing.unidade}), incompativel com status 'consumido'.`,
          );
        }
      } else if (nextStatus === "consumido") {
        nextQty = 0;
      }

      let defrostStart = existing.data_inicio_descongelamento;
      let defrostDeadline = existing.limite_consumo_descongelado;

      if (nextStatus === "descongelando" || nextStatus === "pronto") {
        if (!defrostStart) {
          defrostStart = nowIso;
        }
        if (!defrostDeadline) {
          defrostDeadline = computeDefrostDeadlineIso(
            defrostStart,
            existing.dias_validade_descongelado,
          );
        }
      } else if (nextStatus === "congelado") {
        defrostStart = null;
        defrostDeadline = null;
      }

      const updatePayload: Record<string, unknown> = {
        status: nextStatus,
        quantidade: nextQty,
        data_inicio_descongelamento: defrostStart,
        limite_consumo_descongelado: defrostDeadline,
      };

      if (typedArgs.incident_id !== undefined) {
        const { data: incidentRow, error: incidentError } = await supabase
          .from("stock_incidents")
          .select("id, group_id")
          .eq("id", typedArgs.incident_id)
          .eq("group_id", groupId)
          .maybeSingle();

        if (incidentError) {
          return mcpDatabaseErrorResult(
            "update_freezer_item_status.fetchIncident",
            "Falha ao validar incidente vinculado.",
            incidentError,
          );
        }
        if (!incidentRow) {
          return mcpErrorResult(
            "NOT_FOUND",
            `Incidente nao encontrado no grupo especificado (ID: ${typedArgs.incident_id}).`,
          );
        }
        updatePayload.incident_id = typedArgs.incident_id;
      }

      if (typedArgs.observacoes !== undefined) {
        updatePayload.observacoes = typedArgs.observacoes?.trim()
          ? typedArgs.observacoes.trim()
          : null;
      }

      const { data: updatedRow, error: updateError } = await supabase
        .from("freezer_items")
        .update(updatePayload)
        .eq("id", typedArgs.item_id)
        .eq("group_id", groupId)
        .eq("updated_at", existing.updated_at)
        .select("*")
        .maybeSingle();

      if (updateError) {
        return mcpDatabaseErrorResult(
          "update_freezer_item_status.update",
          `Falha ao atualizar item congelado '${existing.nome}'.`,
          updateError,
        );
      }
      if (!updatedRow) {
        return mcpErrorResult(
          "CONFLICT",
          `Conflito de atualizacao concorrente ao atualizar '${existing.nome}'. Consulte o item novamente e repita a operacao.`,
        );
      }

      const updated = mapRowToFreezerItem(updatedRow as FreezerItemRow);
      const formatted = formatFreezerItemForMcp(updated, now);

      const message =
        typedArgs.porcoes_consumidas !== undefined
          ? updated.status === "consumido"
            ? `Consumidas ${typedArgs.porcoes_consumidas} porcao(oes) de '${updated.nome}'. Saldo zerado e status atualizado para 'consumido'.`
            : `Consumidas ${typedArgs.porcoes_consumidas} porcao(oes) de '${updated.nome}'. Restam ${formatted.porcoes_disponiveis} porcao(oes) (${updated.quantidade} ${updated.unidade}).`
          : `Status de '${updated.nome}' atualizado para '${updated.status}'.`;

      return jsonTextResult({
        mensagem: message,
        item: formatted,
      });
    },
  );

  mcpServer.registerTool(
    "get_freezer_alerts",
    {
      title: "Get Freezer Alerts",
      description:
        "Retorna resumo consolidado de alertas do freezer: itens congelados vencidos, vencendo em breve e itens em descongelamento/prontos vencidos ou perto do limite de consumo na geladeira",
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
            "Janela em dias para alertas de itens congelados vencendo em breve (padrão: preferência configurada no perfil do usuário ou 7 dias)",
          ),
        urgent_hours: z
          .number()
          .int()
          .min(1)
          .max(168)
          .optional()
          .describe(
            "Janela curta em horas para alertas de itens descongelando/prontos na geladeira (padrão: preferência configurada no perfil do usuário ou 24h)",
          ),
      }),
    },
    async (
      args: Record<string, unknown>,
      extra: { authInfo?: AuthenticatedContext },
    ): Promise<McpToolResult> => {
      const context = extractContext(extra);
      const { supabase } = context;
      const typedArgs = args as {
        group_id?: string;
        expiring_in_days?: number;
        urgent_hours?: number;
      };

      const groupResolution = resolveGroupOrError(context.groups, typedArgs.group_id);
      if ("errorResult" in groupResolution) {
        return groupResolution.errorResult;
      }
      const { groupId, groupName } = groupResolution;

      const alertPrefs =
        typedArgs.expiring_in_days !== undefined && typedArgs.urgent_hours !== undefined
          ? { days: typedArgs.expiring_in_days, hours: typedArgs.urgent_hours }
          : await fetchUserExpiryAlertPreferences(context);
      const windowDays = typedArgs.expiring_in_days ?? alertPrefs.days;
      const defaultDefrostHours = DEFROST_URGENT_DAYS * 24;
      const urgentHours =
        typedArgs.urgent_hours ??
        (typedArgs.expiring_in_days !== undefined
          ? defaultDefrostHours
          : (alertPrefs.hours ?? defaultDefrostHours));
      const alertOptions: FreezerExpiryAlertOptions = {
        expiringSoonDays: windowDays,
        urgentHours,
      };

      const { data, error } = await supabase
        .from("freezer_items")
        .select("*")
        .eq("group_id", groupId)
        .in("status", ACTIVE_FREEZER_STATUSES)
        .order("validade_congelado", { ascending: true });

      if (error) {
        return mcpDatabaseErrorResult(
          "get_freezer_alerts",
          "Falha ao carregar alertas do freezer.",
          error,
        );
      }

      const now = new Date();
      const items = ((data ?? []) as FreezerItemRow[])
        .map(mapRowToFreezerItem)
        .filter((item) => item.quantidade > 0);
      const summary = computeFreezerSummary(items, now);

      const vencidosNoFreezer: FreezerItemMcpView[] = [];
      const vencendoNoFreezer: FreezerItemMcpView[] = [];
      const descongelandoVencidos: FreezerItemMcpView[] = [];
      const descongelandoUrgentes: FreezerItemMcpView[] = [];

      for (const item of items) {
        const alert = getFreezerExpiryAlert(item, now, alertOptions);

        if (item.status === "descongelando" || item.status === "pronto") {
          if (alert.reason === "defrost_expired") {
            descongelandoVencidos.push(formatFreezerItemForMcp(item, now, alertOptions));
          } else if (alert.reason === "defrost_urgent") {
            descongelandoUrgentes.push(formatFreezerItemForMcp(item, now, alertOptions));
          }
          continue;
        }

        const daysRemaining = getFrozenDaysRemaining(item, now);
        if (daysRemaining === null) continue;

        if (daysRemaining <= 0) {
          vencidosNoFreezer.push(formatFreezerItemForMcp(item, now, alertOptions));
        } else if (daysRemaining <= windowDays) {
          const formatted = formatFreezerItemForMcp(item, now, alertOptions);
          if (formatted.alerta.reason === "none") {
            formatted.alerta = {
              level: "warning",
              reason: "freezer_expiring",
              label:
                daysRemaining === 1 ? "Vence amanha no freezer" : `Vence em ${daysRemaining}d`,
              daysRemaining,
            };
          }
          vencendoNoFreezer.push(formatted);
        }
      }

      const totalAlertas =
        vencidosNoFreezer.length +
        vencendoNoFreezer.length +
        descongelandoVencidos.length +
        descongelandoUrgentes.length;

      return jsonTextResult({
        group_id: groupId,
        group_name: groupName ?? null,
        janela_dias: windowDays,
        janela_horas_urgencia: urgentHours,
        resumo: {
          total_itens_ativos: summary.totalItems,
          total_porcoes_disponiveis: summary.totalPortions,
          em_descongelamento: summary.defrostingCount,
          prontos_para_consumo: summary.readyCount,
          total_alertas: totalAlertas,
        },
        vencidos_no_freezer: vencidosNoFreezer,
        vencendo_no_freezer: vencendoNoFreezer,
        descongelando_vencidos: descongelandoVencidos,
        descongelando_urgentes: descongelandoUrgentes,
      });
    },
  );
};
