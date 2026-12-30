import { z } from "zod";
import { DEFAULT_CHANGELOG_LIMIT } from "../../domain/changelog";
import {
  DEFROST_METHOD_LABELS,
  FREEZER_CATEGORY_PRESETS,
  FREEZER_COMPARTMENT_LABELS,
  FREEZER_ORIGIN_LABELS,
  FREEZER_PACKAGING_LABELS,
  FREEZER_STATUS_LABELS,
  FREEZER_UNIT_OPTIONS,
} from "../../domain/freezerRules";
import { buildAppUpdatesPayload, getCurrentAppVersion } from "../../lib/appUpdates";
import {
  buildAttendedSuggestionsContextPayload,
  type UserSuggestion,
} from "../../domain/suggestions";
import { UNITS } from "../../types/inventory.types";
import {
  DEFAULT_EXPIRY_ALERT_DAYS,
  normalizeExpiryAlertWindow,
  type ExpiryAlertWindow,
} from "../../utils/stockStatus";
import { BEVERAGE_ENUMS_CONTEXT } from "./beverages";
import { type AuthenticatedContext } from "../auth";
import { extractContext, extractWriteContext } from "../context";
import { GROUP_ID_DESCRIPTION } from "../pagination";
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

const WRITE_IDEMPOTENT_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
} as const;

interface McpServerLike {
  registerTool: (name: string, config: unknown, handler: unknown) => void;
}

interface ProfileContextRow {
  last_seen_mcp_version?: string | null;
  expiry_alert_days?: number | null;
  expiry_alert_hours?: number | null;
}

interface ProfileContextData {
  lastSeenMcpVersion: string | null;
  alertWindow: ExpiryAlertWindow;
}

const DEFAULT_PROFILE_CONTEXT: ProfileContextData = {
  lastSeenMcpVersion: null,
  alertWindow: { days: DEFAULT_EXPIRY_ALERT_DAYS, hours: null },
};

const fetchProfileContext = async (
  context: AuthenticatedContext,
): Promise<ProfileContextData> => {
  if (!context.userId || typeof context.supabase?.from !== "function") {
    return DEFAULT_PROFILE_CONTEXT;
  }

  try {
    const { data, error } = await context.supabase
      .from("profiles")
      .select("last_seen_mcp_version, expiry_alert_days, expiry_alert_hours")
      .eq("id", context.userId);

    if (error) {
      const msg = (error.message ?? "").toLowerCase();
      if (
        error.code === "42703" ||
        error.code === "PGRST204" ||
        msg.includes("expiry_alert_")
      ) {
        const fallbackRes = await context.supabase
          .from("profiles")
          .select("last_seen_mcp_version")
          .eq("id", context.userId);
        if (!fallbackRes.error) {
          const fallbackRow = (
            Array.isArray(fallbackRes.data) ? fallbackRes.data[0] : fallbackRes.data
          ) as ProfileContextRow | null | undefined;
          return {
            lastSeenMcpVersion:
              typeof fallbackRow?.last_seen_mcp_version === "string" &&
              fallbackRow.last_seen_mcp_version.trim()
                ? fallbackRow.last_seen_mcp_version.trim()
                : null,
            alertWindow: { days: DEFAULT_EXPIRY_ALERT_DAYS, hours: null },
          };
        }
      }
      console.warn("[MCP] Nao foi possivel carregar contexto do perfil:", error);
      return DEFAULT_PROFILE_CONTEXT;
    }

    const row = (Array.isArray(data) ? data[0] : data) as ProfileContextRow | null | undefined;
    return {
      lastSeenMcpVersion:
        typeof row?.last_seen_mcp_version === "string" && row.last_seen_mcp_version.trim()
          ? row.last_seen_mcp_version.trim()
          : null,
      alertWindow: normalizeExpiryAlertWindow({
        days: row?.expiry_alert_days,
        hours: row?.expiry_alert_hours,
      }),
    };
  } catch (err) {
    console.warn("[MCP] Falha inesperada ao consultar contexto do perfil:", err);
    return DEFAULT_PROFILE_CONTEXT;
  }
};

