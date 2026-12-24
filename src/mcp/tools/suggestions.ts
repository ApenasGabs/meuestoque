import { z } from "zod";
import {
  SUGGESTION_DESCRIPTION_MAX_LENGTH,
  SUGGESTION_DESCRIPTION_MIN_LENGTH,
  SUGGESTION_RESOLUTION_NOTE_MAX_LENGTH,
  SUGGESTION_STATUSES,
  SUGGESTION_TITLE_MAX_LENGTH,
  SUGGESTION_TITLE_MIN_LENGTH,
  SUGGESTION_TYPES,
  type SuggestionStatus,
  type SuggestionType,
  type UserSuggestion,
} from "../../domain/suggestions";
import { getCurrentAppVersion } from "../../lib/appUpdates";
import { type AuthenticatedContext } from "../auth";
import { extractContext, extractWriteContext } from "../context";
import { mcpDatabaseErrorResult, mcpErrorResult, mcpJsonResult } from "../responses";

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
} as const;

const WRITE_NON_IDEMPOTENT_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
} as const;

const WRITE_IDEMPOTENT_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
} as const;

const SUGGESTION_SELECT =
  "id, user_id, type, title, description, status, resolution_note, resolved_in_version, app_version, resolved_at, resolved_by, notified_seen_at, created_at, updated_at";

interface McpServerLike {
  registerTool: (name: string, config: unknown, handler: unknown) => void;
}

interface ProfileAdminRow {
  is_admin?: boolean | null;
}

const isUserAdmin = async (context: AuthenticatedContext): Promise<boolean> => {
  if (!context.userId || typeof context.supabase?.from !== "function") {
    return false;
  }

  const { data, error } = await context.supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", context.userId);

  if (error) {
    return false;
  }

  const row = (Array.isArray(data) ? data[0] : data) as ProfileAdminRow | null | undefined;
  return Boolean(row?.is_admin);
};

/**
 * Registers user and admin suggestion MCP tools (`create_suggestion`, `list_my_suggestions`,
 * `mark_suggestion_notification_seen`, and `manage_suggestions`).
 *
 * @param server - MCP server instance exposing `registerTool`.
 * @returns Nothing.
 */
