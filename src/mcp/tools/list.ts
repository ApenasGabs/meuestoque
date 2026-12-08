import { z } from "zod";
import { resolveGroupId, type AuthenticatedContext } from "../auth";
import { extractContext, extractWriteContext } from "../context";
import { errorResult, jsonTextResult, resolveGroupErrorResult, textResult } from "../responses";

export const registerListTools = (server: unknown) => {
  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "get_shopping_list",
    {
      title: "Get Shopping List",
      description: "Retorna todos os itens da lista de compras ativa do grupo",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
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
      const resolved = resolveGroupId(context.groups, (args as { group_id?: string }).group_id);
      if (resolved.error || !resolved.groupId) {
        return resolveGroupErrorResult(resolved);
      }
      const groupId = resolved.groupId;

      const { data: activeList } = await supabase
        .from("shopping_lists")
        .select("id")
        .eq("group_id", groupId)
        .eq("ativa", true)
        .limit(1)
        .maybeSingle();

      if (!activeList) {
        return textResult("Nenhuma lista ativa encontrada.");
      }

      const { data: items } = await supabase
        .from("items")
        .select("id, nome, quantidade, categoria, comprado, preco")
        .eq("list_id", activeList.id)
        .order("criado_em", { ascending: true });

      return jsonTextResult(items || []);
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
      const resolved = resolveGroupId(context.groups, (args as { group_id?: string }).group_id);
      if (resolved.error || !resolved.groupId) {
        return resolveGroupErrorResult(resolved);
      }
      const groupId = resolved.groupId;

      const { data: activeList } = await supabase
        .from("shopping_lists")
        .select("id")
        .eq("group_id", groupId)
        .eq("ativa", true)
        .limit(1)
        .maybeSingle();

      if (!activeList) {
        return errorResult(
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
        throw new Error(
          `Falha ao adicionar item '${(args as { nome: string }).nome}' na lista: ${error.message}`,
        );
      }
      return textResult(`Item ${(args as { nome: string }).nome} adicionado com sucesso.`);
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
      const context = extractWriteContext(extra);
      const { supabase } = context;
      const rawGroupId = (args as { group_id?: string }).group_id;
      if (rawGroupId) {
        const resolved = resolveGroupId(context.groups, rawGroupId);
        if (resolved.error || !resolved.groupId) {
          return resolveGroupErrorResult(resolved);
        }
      }

      const { error } = await supabase
        .from("items")
        .delete()
        .eq("id", (args as { item_id: string }).item_id);
      if (error) {
        throw new Error(
          `Falha ao remover item da lista (ID: ${(args as { item_id: string }).item_id}): ${error.message}`,
        );
      }
      return textResult("Item removido com sucesso.");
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
      const rawGroupId = (args as { group_id?: string }).group_id;
      if (rawGroupId) {
        const resolved = resolveGroupId(context.groups, rawGroupId);
        if (resolved.error || !resolved.groupId) {
          return resolveGroupErrorResult(resolved);
        }
      }

      const updateData: Record<string, unknown> = {
        comprado: (args as { comprado: boolean }).comprado,
      };
      if ((args as { preco?: number }).preco !== undefined) {
        updateData.preco = (args as { preco?: number }).preco;
        updateData.preco_total = (args as { preco?: number }).preco;
      }

      const { error } = await supabase
        .from("items")
        .update(updateData as never)
        .eq("id", (args as { item_id: string }).item_id);
      if (error) {
        throw new Error(
          `Falha ao atualizar status do item (ID: ${(args as { item_id: string }).item_id}): ${error.message}`,
        );
      }
      return textResult(
        `Item marcado como ${(args as { comprado: boolean }).comprado ? "comprado" : "pendente"}.`,
      );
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
            "Se true, apenas simula a finalização e retorna um preview dos itens comprados que seriam movidos para o estoque",
          ),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase } = context;
      const rawGroupId = (args as { group_id?: string }).group_id;
      let resolvedGroupId: string | undefined;
      if (rawGroupId) {
        const resolved = resolveGroupId(context.groups, rawGroupId);
        if (resolved.error || !resolved.groupId) {
          return resolveGroupErrorResult(resolved);
        }
        resolvedGroupId = resolved.groupId;
      }

      const listId = (args as { list_id: string }).list_id;
      const purchaseDate =
        (args as { data_compra?: string }).data_compra ?? new Date().toISOString().slice(0, 10);
      const dryRun = Boolean((args as { dry_run?: boolean }).dry_run);

      if (dryRun) {
        const { data: listRow, error: listError } = await supabase
          .from("shopping_lists")
          .select("id, group_id, ativa")
          .eq("id", listId)
          .maybeSingle();

        if (listError) {
          console.error("[MCP] finalize_shopping_list dry_run listError:", listError);
          return errorResult("INTERNAL_ERROR", "Não foi possível consultar a lista de compras.");
        }
        if (!listRow) {
          return errorResult("NOT_FOUND", `Lista de compras não encontrada (ID: ${listId}).`);
        }

        const listMeta = listRow as { id: string; group_id: string; ativa: boolean };
        if (resolvedGroupId && listMeta.group_id !== resolvedGroupId) {
          return errorResult(
            "GROUP_ACCESS_DENIED",
            "A lista de compras informada não pertence ao grupo selecionado.",
          );
        }
        if (!context.groups.some((group) => group.id === listMeta.group_id)) {
          return errorResult(
            "GROUP_ACCESS_DENIED",
            "Sem permissão para finalizar lista deste grupo.",
          );
        }
        if (!listMeta.ativa) {
          return errorResult("CONFLICT", "Lista de compras já não está ativa.");
        }

        const { data: items, error: itemsError } = await supabase
          .from("items")
          .select("id, nome, quantidade, categoria, comprado, preco")
          .eq("list_id", listId)
          .order("criado_em", { ascending: true });

        if (itemsError) {
          console.error("[MCP] finalize_shopping_list dry_run itemsError:", itemsError);
          return errorResult(
            "INTERNAL_ERROR",
            "Não foi possível consultar os itens da lista de compras.",
          );
        }

        const allItems = (items || []) as Array<{
          id: string;
          nome: string;
          quantidade: string | number;
          categoria: string;
          comprado: boolean;
          preco: number | null;
        }>;
        const boughtItems = allItems.filter((item) => item.comprado);
        const pendingItems = allItems.filter((item) => !item.comprado);

        return jsonTextResult({
          dry_run: true,
          acao: "finalize_shopping_list",
          list_id: listId,
          data_compra: purchaseDate,
          total_itens_comprados: boughtItems.length,
          total_itens_pendentes: pendingItems.length,
          itens_para_estoque: boughtItems,
          mensagem: `[DRY RUN] ${boughtItems.length} item(ns) comprado(s) seriam movidos para o estoque na data ${purchaseDate}.`,
        });
      }

      const { data, error } = await supabase.rpc("rpc_finalize_shopping_list", {
        p_list_id: listId,
        p_purchase_date: purchaseDate,
      });

      if (error) throw new Error(`Falha ao finalizar lista de compras: ${error.message}`);
      return jsonTextResult(data || {});
    },
  );
};