const fetchUnreadAttendedSuggestions = async (
  context: AuthenticatedContext,
): Promise<UserSuggestion[]> => {
  if (!context.userId || typeof context.supabase?.from !== "function") {
    return [];
  }

  try {
    const query = context.supabase
      .from("user_suggestions")
      .select(
        "id, user_id, type, title, description, status, resolution_note, resolved_in_version, app_version, resolved_at, resolved_by, notified_seen_at, created_at, updated_at",
      )
      .eq("user_id", context.userId)
      .eq("status", "atendida")
      .is("notified_seen_at", null);

    const { data, error } = await query;
    if (error) {
      return [];
    }

    return (Array.isArray(data) ? data : []) as UserSuggestion[];
  } catch {
    return [];
  }
};

const buildSortedUniqueStrings = (values: Array<string | null | undefined>): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const trimmed = typeof raw === "string" ? raw.trim() : "";
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result.sort((a, b) => a.localeCompare(b, "pt-BR"));
};

/**
 * Registers the lightweight `get_context`, `get_app_updates`, and `mark_app_updates_seen` MCP tools
 * for discovering accessible groups, existing stock categories/units, domain enums, and app updates.
 *
 * @param server - MCP server instance exposing `registerTool`.
 * @returns Nothing.
 * @example
 * registerContextTools(mcpServer);
 */
