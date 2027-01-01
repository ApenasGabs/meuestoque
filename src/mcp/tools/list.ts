import { z } from "zod";
import {
  inferPurchaseDestination,
  type PurchaseDestination,
} from "../../domain/purchaseDestination";
import {
  canAdjustClosedListItem,
  computeRetroactiveItemAdjustment,
} from "../../domain/retroactivePurchaseAdjustment";
import { extractStockProductIdentity } from "../../domain/stockProductIdentity";
import { toUnit } from "../../types/inventory.types";
import { type AuthenticatedContext } from "../auth";
import { isMissingAuditColumnError, loadMcpProfileNamesByIds } from "../audit";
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

const PURCHASE_DESTINATION_SCHEMA = z.enum(["stock", "freezer", "beverage"]);

const FREEZER_CONFIG_SCHEMA = z.object({
  categoria_freezer: z
    .enum([
      "pratos_prontos",
      "carnes_aves_peixes",
      "legumes_vegetais",
      "frutas_polpas",
      "paes_massas",
      "molhos_caldos",
      "sobremesas_sorvetes",
      "outros",
    ])
    .optional(),
  compartimento: z.string().max(80).optional(),
  tipo_embalagem: z
    .enum([
      "pote_plastico",
      "saco_ziploc",
      "embalagem_vacuo",
      "pote_vidro",
      "marmita_aluminio",
      "filme_plastico",
    ])
    .optional(),
  porcoes_por_recipiente: z.number().int().min(1).max(1000).optional(),
  peso_estimado: z.number().int().min(0).max(100000).optional(),
  dias_validade_descongelado: z.number().int().min(0).max(365).optional(),
  metodo_descongelamento: z
    .enum(["geladeira_lento", "microondas", "direto_panela", "banho_maria"])
    .optional(),
  observacoes: z.string().max(500).optional(),
});

const BEVERAGE_CONFIG_SCHEMA = z.object({
  marca: z.string().max(120).optional(),
  classificacao: z.enum(["alcoolica", "nao_alcoolica"]).optional(),
  tipo_bebida: z
    .enum([
      "cerveja",
      "vinho",
      "espumante",
      "licor",
      "cachaca",
      "vodka",
      "saque",
      "conhaque",
      "tequila",
      "whisky",
      "gin",
      "rum",
      "aperitivo_vermute",
      "drink_pronto",
      "outro_alcoolico",
      "agua",
      "refrigerante",
      "suco",
      "energetico",
      "cha_cafe",
      "isotonico",
      "agua_tonica",
      "xarope_mixer",
      "outro_nao_alcoolico",
    ])
    .optional(),
  teor_alcoolico: z.number().min(0).max(100).optional(),
  volume_ml: z.number().int().min(1).max(100000).optional(),
  dose_padrao_ml: z.number().int().min(1).max(10000).optional(),
  tipo_embalagem: z
    .enum([
      "garrafa_vidro",
      "lata",
      "long_neck",
      "garrafa_pet",
      "caixa",
      "barril",
      "outro",
    ])
    .optional(),
  local_armazenamento: z
    .enum([
      "adega",
      "geladeira",
      "porta_geladeira",
      "bar_armario",
      "cervejeira_freezer",
      "despensa",
      "outro",
    ])
    .optional(),
  estado_termico: z.enum(["ambiente", "gelando", "gelada"]).optional(),
  dias_validade_aberta: z.number().int().min(0).max(3650).optional(),
  observacoes: z.string().max(500).optional(),
});