export const registerSuggestionTools = (server: unknown): void => {
  (server as McpServerLike).registerTool(
    "create_suggestion",
    {
      title: "Create Suggestion",
      description:
        "Registra uma sugestão, melhoria ou correção de bug do usuário autenticado. Quando for atendida, o usuário será notificado no app e no MCP.",
      annotations: WRITE_NON_IDEMPOTENT_ANNOTATIONS,
      inputSchema: z.object({
        type: z
          .enum(SUGGESTION_TYPES)
          .default("sugestao")
          .describe("Tipo do registro: 'sugestao', 'melhoria' ou 'bug'."),
        title: z
          .string()
          .trim()
          .min(SUGGESTION_TITLE_MIN_LENGTH)
          .max(SUGGESTION_TITLE_MAX_LENGTH)
          .describe("Título curto e claro da sugestão, melhoria ou bug."),
        description: z
          .string()
          .trim()
          .min(SUGGESTION_DESCRIPTION_MIN_LENGTH)
          .max(SUGGESTION_DESCRIPTION_MAX_LENGTH)
          .describe("Descrição detalhada da ideia, melhoria ou passo a passo do bug."),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { type, title, description } = args as {
        type: SuggestionType;
        title: string;
        description: string;
      };

      const { data, error } = await context.supabase
        .from("user_suggestions")
        .insert({
          user_id: context.userId,
          type,
          title: title.trim(),
          description: description.trim(),
          status: "aberta",
          app_version: getCurrentAppVersion(),
        })
        .select(SUGGESTION_SELECT)
        .single();

      if (error || !data) {
        return mcpDatabaseErrorResult("create_suggestion", "Falha ao registrar sugestão.", error);
      }

      return mcpJsonResult({
        success: true,
        message: "Sugestão registrada com sucesso. Você será notificado quando for atendida.",
        suggestion: data as UserSuggestion,
      });
    },
  );

  (server as McpServerLike).registerTool(
    "list_my_suggestions",
    {
      title: "List My Suggestions",
      description:
        "Lista as sugestões, melhorias e bugs registrados pelo usuário autenticado, incluindo status e nota de atendimento.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        status: z
          .enum(SUGGESTION_STATUSES)
          .optional()
          .describe("Filtrar por status: 'aberta', 'em_analise', 'atendida' ou 'arquivada'."),
        type: z
          .enum(SUGGESTION_TYPES)
          .optional()
          .describe("Filtrar por tipo: 'sugestao', 'melhoria' ou 'bug'."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("Máximo de itens retornados (padrão: 20, máximo: 100)."),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractContext(extra);
      const { status, type, limit = 20 } = args as {
        status?: SuggestionStatus;
        type?: SuggestionType;
        limit?: number;
      };

      let query = context.supabase
        .from("user_suggestions")
        .select(SUGGESTION_SELECT)
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (status) {
        query = query.eq("status", status);
      }
      if (type) {
        query = query.eq("type", type);
      }

      const { data, error } = await query;
      if (error) {
        return mcpDatabaseErrorResult("list_my_suggestions", "Falha ao listar sugestões.", error);
      }

      const items = (Array.isArray(data) ? data : []) as UserSuggestion[];
      const unreadAttendedCount = items.filter(
        (item) => item.status === "atendida" && item.notified_seen_at === null,
      ).length;

      return mcpJsonResult({
        total: items.length,
        unread_attended_count: unreadAttendedCount,
        suggestions: items,
      });
    },
  );

  (server as McpServerLike).registerTool(
    "mark_suggestion_notification_seen",
    {
      title: "Mark Suggestion Notification Seen",
      description:
        "Marca uma ou todas as sugestões atendidas do usuário autenticado como vistas (preenche notified_seen_at).",
      annotations: WRITE_IDEMPOTENT_ANNOTATIONS,
      inputSchema: z.object({
        suggestion_ids: z
          .array(z.string().uuid())
          .min(1)
          .max(50)
          .optional()
          .describe(
            "IDs específicos das sugestões atendidas a confirmar leitura. Se omitido, marca todas as pendentes.",
          ),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { suggestion_ids } = args as { suggestion_ids?: string[] };
      const seenAt = new Date().toISOString();

      let query = context.supabase
        .from("user_suggestions")
        .update({ notified_seen_at: seenAt })
        .eq("user_id", context.userId)
        .eq("status", "atendida")
        .is("notified_seen_at", null);

      if (suggestion_ids && suggestion_ids.length > 0) {
        query = query.in("id", suggestion_ids);
      }

      const { data, error } = await query.select("id");
      if (error) {
        return mcpDatabaseErrorResult(
          "mark_suggestion_notification_seen",
          "Falha ao confirmar leitura das sugestões atendidas.",
          error,
        );
      }

      const updatedIds = (Array.isArray(data) ? data : []).map(
        (row) => (row as { id: string }).id,
      );

      return mcpJsonResult({
        success: true,
        notified_seen_at: seenAt,
        marked_count: updatedIds.length,
        marked_ids: updatedIds,
      });
    },
  );

  (server as McpServerLike).registerTool(
    "manage_suggestions",
    {
      title: "Manage Suggestions (Admin)",
      description:
        "Ferramenta administrativa (exige profiles.is_admin = true) para listar sugestões de todos os usuários ou atualizar status/marcar como atendida com nota de retorno.",
      annotations: WRITE_IDEMPOTENT_ANNOTATIONS,
      inputSchema: z.object({
        action: z
          .enum(["list", "update"])
          .describe("'list' para listar sugestões de todos os usuários; 'update' para atualizar status/nota."),
        suggestion_id: z
          .string()
          .uuid()
          .optional()
          .describe("Obrigatório quando action = 'update'."),
        status: z
          .enum(SUGGESTION_STATUSES)
          .optional()
          .describe("Novo status (obrigatório em 'update') ou filtro opcional em 'list'."),
        type: z
          .enum(SUGGESTION_TYPES)
          .optional()
          .describe("Filtro opcional por tipo quando action = 'list'."),
        resolution_note: z
          .string()
          .trim()
          .max(SUGGESTION_RESOLUTION_NOTE_MAX_LENGTH)
          .optional()
          .describe("Mensagem opcional enviada ao usuário quando atendida."),
        resolved_in_version: z
          .string()
          .trim()
          .max(40)
          .optional()
          .describe("Versão do app em que a sugestão foi atendida (ex: '1.47.0')."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("Limite de itens quando action = 'list' (padrão: 30)."),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const admin = await isUserAdmin(context);
      if (!admin) {
        return mcpErrorResult(
          "FORBIDDEN",
          "Apenas administradores (profiles.is_admin = true) podem gerenciar sugestões de outros usuários.",
        );
      }

      const {
        action,
        suggestion_id,
        status,
        type,
        resolution_note,
        resolved_in_version,
        limit = 30,
      } = args as {
        action: "list" | "update";
        suggestion_id?: string;
        status?: SuggestionStatus;
        type?: SuggestionType;
        resolution_note?: string;
        resolved_in_version?: string;
        limit?: number;
      };

      if (action === "list") {
        let query = context.supabase
          .from("user_suggestions")
          .select(SUGGESTION_SELECT)
          .order("created_at", { ascending: false })
          .limit(limit);

        if (status) {
          query = query.eq("status", status);
        }
        if (type) {
          query = query.eq("type", type);
        }

        const { data, error } = await query;
        if (error) {
          return mcpDatabaseErrorResult(
            "manage_suggestions.list",
            "Falha ao listar sugestões para administração.",
            error,
          );
        }

        const items = (Array.isArray(data) ? data : []) as UserSuggestion[];
        return mcpJsonResult({
          total: items.length,
          suggestions: items,
        });
      }

      if (!suggestion_id || !status) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Para action='update', informe 'suggestion_id' e 'status'.",
        );
      }

      const updatePayload: Record<string, unknown> = {
        status,
        resolved_in_version:
          status === "atendida"
            ? resolved_in_version?.trim() || getCurrentAppVersion()
            : null,
      };
      if (resolution_note !== undefined) {
        updatePayload.resolution_note = resolution_note.trim() || null;
      }

      const { data, error } = await context.supabase
        .from("user_suggestions")
        .update(updatePayload)
        .eq("id", suggestion_id)
        .select(SUGGESTION_SELECT)
        .single();

      if (error || !data) {
        return mcpDatabaseErrorResult(
          "manage_suggestions.update",
          "Falha ao atualizar a sugestão.",
          error,
        );
      }

      return mcpJsonResult({
        success: true,
        message:
          status === "atendida"
            ? "Sugestão marcada como atendida. O usuário será notificado automaticamente."
            : "Sugestão atualizada com sucesso.",
        suggestion: data as UserSuggestion,
      });
    },
  );
};
