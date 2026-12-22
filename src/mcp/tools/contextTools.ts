import { z } from "zod";
import {
  DEFROST_METHOD_LABELS,
  FREEZER_CATEGORY_PRESETS,
  FREEZER_COMPARTMENT_LABELS,
  FREEZER_ORIGIN_LABELS,
  FREEZER_PACKAGING_LABELS,
  FREEZER_STATUS_LABELS,
  FREEZER_UNIT_OPTIONS,
} from "../../domain/freezerRules";
import { UNITS } from "../../types/inventory.types";
import { BEVERAGE_ENUMS_CONTEXT } from "./beverages";
import { type AuthenticatedContext } from "../auth";
import { extractContext } from "../context";
import { GROUP_ID_DESCRIPTION } from "../pagination";
import { mcpErrorResult, mcpJsonResult, resolveGroupOrError } from "../responses";

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
} as const;

interface McpServerLike {
  registerTool: (name: string, config: unknown, handler: unknown) => void;
}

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
 * Registers the lightweight `get_context` MCP tool for discovering accessible groups,
 * existing stock categories/units, and valid domain enums.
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
        "Retorna contexto leve do ambiente: grupos acessíveis, categorias existentes no estoque, unidades usadas e enums válidos de estoque, freezer e bebidas (Adega).",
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

      return mcpJsonResult({
        grupos_acessiveis: gruposAcessiveis,
        grupo_ativo_id: activeGroupId,
        grupo_ativo_nome: activeGroupName,
        categorias_estoque: categoriasEstoque,
        unidades_usadas: unidadesUsadas,
        unidades_estoque: UNITS,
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
      });
    },
  );
};