const isMissingPurchaseColumnError = (
  error: { code?: string; message?: string } | null | undefined,
): boolean => {
  if (!error) return false;
  if (isMissingAuditColumnError(error)) return true;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    msg.includes("destino_estoque") ||
    msg.includes("destination_metadata") ||
    msg.includes("desconto") ||
    msg.includes("marca") ||
    msg.includes("produto_base") ||
    msg.includes("pack_size") ||
    msg.includes("pack_unit") ||
    msg.includes("pack_label")
  );
};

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

      let { data: items, error: itemsError } = await supabase
        .from("items")
        .select("id, nome, quantidade, categoria, comprado, preco, urgente, destino_estoque, desconto")
        .eq("list_id", activeList.id)
        .order("criado_em", { ascending: true });

      if (itemsError && isMissingPurchaseColumnError(itemsError)) {
        const fallback = await supabase
          .from("items")
          .select("id, nome, quantidade, categoria, comprado, preco, urgente")
          .eq("list_id", activeList.id)
          .order("criado_em", { ascending: true });
        items = fallback.data as typeof items;
        itemsError = fallback.error;
      }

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
        "Adiciona um item na lista de compras ativa (Estoque, Congelados/Freezer ou Adega/Bebidas). Use quando: planejar uma compra futura OU iniciar o lançamento de uma compra já feita (inclusive itens de Congelados com destino 'freezer' e bebidas da Adega com destino 'beverage') antes de chamar mark_item_as_bought e finalize_shopping_list. Para itens esquecidos de uma compra JÁ fechada no histórico, use add_item_to_closed_list. Não use para itens antigos já em casa sem preço (use add_stock_item, add_freezer_item ou add_beverage_item).",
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
        desconto: z
          .number()
          .min(0)
          .max(100000)
          .optional()
          .describe("Desconto em R$ aplicado sobre o preço informado (opcional)"),
        destino: PURCHASE_DESTINATION_SCHEMA.optional().describe(
          "Destino ao finalizar compra: 'stock' (Estoque), 'freezer' (Congelados) ou 'beverage' (Adega). Se omitido, infere automaticamente pela categoria ('Congelados' -> 'freezer'; 'Adega'/'Bebidas' -> 'beverage').",
        ),
        freezer_config: FREEZER_CONFIG_SCHEMA.optional().describe(
          "Metadados opcionais do freezer quando destino='freezer'",
        ),
        beverage_config: BEVERAGE_CONFIG_SCHEMA.optional().describe(
          "Metadados opcionais da adega quando destino='beverage'",
        ),
        urgente: z
          .boolean()
          .default(false)
          .describe("Se true, marca o item como urgente na lista de compras (default false)"),
        marca: z
          .string()
          .max(120)
          .optional()
          .describe("Marca opcional preferida para esta compra (ex: Camil, Namorado)"),
        pack_size: z
          .number()
          .positive()
          .max(100000)
          .optional()
          .describe("Rendimento por embalagem na unidade de estoque (ex: 5 para pacote de 5 kg)"),
        pack_unit: z
          .string()
          .max(20)
          .optional()
          .describe("Unidade do pack_size (ex: Kg, g, L, mL, Un)"),
        pack_label: z
          .string()
          .max(40)
          .optional()
          .describe("Rótulo da embalagem (ex: pacote, pct, caixa, fardo)"),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase, userId } = context;
      const typedArgs = args as {
        group_id?: string;
        nome: string;
        quantidade: string | number;
        categoria: string;
        preco?: number;
        desconto?: number;
        destino?: PurchaseDestination;
        freezer_config?: Record<string, unknown>;
        beverage_config?: Record<string, unknown>;
        urgente?: boolean;
        marca?: string;
        pack_size?: number;
        pack_unit?: string;
        pack_label?: string;
      };
      const groupResolution = resolveGroupOrError(context.groups, typedArgs.group_id);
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

      const destinoEstoque = inferPurchaseDestination(typedArgs.categoria, typedArgs.destino);
      const discount = Math.max(0, Number(typedArgs.desconto ?? 0));
      if (typedArgs.preco !== undefined && discount > typedArgs.preco) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "O desconto não pode ser maior que o preço informado.",
        );
      }
      if (typedArgs.preco === undefined && discount > 0) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Informe 'preco' ao aplicar 'desconto' na lista de compras.",
        );
      }
      const netPrice =
        typedArgs.preco !== undefined
          ? Math.round(Math.max(0, typedArgs.preco - discount) * 100) / 100
          : null;
      const destinationMetadata =
        destinoEstoque === "freezer"
          ? (typedArgs.freezer_config ?? null)
          : destinoEstoque === "beverage"
            ? (typedArgs.beverage_config ?? null)
            : null;

      const identity = extractStockProductIdentity(typedArgs.nome, typedArgs.marca);
      const resolvedMarca = typedArgs.marca?.trim() || identity.brand || null;
      const resolvedProdutoBase = identity.baseProduct || typedArgs.nome.trim();
      const rawQtyStr = String(typedArgs.quantidade ?? "1").trim();
      const qtyUnitMatch = rawQtyStr.match(/^\d+(?:[.,]\d+)?\s*([a-zA-Z]+)$/);
      const qtyUnitRaw = qtyUnitMatch ? qtyUnitMatch[1].toLowerCase() : "";
      const isContainerUnit = ["pct", "pacote", "pacotes", "cx", "caixa", "un", "fd", "fardo"].includes(
        qtyUnitRaw,
      );
      const resolvedPackSize =
        typedArgs.pack_size ??
        (isContainerUnit && identity.size ? identity.size.value : null);
      const resolvedPackUnit = typedArgs.pack_unit
        ? toUnit(typedArgs.pack_unit)
        : resolvedPackSize && identity.size
          ? toUnit(identity.size.unit)
          : null;
      const resolvedPackLabel =
        typedArgs.pack_label?.trim() ||
        (resolvedPackSize ? (qtyUnitRaw || "pct") : null);

      const basePayload: Record<string, unknown> = {
        list_id: activeList.id,
        nome: typedArgs.nome,
        quantidade: typedArgs.quantidade,
        categoria: typedArgs.categoria,
        preco: netPrice,
        preco_total: netPrice,
        comprado: false,
        urgente: typedArgs.urgente ?? false,
        criado_por: userId,
      };

      const fullPayload: Record<string, unknown> = {
        ...basePayload,
        destino_estoque: destinoEstoque,
        desconto: discount,
        ...(resolvedMarca ? { marca: resolvedMarca } : {}),
        produto_base: resolvedProdutoBase,
        ...(resolvedPackSize !== null ? { pack_size: resolvedPackSize } : {}),
        ...(resolvedPackUnit !== null ? { pack_unit: resolvedPackUnit } : {}),
        ...(resolvedPackLabel !== null ? { pack_label: resolvedPackLabel } : {}),
        ...(destinationMetadata ? { destination_metadata: destinationMetadata } : {}),
      };

      let { error } = await supabase.from("items").insert(fullPayload as never);
      if (error && isMissingPurchaseColumnError(error)) {
        const fallbackRes = await supabase.from("items").insert(basePayload as never);
        error = fallbackRes.error;
      }

      if (error) {
        return mcpDatabaseErrorResult(
          "add_item_to_list.insert",
          `Falha ao adicionar item '${typedArgs.nome}' na lista.`,
          error,
        );
      }
      const destLabel =
        destinoEstoque === "freezer"
          ? " (destino: Congelados/Freezer)"
          : destinoEstoque === "beverage"
            ? " (destino: Adega/Bebidas)"
            : "";
      return mcpTextResult(`Item ${typedArgs.nome} adicionado com sucesso${destLabel}.`);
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
        "Marca ou desmarca um item da lista de compras como comprado e opcionalmente registra preço, desconto e destino (stock, freezer ou beverage). Use como segunda etapa do fluxo de entrada por compra (add_item_to_list -> mark_item_as_bought -> finalize_shopping_list), inclusive para compras de Estoque, Congelados e Adega.",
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
        desconto: z
          .number()
          .min(0)
          .max(100000)
          .optional()
          .describe("Desconto em R$ abatido do preço informado (opcional)"),
        destino: PURCHASE_DESTINATION_SCHEMA.optional().describe(
          "Opcional: sobrescreve o destino do item ('stock', 'freezer' ou 'beverage')",
        ),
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
        desconto?: number;
        destino?: PurchaseDestination;
      };

      const access = await verifyListItemGroupAccess(context, typedArgs.group_id, typedArgs.item_id);
      if ("errorResult" in access) {
        return access.errorResult;
      }

      if (
        typedArgs.preco !== undefined &&
        typedArgs.desconto !== undefined &&
        typedArgs.desconto > typedArgs.preco
      ) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "O desconto não pode ser maior que o preço informado.",
        );
      }

      const comprado = typedArgs.comprado ?? true;
      const updateData: Record<string, unknown> = { comprado };
      if (typedArgs.preco !== undefined) {
        const discount = Math.max(0, Number(typedArgs.desconto ?? 0));
        const netPrice = Math.round(Math.max(0, typedArgs.preco - discount) * 100) / 100;
        updateData.preco = netPrice;
        updateData.preco_total = netPrice;
        if (typedArgs.desconto !== undefined) {
          updateData.desconto = discount;
        }
      } else if (typedArgs.desconto !== undefined) {
        const discount = Math.max(0, Number(typedArgs.desconto));
        let { data: currentRow, error: currentErr } = await supabase
          .from("items")
          .select("preco, preco_total, desconto")
          .eq("id", typedArgs.item_id)
          .maybeSingle();

        if (currentErr && isMissingPurchaseColumnError(currentErr)) {
          const fallbackRow = await supabase
            .from("items")
            .select("preco, preco_total")
            .eq("id", typedArgs.item_id)
            .maybeSingle();
          currentRow = fallbackRow.data as typeof currentRow;
          currentErr = fallbackRow.error;
        }

        if (currentErr) {
          return mcpDatabaseErrorResult(
            "mark_item_as_bought.fetchPrice",
            "Falha ao consultar preço atual do item.",
            currentErr,
          );
        }
        const typedRow = currentRow as {
          preco_total?: number | null;
          preco?: number | null;
          desconto?: number | null;
        } | null;
        const currentPrice = typedRow?.preco_total ?? typedRow?.preco ?? null;
        const currentDiscount = Math.max(0, Number(typedRow?.desconto ?? 0));

        if (currentPrice === null) {
          if (discount > 0) {
            return mcpErrorResult(
              "INVALID_INPUT",
              "Informe 'preco' para aplicar desconto em um item sem preço.",
            );
          }
        } else {
          const grossPrice = Math.round((Number(currentPrice) + currentDiscount) * 100) / 100;
          if (discount > grossPrice) {
            return mcpErrorResult(
              "INVALID_INPUT",
              "O desconto não pode ser maior que o preço atual do item.",
            );
          }
          const netPrice = Math.round(Math.max(0, grossPrice - discount) * 100) / 100;
          updateData.preco = netPrice;
          updateData.preco_total = netPrice;
          updateData.desconto = discount;
        }
      }
      if (typedArgs.destino) {
        updateData.destino_estoque = typedArgs.destino;
      }

      let { error } = await supabase
        .from("items")
        .update(updateData as never)
        .eq("id", typedArgs.item_id);
      if (error && isMissingPurchaseColumnError(error)) {
        const fallbackUpdate: Record<string, unknown> = { comprado };
        if (updateData.preco !== undefined) {
          fallbackUpdate.preco = updateData.preco;
          fallbackUpdate.preco_total = updateData.preco_total;
        }
        const fallbackRes = await supabase
          .from("items")
          .update(fallbackUpdate as never)
          .eq("id", typedArgs.item_id);
        error = fallbackRes.error;
      }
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
        "Finaliza a lista de compras ativa, roteia itens comprados para Estoque (stock_items + lotes FIFO), Congelados (freezer_items) ou Adega (beverage_items) e registra histórico de compra e gastos. Use como etapa final de qualquer compra nova ou recente (após add_item_to_list e mark_item_as_bought). Não use para carga inicial de itens antigos sem preço já em casa (use add_stock_item, add_freezer_item ou add_beverage_item).",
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
            "Se true, simula a finalização e retorna o preview dos itens que seriam movidos para estoque, freezer ou adega sem persistir no banco",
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
        let { data: listItems, error: itemsError } = await supabase
          .from("items")
          .select("id, nome, quantidade, categoria, comprado, preco, urgente, destino_estoque, desconto")
          .eq("list_id", typedArgs.list_id)
          .order("criado_em", { ascending: true });

        if (itemsError && isMissingPurchaseColumnError(itemsError)) {
          const fallback = await supabase
            .from("items")
            .select("id, nome, quantidade, categoria, comprado, preco, urgente")
            .eq("list_id", typedArgs.list_id)
            .order("criado_em", { ascending: true });
          listItems = fallback.data as typeof listItems;
          itemsError = fallback.error;
        }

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
          destino_estoque?: PurchaseDestination | null;
          desconto?: number | null;
        }>;
        const boughtItems = rows.filter((item) => item.comprado);
        const pendingItems = rows.filter((item) => !item.comprado);
        const toStock = boughtItems.filter(
          (item) => inferPurchaseDestination(item.categoria, item.destino_estoque) === "stock",
        );
        const toFreezer = boughtItems.filter(
          (item) => inferPurchaseDestination(item.categoria, item.destino_estoque) === "freezer",
        );
        const toBeverage = boughtItems.filter(
          (item) => inferPurchaseDestination(item.categoria, item.destino_estoque) === "beverage",
        );

        return mcpJsonResult({
          dry_run: true,
          action: "finalize_shopping_list",
          group_id: groupId,
          group_name: groupName ?? null,
          list_id: typedArgs.list_id,
          ativa: (listRow as { ativa?: boolean }).ativa ?? null,
          data_compra: purchaseDate,
          would_move_to_stock: toStock,
          would_move_to_freezer: toFreezer,
          would_move_to_beverage: toBeverage,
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
        "Edita retroativamente a quantidade, preço, valor bruto e/ou desconto (R$ ou %) de um item comprado em uma lista já fechada, recalculando lotes FIFO (ou freezer_items / beverage_items vinculados), saldo de estoque, total da compra e gravando auditoria. Use get_shopping_history para obter o item_id.",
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
          .describe("Novo preço líquido total (>= 0). Preserva 0.00 quando explícito."),
        preco_bruto: z
          .number()
          .min(0)
          .max(1000000)
          .optional()
          .describe("Novo valor bruto do item (>= 0), usado junto com desconto ou desconto_percentual."),
        desconto: z
          .number()
          .min(0)
          .max(1000000)
          .optional()
          .describe("Desconto em R$ (>= 0 e <= valor bruto)."),
        desconto_percentual: z
          .number()
          .min(0)
          .max(100)
          .optional()
          .describe("Desconto percentual entre 0% e 100% sobre o valor bruto."),
        clear_price: z
          .boolean()
          .default(false)
          .describe("Se true, limpa os valores de preço e zera desconto do item e do lote."),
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
        preco_bruto?: number;
        desconto?: number;
        desconto_percentual?: number;
        clear_price?: boolean;
        observacao?: string;
        dry_run?: boolean;
      };

      const hasQty = typedArgs.quantidade_num !== undefined;
      const hasUnitPrice = typedArgs.preco_unitario !== undefined;
      const hasTotalPrice = typedArgs.preco_total !== undefined;
      const hasGrossPrice = typedArgs.preco_bruto !== undefined;
      const hasDiscount = typedArgs.desconto !== undefined;
      const hasDiscountPct = typedArgs.desconto_percentual !== undefined;
      const clearPrice = Boolean(typedArgs.clear_price);

      if (
        !hasQty &&
        !hasUnitPrice &&
        !hasTotalPrice &&
        !hasGrossPrice &&
        !hasDiscount &&
        !hasDiscountPct &&
        !clearPrice
      ) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Informe ao menos quantidade_num, preco_unitario, preco_total, preco_bruto, desconto, desconto_percentual ou clear_price=true.",
        );
      }

      const access = await verifyListItemGroupAccess(context, typedArgs.group_id, typedArgs.item_id);
      if ("errorResult" in access) {
        return access.errorResult;
      }
      const { groupId, groupName } = access;

      let { data: itemDetail, error: detailError } = await supabase
        .from("items")
        .select(
          "id, list_id, nome, quantidade, quantidade_num, unidade, categoria, comprado, preco, preco_unitario, preco_total, desconto, destino_estoque, pack_size, shopping_lists!inner(id, group_id, status, ativa, total)",
        )
        .eq("id", typedArgs.item_id)
        .maybeSingle();

      if (detailError && isMissingPurchaseColumnError(detailError)) {
        const fallback = await supabase
          .from("items")
          .select(
            "id, list_id, nome, quantidade, quantidade_num, unidade, comprado, preco, preco_unitario, preco_total, pack_size, shopping_lists!inner(id, group_id, status, ativa, total)",
          )
          .eq("id", typedArgs.item_id)
          .maybeSingle();
        itemDetail = fallback.data as typeof itemDetail;
        detailError = fallback.error;
      }

      if (typedArgs.dry_run || hasDiscountPct) {
        if (detailError) {
          return mcpDatabaseErrorResult(
            "adjust_closed_list_item.item",
            "Falha ao carregar item para cálculo de ajuste.",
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
          categoria?: string | null;
          comprado: boolean;
          preco: number | null;
          preco_unitario: number | null;
          preco_total: number | null;
          desconto?: number | null;
          destino_estoque?: PurchaseDestination | null;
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
        const currentDiscount = Number(row.desconto ?? 0);
        const listTotalBefore =
          parentList?.total !== null && parentList?.total !== undefined
            ? Number(parentList.total)
            : 0;
        const otherItemsTotal = Math.max(0, listTotalBefore - Number(currentTotal ?? 0));

        let projection;
        try {
          projection = computeRetroactiveItemAdjustment({
            itemNome: row.nome,
            currentQuantityNum: currentQty,
            unidade: row.unidade ?? "Un",
            currentPrecoUnitario: row.preco_unitario ?? null,
            currentPrecoTotal: currentTotal,
            currentDesconto: currentDiscount,
            newQuantidadeNum: typedArgs.quantidade_num,
            newPrecoUnitario: typedArgs.preco_unitario,
            newPrecoTotal: typedArgs.preco_total,
            newPrecoBruto: typedArgs.preco_bruto,
            newDesconto: typedArgs.desconto,
            newDescontoPercentual: typedArgs.desconto_percentual,
            clearPrice,
            packSize: row.pack_size ?? null,
            lotInitialQuantity: typedLot?.quantidade_inicial ?? null,
            lotRemainingQuantity: typedLot?.quantidade_restante ?? null,
            currentStockQuantity: currentStockQty,
            otherBoughtItemsTotal: otherItemsTotal,
          });
        } catch (calcError) {
          return mcpErrorResult(
            "CONFLICT",
            calcError instanceof Error ? calcError.message : "Erro ao calcular ajuste retroativo.",
          );
        }

        if (typedArgs.dry_run) {
          return mcpJsonResult({
            dry_run: true,
            action: "adjust_closed_list_item",
            group_id: groupId,
            group_name: groupName ?? null,
            list_id: row.list_id,
            item_id: row.id,
            nome: row.nome,
            destino_estoque: inferPurchaseDestination(row.categoria, row.destino_estoque),
            ...projection,
          });
        }

        const { data, error } = await supabase.rpc("rpc_adjust_closed_list_item", {
          p_item_id: typedArgs.item_id,
          p_quantidade_num: typedArgs.quantidade_num ?? null,
          p_preco_unitario: typedArgs.preco_unitario ?? null,
          p_preco_total: typedArgs.preco_total ?? null,
          p_clear_price: clearPrice,
          p_observacao: typedArgs.observacao ?? null,
          p_desconto: projection.newDesconto,
          p_preco_bruto: projection.grossTotalPrice,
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
      }

      const rpcPayload: Record<string, unknown> = {
        p_item_id: typedArgs.item_id,
        p_quantidade_num: typedArgs.quantidade_num ?? null,
        p_preco_unitario: typedArgs.preco_unitario ?? null,
        p_preco_total: typedArgs.preco_total ?? null,
        p_clear_price: clearPrice,
        p_observacao: typedArgs.observacao ?? null,
      };
      if (hasDiscount) {
        rpcPayload.p_desconto = typedArgs.desconto;
      }
      if (hasGrossPrice) {
        rpcPayload.p_preco_bruto = typedArgs.preco_bruto;
      }

      const { data, error } = await supabase.rpc("rpc_adjust_closed_list_item", rpcPayload);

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

  (server as { registerTool: (name: string, config: unknown, handler: unknown) => void }).registerTool(
    "add_item_to_closed_list",
    {
      title: "Add Item to Closed List",
      description:
        "Inclui retroativamente um item comprado esquecido dentro de uma lista de compras já fechada no histórico, roteando para Estoque (stock_items + lote FIFO), Congelados (freezer_items) ou Adega (beverage_items), com suporte a desconto (R$ ou %) e recálculo do total da compra. Use get_shopping_history para obter o list_id.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
      inputSchema: z.object({
        group_id: z.string().optional().describe(GROUP_ID_DESCRIPTION),
        list_id: z.string().uuid().describe("UUID da lista fechada no histórico."),
        nome: z.string().min(1).max(160).describe("Nome do item esquecido na compra."),
        quantidade_num: z.number().positive().max(100000).default(1),
        unidade: z.string().min(1).max(20).default("Un"),
        categoria: z.string().min(1).max(60).default("Outros"),
        preco_total: z.number().min(0).max(1000000).optional(),
        preco_unitario: z.number().min(0).max(1000000).optional(),
        desconto: z.number().min(0).max(1000000).optional(),
        desconto_percentual: z.number().min(0).max(100).optional(),
        destino: PURCHASE_DESTINATION_SCHEMA.optional().describe(
          "Destino: 'stock', 'freezer' ou 'beverage'. Se omitido, infere pela categoria ('Congelados' -> 'freezer'; 'Adega'/'Bebidas' -> 'beverage').",
        ),
        freezer_config: FREEZER_CONFIG_SCHEMA.optional(),
        beverage_config: BEVERAGE_CONFIG_SCHEMA.optional(),
        data_validade: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato esperado: YYYY-MM-DD")
          .optional(),
        nao_aplica_validade: z.boolean().default(false),
        observacao: z.string().max(500).optional(),
        dry_run: z
          .boolean()
          .default(false)
          .describe("Se true, simula a inclusão e projeta o novo total da compra sem persistir."),
      }),
    },
    async (args: Record<string, unknown>, extra: { authInfo?: AuthenticatedContext }) => {
      const context = extractWriteContext(extra);
      const { supabase } = context;
      const typedArgs = args as {
        group_id?: string;
        list_id: string;
        nome: string;
        quantidade_num?: number;
        unidade?: string;
        categoria?: string;
        preco_total?: number;
        preco_unitario?: number;
        desconto?: number;
        desconto_percentual?: number;
        destino?: PurchaseDestination;
        freezer_config?: Record<string, unknown>;
        beverage_config?: Record<string, unknown>;
        data_validade?: string;
        nao_aplica_validade?: boolean;
        observacao?: string;
        dry_run?: boolean;
      };

      const groupResolution = resolveGroupOrError(context.groups, typedArgs.group_id);
      if ("errorResult" in groupResolution) {
        return groupResolution.errorResult;
      }
      const { groupId, groupName } = groupResolution;

      const { data: listRow, error: listError } = await supabase
        .from("shopping_lists")
        .select("id, group_id, status, ativa, total, closed_purchase_date")
        .eq("id", typedArgs.list_id)
        .maybeSingle();

      if (listError) {
        return mcpDatabaseErrorResult(
          "add_item_to_closed_list.shopping_lists",
          "Falha ao consultar lista de compras.",
          listError,
        );
      }
      if (!listRow) {
        return mcpErrorResult("NOT_FOUND", "Lista de compras não encontrada.");
      }

      const typedList = listRow as {
        id: string;
        group_id: string;
        status?: string | null;
        ativa?: boolean | null;
        total?: number | null;
        closed_purchase_date?: string | null;
      };

      if (typedList.group_id !== groupId) {
        return mcpErrorResult(
          "GROUP_ACCESS_DENIED",
          "Acesso negado: a lista não pertence ao grupo especificado.",
        );
      }

      const isClosed =
        (typedList.status ?? (typedList.ativa ? "active" : "closed")) === "closed" &&
        !typedList.ativa;
      if (!isClosed) {
        return mcpErrorResult(
          "CONFLICT",
          "Inclusão retroativa permitida apenas em listas fechadas. Para a lista ativa, use add_item_to_list.",
        );
      }

      const qty = Math.round((typedArgs.quantidade_num ?? 1) * 10000) / 10000;
      const unit = (typedArgs.unidade ?? "Un").trim() || "Un";
      const categoria = (typedArgs.categoria ?? "Outros").trim() || "Outros";
      const destino = inferPurchaseDestination(categoria, typedArgs.destino);

      const grossTotal =
        typedArgs.preco_total !== undefined
          ? Math.round(typedArgs.preco_total * 100) / 100
          : typedArgs.preco_unitario !== undefined
            ? Math.round(typedArgs.preco_unitario * qty * 100) / 100
            : null;

      let discount = 0;
      if (typedArgs.desconto !== undefined) {
        discount = Math.round(typedArgs.desconto * 100) / 100;
      } else if (typedArgs.desconto_percentual !== undefined && grossTotal !== null) {
        discount = Math.round(grossTotal * (typedArgs.desconto_percentual / 100) * 100) / 100;
      } else if (typedArgs.desconto_percentual !== undefined && grossTotal === null) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Informe preco_total ou preco_unitario para aplicar desconto percentual.",
        );
      }

      if (grossTotal === null && discount > 0) {
        return mcpErrorResult(
          "INVALID_INPUT",
          "Informe preco_total ou preco_unitario para aplicar desconto.",
        );
      }
      if (grossTotal !== null && discount > grossTotal) {
        return mcpErrorResult(
          "INVALID_INPUT",
          `Desconto (${discount.toFixed(2)}) não pode ser maior que o valor bruto (${grossTotal.toFixed(2)}).`,
        );
      }

      const netTotal =
        grossTotal !== null ? Math.round(Math.max(0, grossTotal - discount) * 100) / 100 : null;
      const destinationMetadata =
        destino === "freezer"
          ? (typedArgs.freezer_config ?? null)
          : destino === "beverage"
            ? (typedArgs.beverage_config ?? null)
            : null;

      if (typedArgs.dry_run) {
        const currentTotal = Number(typedList.total ?? 0);
        const projectedListTotal =
          netTotal !== null || currentTotal > 0
            ? Math.round((currentTotal + (netTotal ?? 0)) * 100) / 100
            : null;
        return mcpJsonResult({
          dry_run: true,
          action: "add_item_to_closed_list",
          group_id: groupId,
          group_name: groupName ?? null,
          list_id: typedArgs.list_id,
          purchase_date: typedList.closed_purchase_date ?? null,
          nome: typedArgs.nome.trim(),
          quantidade_num: qty,
          unidade: unit,
          categoria,
          destino_estoque: destino,
          gross_total: grossTotal,
          desconto: discount,
          net_total: netTotal,
          projected_list_total: projectedListTotal,
        });
      }

      const { data, error } = await supabase.rpc("rpc_add_item_to_closed_list", {
        p_list_id: typedArgs.list_id,
        p_nome: typedArgs.nome.trim(),
        p_quantidade_num: qty,
        p_unidade: unit,
        p_categoria: categoria,
        p_preco_total: grossTotal,
        p_preco_unitario: typedArgs.preco_unitario ?? null,
        p_desconto: discount,
        p_destino_estoque: destino,
        p_destination_metadata: destinationMetadata,
        p_data_validade: typedArgs.nao_aplica_validade ? null : (typedArgs.data_validade ?? null),
        p_nao_aplica_validade: Boolean(typedArgs.nao_aplica_validade),
        p_observacao: typedArgs.observacao ?? null,
      });

      if (error) {
        return mcpDatabaseErrorResult(
          "add_item_to_closed_list.rpc",
          "Falha ao incluir item retroativamente na compra.",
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
