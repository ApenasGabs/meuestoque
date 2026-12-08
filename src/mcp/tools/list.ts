import { z } from "zod";
import { type AuthenticatedContext } from "../auth";
import { extractContext, extractWriteContext } from "../context";
import { mcpErrorResult, mcpJsonResult, mcpTextResult, resolveGroupOrError } from "../responses";

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
} as const;

export const registerListTools = (server: unknown) => {
  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "get_shopping_list",
    {
      title: "Get Shopping List",
      description: "Retorna todos os itens da lista de compras ativa do grupo",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        group_id: z
          .string()
          .optional()
          .describe("ID ou nome do grupo. Opcional caso o usuário só tenha 1 grupo"),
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

      const { data: activeList, error: listError } = await supabase
        .from("shopping_lists")
        .select("id")
        .eq("group_id", groupId)
        .eq("ativa", true)
        .limit(1)
        .maybeSingle();

      if (listError) {
        return mcpErrorResult(
          "DATABASE_ERROR",
          `Falha ao consultar lista de compras ativa: ${listError.message}`,
        );
      }

      if (!activeList) {
        return mcpTextResult("Nenhuma lista ativa encontrada.");
      }

      const { data: items, error: itemsError } = await supabase
        .from("items")
        .select("id, nome, quantidade, categoria, comprado, preco")
        .eq("list_id", activeList.id)
        .order("criado_em", { ascending: true });

      if (itemsError) {
        return mcpErrorResult(
          "DATABASE_ERROR",
          `Falha ao carregar itens da lista: ${itemsError.message}`,
        );
      }

      return mcpJsonResult(items || []);
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "add_item_to_list",
    {
      title: "Add Item to List",
      description: "Adiciona um item na lista de compras ativa",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z
          .string()
          .optional()
          .describe("ID do grupo. Opcional caso o usuário só tenha 1 grupo"),
        nome: z.string().min(1),
        quantidade: z.string().default("1"),
        categoria: z.string().default("Outros"),
        preco: z.number().min(0).max(100000).optional(),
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
        return mcpErrorResult(
          "DATABASE_ERROR",
          `Falha ao consultar lista de compras ativa: ${listError.message}`,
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
        criado_por: userId,
      });

      if (error) {
        return mcpErrorResult(
          "DATABASE_ERROR",
          `Falha ao adicionar item '${(args as { nome: string }).nome}' na lista: ${error.message}`,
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
        group_id: z
          .string()
          .optional()
          .describe("ID do grupo. Opcional caso o usuário só tenha 1 grupo"),
        item_id: z.string().uuid(),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const { supabase } = extractWriteContext(extra);
      const itemId = (args as { item_id: string }).item_id;
      const { error } = await supabase.from("items").delete().eq("id", itemId);
      if (error) {
        return mcpErrorResult(
          "DATABASE_ERROR",
          `Falha ao remover item da lista (ID: ${itemId}): ${error.message}`,
        );
      }
      return mcpTextResult("Item removido com sucesso.");
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "mark_item_as_bought",
    {
      title: "Mark Item as Bought",
      description: "Marca ou desmarca um item como comprado e opcionalmente registra o preco",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
      inputSchema: z.object({
        group_id: z
          .string()
          .optional()
          .describe("ID do grupo. Opcional caso o usuário só tenha 1 grupo"),
        item_id: z.string().uuid(),
        comprado: z.boolean().default(true),
        preco: z.number().min(0).max(100000).optional(),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase } = context;
      const typedArgs = args as { item_id: string; comprado?: boolean; preco?: number };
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
        return mcpErrorResult(
          "DATABASE_ERROR",
          `Falha ao atualizar status do item (ID: ${typedArgs.item_id}): ${error.message}`,
        );
      }
      return mcpTextResult(`Item marcado como ${comprado ? "comprado" : "pendente"}.`);
    },
  );

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "finalize_shopping_list",
    {
      title: "Finalize Shopping List",
      description: "Finaliza a lista ativa e move itens comprados para o estoque",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z
          .string()
          .optional()
          .describe("ID do grupo. Opcional caso o usuário só tenha 1 grupo"),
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

      if (typedArgs.group_id) {
        const groupResolution = resolveGroupOrError(context.groups, typedArgs.group_id);
        if ("errorResult" in groupResolution) {
          return groupResolution.errorResult;
        }
      }

      const purchaseDate = typedArgs.data_compra ?? new Date().toISOString().slice(0, 10);

      if (typedArgs.dry_run) {
        const { data: listRow, error: listError } = await supabase
          .from("shopping_lists")
          .select("id, group_id, ativa")
          .eq("id", typedArgs.list_id)
          .maybeSingle();

        if (listError) {
          return mcpErrorResult(
            "DATABASE_ERROR",
            `Falha ao consultar lista de compras: ${listError.message}`,
          );
        }
        if (!listRow) {
          return mcpErrorResult("NOT_FOUND", "Lista de compras não encontrada.");
        }

        const { data: listItems, error: itemsError } = await supabase
          .from("items")
          .select("id, nome, quantidade, categoria, comprado, preco")
          .eq("list_id", typedArgs.list_id)
          .order("criado_em", { ascending: true });

        if (itemsError) {
          return mcpErrorResult(
            "DATABASE_ERROR",
            `Falha ao carregar itens da lista: ${itemsError.message}`,
          );
        }

        const rows = (listItems || []) as Array<{
          id: string;
          nome: string;
          quantidade: string | number;
          categoria: string;
          comprado: boolean;
          preco: number | null;
        }>;
        const boughtItems = rows.filter((item) => item.comprado);
        const pendingItems = rows.filter((item) => !item.comprado);

        return mcpJsonResult({
          dry_run: true,
          action: "finalize_shopping_list",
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
        return mcpErrorResult("DATABASE_ERROR", `Falha ao finalizar lista de compras: ${error.message}`);
      }
      return mcpJsonResult(data || {});
    },
  );
};