export const registerContextTools = (server: unknown): void => {
  (server as McpServerLike).registerTool(
    "get_context",
    {
      title: "Get Context",
      description:
        "Retorna contexto leve do ambiente: grupos acessíveis, categorias existentes no estoque, unidades usadas, preferências de alerta de validade, enums válidos de estoque, freezer e bebidas (Adega), novidades do aplicativo (app_updates) e sugestões atendidas pendentes de leitura (attended_suggestions).",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractContext(extra);
      const { supabase } = context;
      const requestedGroupId = (args as { group_id?: string }).group_id;

      const gruposAcessiveis = (context.groups ?? []).map((g) => ({
        id: g.id,
        nome: g.nome,
      }));

      let activeGroupId: string | null = null;
      let activeGroupName: string | null = null;
      if (requestedGroupId) {
        const groupResolution = resolveGroupOrError(context.groups, requestedGroupId);
        if ("errorResult" in groupResolution) {
          return groupResolution.errorResult;
        }
        activeGroupId = groupResolution.groupId;
        activeGroupName = groupResolution.groupName ?? null;
      } else if (gruposAcessiveis.length === 1) {
        activeGroupId = gruposAcessiveis[0].id;
        activeGroupName = gruposAcessiveis[0].nome ?? null;
      }

      let categoriasEstoque: string[] = [];
      let unidadesUsadas: string[] = [];

      if (activeGroupId) {
        const { data, error } = await supabase
          .from("stock_items")
          .select("categoria, unidade")
          .eq("group_id", activeGroupId);

        if (error) {
          console.error("[MCP] Falha ao carregar contexto do estoque:", error);
          return mcpErrorResult(
            "DATABASE_ERROR",
            "Falha ao carregar contexto do estoque.",
          );
        }

        const rows = (Array.isArray(data) ? data : []) as Array<{
          categoria?: string | null;
          unidade?: string | null;
        }>;
        categoriasEstoque = buildSortedUniqueStrings(rows.map((r) => r.categoria));
        unidadesUsadas = buildSortedUniqueStrings(rows.map((r) => r.unidade));
      }

      const [profileContext, unreadAttendedSuggestions] = await Promise.all([
        fetchProfileContext(context),
        fetchUnreadAttendedSuggestions(context),
      ]);

      return mcpJsonResult({
        grupos_acessiveis: gruposAcessiveis,
        grupo_ativo_id: activeGroupId,
        grupo_ativo_nome: activeGroupName,
        categorias_estoque: categoriasEstoque,
        unidades_usadas: unidadesUsadas,
        unidades_estoque: UNITS,
        preferencias_alerta: {
          dias_antecedencia: profileContext.alertWindow.days,
          horas_antecedencia: profileContext.alertWindow.hours,
        },
        freezer: {
          categorias: Object.entries(FREEZER_CATEGORY_PRESETS).map(([value, preset]) => ({
            value,
            label: preset.label,
            default_frozen_days: preset.frozenDays,
            default_defrost_days: preset.defrostedDays,
          })),
          embalagens: Object.entries(FREEZER_PACKAGING_LABELS).map(([value, label]) => ({
            value,
            label,
          })),
          compartimentos: Object.entries(FREEZER_COMPARTMENT_LABELS).map(([value, label]) => ({
            value,
            label,
          })),
          unidades: FREEZER_UNIT_OPTIONS,
          origens: Object.entries(FREEZER_ORIGIN_LABELS).map(([value, label]) => ({
            value,
            label,
          })),
          status: Object.entries(FREEZER_STATUS_LABELS).map(([value, label]) => ({
            value,
            label,
          })),
          metodos_descongelamento: Object.entries(DEFROST_METHOD_LABELS).map(([value, label]) => ({
            value,
            label,
          })),
        },
        bebidas: BEVERAGE_ENUMS_CONTEXT,
        app_updates: buildAppUpdatesPayload(profileContext.lastSeenMcpVersion),
        attended_suggestions: buildAttendedSuggestionsContextPayload(unreadAttendedSuggestions),
      });
    },
  );

  (server as McpServerLike).registerTool(
    "get_app_updates",
    {
      title: "Get App Updates",
      description:
        "Use quando o usuário perguntar o que há de novo no MeuEstoque ou para consultar destaques relevantes não lidos (destaques_para_usuario). Se houver novidades não lidas, comente em uma linha, de forma descontraída, apenas o que muda o uso do app.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe("Quantidade máxima de destaques/versões recentes a retornar (padrão: 5, máximo: 20)."),
        include_technical: z
          .boolean()
          .optional()
          .describe("Se true, inclui também recent_releases completo com fixes técnicos (padrão: false)."),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractContext(extra);
      const typed = args as { limit?: number; include_technical?: boolean };
      const limit = typeof typed.limit === "number" ? typed.limit : DEFAULT_CHANGELOG_LIMIT;
      const profileContext = await fetchProfileContext(context);

      return mcpJsonResult(
        buildAppUpdatesPayload(profileContext.lastSeenMcpVersion, limit, {
          includeTechnical: typed.include_technical === true,
        }),
      );
    },
  );

  (server as McpServerLike).registerTool(
    "mark_app_updates_seen",
    {
      title: "Mark App Updates Seen",
      description:
        "Registra em profiles.last_seen_mcp_version que o usuário já foi avisado sobre as novidades da versão atual do MeuEstoque no MCP.",
      annotations: WRITE_IDEMPOTENT_ANNOTATIONS,
      inputSchema: z.object({
        version: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Versão a registrar como vista no MCP (padrão: versão atual do aplicativo)."),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const currentVersion = getCurrentAppVersion();
      const rawVersion = (args as { version?: string }).version;
      const targetVersion =
        typeof rawVersion === "string" && rawVersion.trim().length > 0
          ? rawVersion.trim()
          : currentVersion;

      const { error } = await context.supabase
        .from("profiles")
        .update({ last_seen_mcp_version: targetVersion })
        .eq("id", context.userId);

      if (error) {
        return mcpDatabaseErrorResult(
          "mark_app_updates_seen",
          "Falha ao registrar versão vista no perfil.",
          error,
        );
      }

      return mcpJsonResult({
        success: true,
        last_seen_mcp_version: targetVersion,
        current_version: currentVersion,
      });
    },
  );
};
