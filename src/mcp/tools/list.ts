import { z } from "zod";
import {
  canAdjustClosedListItem,
  computeRetroactiveItemAdjustment,
} from "../../domain/retroactivePurchaseAdjustment";
import { type AuthenticatedContext } from "../auth";
import { loadMcpProfileNamesByIds } from "../audit";
import { extractContext, extractWriteContext } from "../context";
import { GROUP_ID_DESCRIPTION } from "../pagination";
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

interface ListItemGroupRow {
  id: string;
  list_id: string;
  shopping_lists?:
    | { group_id?: string | null }
    | Array<{ group_id?: string | null }>
    | null;
}

const extractListGroupId = (row: ListItemGroupRow): string | null => {
  const joined = Array.isArray(row.shopping_lists)
    ? row.shopping_lists[0]
    : row.shopping_lists;
  return typeof joined?.group_id === "string" ? joined.group_id : null;
};

const verifyListItemGroupAccess = async (
  context: AuthenticatedContext,
  requestedGroupId: string | undefined,
  itemId: string,
): Promise<{ groupId: string; groupName?: string } | { errorResult: McpToolErrorResult }> => {
  const groupResolution = resolveGroupOrError(context.groups, requestedGroupId);
  if ("errorResult" in groupResolution) {
    return groupResolution;
  }
  const { groupId, groupName } = groupResolution;

  const { data: itemRow, error: fetchError } = await context.supabase
    .from("items")
    .select("id, list_id, shopping_lists!inner(group_id)")
    .eq("id", itemId)
    .maybeSingle();

  if (fetchError) {
    return {
      errorResult: mcpDatabaseErrorResult(
        "verifyListItemGroupAccess",
        "Falha ao consultar item da lista de compras.",
        fetchError,
      ),
    };
  }

  if (!itemRow) {
    return {
      errorResult: mcpErrorResult("NOT_FOUND", "Item da lista de compras não encontrado."),
    };
  }

  const itemGroupId = extractListGroupId(itemRow as ListItemGroupRow);
  if (itemGroupId !== groupId) {
    return {
      errorResult: mcpErrorResult(
        "GROUP_ACCESS_DENIED",
        "Acesso negado: o item informado não pertence ao grupo especificado.",
      ),
    };
  }

  return { groupId, groupName };
};

export const registerListTools = (server: unknown) => {
  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "get_shopping_list",
    {
      title: "Get Shopping List",
      description: "Retorna a lista de compras ativa (list_id e items, mesmo se vazia)",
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
      const { groupId, groupName } = groupResolution;

      const { data: activeList, error: listError } = await supabase
        .from("shopping_lists")
        .select("id")
        .eq("group_id", groupId)
        .eq("ativa", true)
        .limit(1)
        .maybeSingle();

      if (listError) {
        return mcpDatabaseErrorResult(
          "get_shopping_list.shopping_lists",
          "Falha ao consultar lista de compras ativa.",
          listError,
        );
      }

      if (!activeList) {
        return mcpJsonResult({
          group_id: groupId,
          group_name: groupName ?? null,
          list_id: null,
          items: [],
        });
      }

      const { data: items, error: itemsError } = await supabase
        .from("items")
        .select("id, nome, quantidade, categoria, comprado, preco, urgente")
        .eq("list_id", activeList.id)
        .order("criado_em", { ascending: true });

      if (itemsError) {
        return mcpDatabaseErrorResult(
          "get_shopping_list.items",
          "Falha ao carregar itens da lista de compras.",
          itemsError,
        );
      }

      return mcpJsonResult({
        group_id: groupId,
        group_name: groupName ?? null,
        list_id: activeList.id,
        items: items || [],
      });
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "add_item_to_list",
    {
      title: "Add Item to List",
      description:
        "Adiciona um item na lista de compras ativa. Use quando: planejar uma compra futura OU iniciar o lançamento de uma compra já feita (inclusive itens esquecidos de uma compra recente) antes de chamar mark_item_as_bought e finalize_shopping_list. Não use para itens antigos já na despensa sem preço que não devem virar compra hoje (use add_stock_item).",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        nome: z.string().min(1),
        quantidade: z.string().default("1"),
        categoria: z.string().default("Outros"),
        preco: z.number().min(0).max(100000).optional(),
        urgente: z
          .boolean()
          .default(false)
          .describe("Se true, marca o item como urgente na lista de compras (default false)"),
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

      const { data: activeList, error: listError } = await supabase
        .from("shopping_lists")
        .select("id")
        .eq("group_id", groupId)
        .eq("ativa", true)
        .limit(1)
        .maybeSingle();

      if (listError) {
        return mcpDatabaseErrorResult(
          "add_item_to_list.shopping_lists",
          "Falha ao consultar lista de compras ativa.",
          listError,
        );
      }
      if (!activeList) {
        return mcpErrorResult(
          "NOT_FOUND",
          "Nenhuma lista de compras ativa encontrada para o grupo especificado.",
        );
      }

      // TODO: Refatorar para usar a procedure "add_item_to_list" em vez de inserção direta com valores default otimistas.
      const { error } = await supabase.from("items").insert({
        list_id: activeList.id,
        nome: (args as { nome: string }).nome,
        quantidade: (args as { quantidade: string | number }).quantidade,
        categoria: (args as { categoria: string }).categoria,
        preco: (args as { preco?: number }).preco ?? null,
        comprado: false,
        urgente: (args as { urgente?: boolean }).urgente ?? false,
        criado_por: userId,
      });

      if (error) {
        return mcpDatabaseErrorResult(
          "add_item_to_list.insert",
          `Falha ao adicionar item '${(args as { nome: string }).nome}' na lista.`,
          error,
        );
      }
      return mcpTextResult(`Item ${(args as { nome: string }).nome} adicionado com sucesso.`);
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "remove_item_from_list",
    {
      title: "Remove Item from List",
      description: "Remove um item da lista de compras pelo ID",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        item_id: z.string().uuid(),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase } = context;
      const typedArgs = args as { group_id?: string; item_id: string };

      const access = await verifyListItemGroupAccess(context, typedArgs.group_id, typedArgs.item_id);
      if ("errorResult" in access) {
        return access.errorResult;
      }

      const { error } = await supabase.from("items").delete().eq("id", typedArgs.item_id);
      if (error) {
        return mcpDatabaseErrorResult(
          "remove_item_from_list.delete",
          "Falha ao remover item da lista de compras.",
          error,
        );
      }
      return mcpTextResult("Item removido com sucesso.");
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "mark_item_as_bought",
    {
      title: "Mark Item as Bought",
      description:
        "Marca ou desmarca um item da lista de compras como comprado e opcionalmente registra o preço unitário. Use como segunda etapa do fluxo de entrada por compra (add_item_to_list -> mark_item_as_bought -> finalize_shopping_list), inclusive para compras já realizadas que faltou lançar.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        item_id: z.string().uuid(),
        comprado: z.boolean().default(true),
        preco: z.number().min(0).max(100000).optional(),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase } = context;
      const typedArgs = args as {
        group_id?: string;
        item_id: string;
        comprado?: boolean;
        preco?: number;
      };

      const access = await verifyListItemGroupAccess(context, typedArgs.group_id, typedArgs.item_id);
      if ("errorResult" in access) {
        return access.errorResult;
      }

      const comprado = typedArgs.comprado ?? true;
      const updateData: Record<string, unknown> = { comprado };
      if (typedArgs.preco !== undefined) {
        updateData.preco = typedArgs.preco;
        updateData.preco_total = typedArgs.preco;
      }

      const { error } = await supabase
        .from("items")
        .update(updateData as never)
        .eq("id", typedArgs.item_id);
      if (error) {
        return mcpDatabaseErrorResult(
          "mark_item_as_bought.update",
          "Falha ao atualizar status do item na lista.",
          error,
        );
      }
      return mcpTextResult(`Item marcado como ${comprado ? "comprado" : "pendente"}.`);
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "finalize_shopping_list",
    {
      title: "Finalize Shopping List",
      description:
        "Finaliza a lista de compras ativa, move os itens marcados como comprados para o estoque e registra histórico de compra, gastos e lotes FIFO. Use como etapa final de qualquer compra nova ou compra recente esquecida (após add_item_to_list e mark_item_as_bought). Não use para carga inicial de itens antigos sem preço já na despensa (use add_stock_item).",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        list_id: z.string().uuid(),
        data_compra: z.string().optional(),
        dry_run: z
          .boolean()
          .default(false)
          .describe(
            "Se true, simula a finalização e retorna o preview dos itens que seriam movidos ao estoque sem persistir no banco",
          ),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase } = context;
      const typedArgs = args as {
        group_id?: string;
        list_id: string;
        data_compra?: string;
        dry_run?: boolean;
      };

      const groupResolution = resolveGroupOrError(context.groups, typedArgs.group_id);
      if ("errorResult" in groupResolution) {
        return groupResolution.errorResult;
      }
      const { groupId, groupName } = groupResolution;

      const { data: listRow, error: listError } = await supabase
        .from("shopping_lists")
        .select("id, group_id, ativa")
        .eq("id", typedArgs.list_id)
        .maybeSingle();

      if (listError) {
        return mcpDatabaseErrorResult(
          "finalize_shopping_list.shopping_lists",
          "Falha ao consultar lista de compras.",
          listError,
        );
      }
      if (!listRow) {
        return mcpErrorResult("NOT_FOUND", "Lista de compras não encontrada.");
      }
      if ((listRow as { group_id?: string }).group_id !== groupId) {
        return mcpErrorResult(
          "GROUP_ACCESS_DENIED",
          "Acesso negado: a lista de compras não pertence ao grupo especificado.",
        );
      }

      const purchaseDate = typedArgs.data_compra ?? new Date().toISOString().slice(0, 10);

      if (typedArgs.dry_run) {
        const { data: listItems, error: itemsError } = await supabase
          .from("items")
          .select("id, nome, quantidade, categoria, comprado, preco, urgente")
          .eq("list_id", typedArgs.list_id)
          .order("criado_em", { ascending: true });

        if (itemsError) {
          return mcpDatabaseErrorResult(
            "finalize_shopping_list.items",
            "Falha ao carregar itens da lista de compras.",
            itemsError,
          );
        }

        const rows = (listItems || []) as Array<{
          id: string;
          nome: string;
          quantidade: string | number;
          categoria: string;
          comprado: boolean;
          preco: number | null;
          urgente?: boolean;
        }>;
        const boughtItems = rows.filter((item) => item.comprado);
        const pendingItems = rows.filter((item) => !item.comprado);

        return mcpJsonResult({
          dry_run: true,
          action: "finalize_shopping_list",
          group_id: groupId,
          group_name: groupName ?? null,
          list_id: typedArgs.list_id,
          ativa: (listRow as { ativa?: boolean }).ativa ?? null,
          data_compra: purchaseDate,
          would_move_to_stock: boughtItems,
          pending_items_not_moved: pendingItems,
          total_bought_items: boughtItems.length,
          total_estimated_cost: Number(
            boughtItems.reduce((sum, item) => sum + (Number(item.preco) || 0), 0).toFixed(2),
          ),
        });
      }

      const { data, error } = await supabase.rpc("rpc_finalize_shopping_list", {
        p_list_id: typedArgs.list_id,
        p_purchase_date: purchaseDate,
      });

      if (error) {
        return mcpDatabaseErrorResult(
          "finalize_shopping_list.rpc",
          "Falha ao finalizar lista de compras.",
          error,
        );
      }
      return mcpJsonResult(data || {});
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "adjust_closed_list_item",
    {
      title: "Adjust Closed List Item",
      description:
        "Edita retroativamente a quantidade e/ou o preço de um item comprado em uma lista de compras já fechada, recalculando lotes FIFO, saldo de estoque, total da compra e gravando auditoria (updated_by e stock_movements). Use get_shopping_history para obter o item_id.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        item_id: z.string().uuid().describe("UUID do item comprado em lista fechada."),
        quantidade_num: z
          .number()
          .positive()
          .max(100000)
          .optional()
          .describe("Nova quantidade numérica (> 0). Se omitida, preserva a quantidade atual."),
        preco_unitario: z
          .number()
          .min(0)
          .max(1000000)
          .optional()
          .describe("Novo preço unitário (>= 0)."),
        preco_total: z
          .number()
          .min(0)
          .max(1000000)
          .optional()
          .describe("Novo preço total (>= 0)."),
        clear_price: z
          .boolean()
          .default(false)
          .describe("Se true, limpa os valores de preço do item e do lote."),
        observacao: z
          .string()
          .max(500)
          .optional()
          .describe("Observação opcional registrada no movimento de auditoria."),
        dry_run: z
          .boolean()
          .default(false)
          .describe(
            "Se true, valida permissões/regras e projeta impacto sem persistir alterações.",
          ),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase, userId } = context;
      const typedArgs = args as {
        group_id?: string;
        item_id: string;
        quantidade_num?: number;
        preco_unitario?: number;
        preco_total?: number;
        clear_price?: boolean;
        observacao?: string;
        dry_run?: boolean;
      };

      const hasQty = typedArgs.quantidade_num !== undefined;
      const hasUnitPrice = typedArgs.preco_unitario !== undefined;
      const hasTotalPrice = typedArgs.preco_total !== undefined;
      const clearPrice = Boolean(typedArgs.clear_price);

      if (!hasQty && !hasUnitPrice && !hasTotalPrice && !clearPrice) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Informe ao menos quantidade_num, preco_unitario, preco_total ou clear_price=true.",
        );
      }

      const access = await verifyListItemGroupAccess(context, typedArgs.group_id, typedArgs.item_id);
      if ("errorResult" in access) {
        return access.errorResult;
      }
      const { groupId, groupName } = access;

      if (typedArgs.dry_run) {
        const { data: itemDetail, error: detailError } = await supabase
          .from("items")
          .select(
            "id, list_id, nome, quantidade, quantidade_num, unidade, comprado, preco, preco_unitario, preco_total, pack_size, shopping_lists!inner(id, group_id, status, ativa, total)",
          )
          .eq("id", typedArgs.item_id)
          .maybeSingle();

        if (detailError) {
          return mcpDatabaseErrorResult(
            "adjust_closed_list_item.dry_run.item",
            "Falha ao carregar item para simulação.",
            detailError,
          );
        }
        if (!itemDetail) {
          return mcpErrorResult("NOT_FOUND", "Item da lista de compras não encontrado.");
        }

        const row = itemDetail as unknown as {
          id: string;
          list_id: string;
          nome: string;
          quantidade: string;
          quantidade_num: number | null;
          unidade: string | null;
          comprado: boolean;
          preco: number | null;
          preco_unitario: number | null;
          preco_total: number | null;
          pack_size: number | null;
          shopping_lists?:
            | { status?: string | null; ativa?: boolean | null; total?: number | null }
            | Array<{ status?: string | null; ativa?: boolean | null; total?: number | null }>
            | null;
        };
        const parentList = Array.isArray(row.shopping_lists)
          ? row.shopping_lists[0]
          : row.shopping_lists;

        const perm = canAdjustClosedListItem({
          userId,
          isGroupMember: true,
          listStatus: parentList?.status ?? null,
          listAtiva: parentList?.ativa ?? null,
          itemComprado: Boolean(row.comprado),
        });
        if (!perm.allowed) {
          return mcpErrorResult("CONFLICT", perm.reason ?? "Ajuste não permitido.");
        }

        const { data: lotRow } = await supabase
          .from("stock_lots")
          .select("id, stock_item_id, quantidade_inicial, quantidade_restante")
          .eq("source_list_item_id", typedArgs.item_id)
          .limit(1)
          .maybeSingle();

        const typedLot = lotRow as {
          id?: string;
          stock_item_id?: string | null;
          quantidade_inicial?: number | null;
          quantidade_restante?: number | null;
        } | null;

        let currentStockQty: number | null = null;
        if (typedLot?.stock_item_id) {
          const { data: stockRow } = await supabase
            .from("stock_items")
            .select("quantidade")
            .eq("id", typedLot.stock_item_id)
            .maybeSingle();
          if (stockRow && typeof (stockRow as { quantidade?: number }).quantidade === "number") {
            currentStockQty = Number((stockRow as { quantidade: number }).quantidade);
          }
        }

        const currentQty =
          row.quantidade_num !== null && row.quantidade_num > 0
            ? Number(row.quantidade_num)
            : Number.parseFloat((row.quantidade || "1").replace(",", ".")) || 1;
        const currentTotal = row.preco_total ?? row.preco ?? null;
        const listTotalBefore =
          parentList?.total !== null && parentList?.total !== undefined
            ? Number(parentList.total)
            : 0;
        const otherItemsTotal = Math.max(0, listTotalBefore - Number(currentTotal ?? 0));

        try {
          const projection = computeRetroactiveItemAdjustment({
            itemNome: row.nome,
            currentQuantityNum: currentQty,
            unidade: row.unidade ?? "Un",
            currentPrecoUnitario: row.preco_unitario ?? null,
            currentPrecoTotal: currentTotal,
            newQuantidadeNum: typedArgs.quantidade_num,
            newPrecoUnitario: typedArgs.preco_unitario,
            newPrecoTotal: typedArgs.preco_total,
            clearPrice,
            packSize: row.pack_size ?? null,
            lotInitialQuantity: typedLot?.quantidade_inicial ?? null,
            lotRemainingQuantity: typedLot?.quantidade_restante ?? null,
            currentStockQuantity: currentStockQty,
            otherBoughtItemsTotal: otherItemsTotal,
          });

          return mcpJsonResult({
            dry_run: true,
            action: "adjust_closed_list_item",
            group_id: groupId,
            group_name: groupName ?? null,
            list_id: row.list_id,
            item_id: row.id,
            nome: row.nome,
            ...projection,
          });
        } catch (calcError) {
          return mcpErrorResult(
            "CONFLICT",
            calcError instanceof Error ? calcError.message : "Erro ao simular ajuste retroativo.",
          );
        }
      }

      const { data, error } = await supabase.rpc("rpc_adjust_closed_list_item", {
        p_item_id: typedArgs.item_id,
        p_quantidade_num: typedArgs.quantidade_num ?? null,
        p_preco_unitario: typedArgs.preco_unitario ?? null,
        p_preco_total: typedArgs.preco_total ?? null,
        p_clear_price: clearPrice,
        p_observacao: typedArgs.observacao ?? null,
      });

      if (error) {
        return mcpDatabaseErrorResult(
          "adjust_closed_list_item.rpc",
          "Falha ao ajustar item da lista fechada.",
          error,
        );
      }

      const resultObj = (data ?? {}) as Record<string, unknown>;
      const updatedBy =
        typeof resultObj.updated_by === "string" ? resultObj.updated_by : null;
      const profileNames = updatedBy
        ? await loadMcpProfileNamesByIds(supabase, [updatedBy])
        : new Map<string, string>();
      const updatedByName = updatedBy ? (profileNames.get(updatedBy) ?? null) : null;

      return mcpJsonResult({
        ...resultObj,
        ...(updatedByName ? { updated_by_name: updatedByName } : {}),
      });
    },
  );
};
