import { normalizeInviteCode } from "../domain/listRules";
import {
  inferPurchaseDestination,
  type PurchaseDestination,
  type PurchaseDestinationMetadata,
} from "../domain/purchaseDestination";
import { pickActiveGroup, type GroupRecord } from "../domain/sessionRules";
import { supabase } from "./supabase";
import { toUnit, type Unit } from "../types/inventory.types";
import { extractProductParts } from "../services/brandDictionaryService";
import {
  extractStockProductIdentity,
  isSameStockBaseProduct,
} from "../domain/stockProductIdentity";
import {
  DEFAULT_EXPIRY_ALERT_DAYS,
  MAX_EXPIRY_ALERT_DAYS,
  MAX_EXPIRY_ALERT_HOURS,
  MIN_EXPIRY_ALERT_DAYS,
  MIN_EXPIRY_ALERT_HOURS,
  normalizeExpiryAlertWindow,
} from "../utils/stockStatus";

export interface UserSessionData {
  id: string;
  name: string;
}

export interface ShoppingListRecord {
  id: string;
  ativa: boolean;
  finalizada_em: string | null;
  closed_purchase_date: string | null;
  total: number | null;
  group_id: string;
  atualizado_em?: string | null;
  updated_by?: string | null;
  updated_by_name?: string | null;
  items?: ItemRecord[];
}

export interface ItemRecord {
  id: string;
  nome: string;
  marca?: string | null;
  produto_base?: string | null;
  quantidade: string;
  categoria: string;
  comprado: boolean;
  urgente?: boolean;
  preco: number | null;
  preco_unitario: number | null;
  preco_total: number | null;
  quantidade_num: number | null;
  unidade?: Unit;
  criado_por: string | null;
  list_id: string;
  criado_em: string | null;
  atualizado_em?: string | null;
  updated_by?: string | null;
  updated_by_name?: string | null;
  data_validade?: string | null;
  nao_aplica_validade?: boolean;
  product_id?: string | null;
  /** Embalagem informada na compra (ex: "pacote", "caixa") */
  pack_label?: string | null;
  /** Rendimento por embalagem em unidade de estoque (ex: 5 para 5 kg) */
  pack_size?: number | null;
  /** Unidade do rendimento (ex: "Kg", "g", "Un") */
  pack_unit?: string | null;
  /** Destino ao finalizar compra: stock | freezer | beverage */
  destino_estoque?: PurchaseDestination;
  /** Metadados opcionais para freezer ou beverage */
  destination_metadata?: PurchaseDestinationMetadata;
  /** Desconto em R$ aplicado sobre o valor bruto do item */
  desconto?: number | null;
}

/**
 * Resolve display names from `public.profiles (id, nome)` for audit UUIDs (`updated_by`).
 * Never queries `auth.users` directly because it is not exposed via PostgREST.
 *
 * @param userIds - List of profile/user UUIDs to resolve
 * @returns Map of userId -> display name
 */
export const loadProfileNamesByIds = async (
  userIds: Array<string | null | undefined>,
): Promise<Map<string, string>> => {
  const uniqueIds = Array.from(
    new Set(
      userIds.filter(
        (id): id is string => typeof id === "string" && id.trim().length > 0,
      ),
    ),
  );
  if (uniqueIds.length === 0) {
    return new Map();
  }

  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, nome")
      .in("id", uniqueIds);

    if (error) {
      return new Map();
    }

    const nameMap = new Map<string, string>();
    for (const profile of (data ?? []) as Array<{ id: string; nome: string | null }>) {
      const trimmed = profile.nome?.trim();
      if (trimmed) {
        nameMap.set(profile.id, trimmed);
      }
    }
    return nameMap;
  } catch {
    return new Map();
  }
};

interface FinalizeShoppingRpcResult {
  next_list_id: string | null;
  bought_items_count: number;
  pending_items_count: number;
  finalized_total: number | null;
}

export interface MemberRecord {
  id: string;
  nome: string;
}

export const getCurrentUser = async (): Promise<UserSessionData | null> => {
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return null;

  return {
    id: user.id,
    name: user.user_metadata?.nome ?? user.email ?? "",
  };
};

export const getSessionUser = async (): Promise<UserSessionData | null> => {
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return null;

  return {
    id: user.id,
    name: user.user_metadata?.nome ?? user.email ?? "",
  };
};

export const loadUserGroups = async (userId: string): Promise<GroupRecord[]> => {
  const { data, error } = await supabase
    .from("groups")
    .select("id, nome, codigo_convite, created_by, group_members!inner(user_id)")
    .eq("group_members.user_id", userId);

  if (error) throw new Error(error.message);

  return (data ?? []).map((group) => ({
    id: group.id,
    nome: group.nome,
    codigo_convite: group.codigo_convite,
    created_by: group.created_by,
  }));
};

export const restoreGroupContext = async (userId: string, savedGroupId: string | null) => {
  const groups = await loadUserGroups(userId);
  const activeGroup = pickActiveGroup(groups, savedGroupId);

  if (!activeGroup) {
    return { groups: [], group: null, listId: null };
  }

  const { data: listData, error } = await supabase
    .from("shopping_lists")
    .select("id")
    .eq("group_id", activeGroup.id)
    .eq("ativa", true)
    .limit(1);

  if (error) {
    throw new Error(error.message);
  }

  return {
    groups,
    group: activeGroup,
    listId: listData?.[0]?.id ?? null,
  };
};

interface CurrentUserFallback {
  id?: string | null;
  name?: string | null;
}

export const loadMembers = async (
  groupId: string,
  currentUser?: CurrentUserFallback,
): Promise<MemberRecord[]> => {
  const { data: memberData, error: membersError } = await supabase
    .from("group_members")
    .select("user_id")
    .eq("group_id", groupId);

  if (membersError) throw new Error(membersError.message);

  const userIds = Array.from(new Set((memberData ?? []).map((member) => member.user_id)));
  if (userIds.length === 0) return [];

  const { data: profileData, error: profileError } = await supabase
    .from("profiles")
    .select("id, nome")
    .in("id", userIds);

  if (profileError) throw new Error(profileError.message);

  const profileById = new Map<string, string | null>(
    (profileData ?? []).map((profile) => [profile.id, profile.nome]),
  );

  return userIds.map((memberId) => {
    const profileName = profileById.get(memberId)?.trim();
    if (profileName) {
      return { id: memberId, nome: profileName };
    }

    const isSelf = Boolean(currentUser?.id && currentUser.id === memberId);
    const selfName = isSelf ? currentUser?.name?.trim() : "";

    return {
      id: memberId,
      nome: selfName || "Membro",
    };
  });
};

export const loadActiveList = async (groupId: string): Promise<ShoppingListRecord | null> => {
  // Query both ativa=true and status='active' to handle any data inconsistency.
  const { data, error } = await supabase
    .from("shopping_lists")
    .select("id, ativa, finalizada_em, closed_purchase_date, total, group_id")
    .eq("group_id", groupId)
    .or("ativa.eq.true,status.eq.active")
    .limit(1);

  if (error) throw new Error(error.message);
  return data?.[0] ?? null;
};

const isActiveShoppingListUniqueViolation = (message: string): boolean => {
  const normalizedMessage = message.toLowerCase();
  return (
    normalizedMessage.includes("idx_shopping_lists_active_group") ||
    normalizedMessage.includes("ux_shopping_lists_group_active") ||
    (normalizedMessage.includes("duplicate key") && normalizedMessage.includes("shopping_lists"))
  );
};

/**
 * Close any orphaned active lists for the group that may exist due to
 * data inconsistency between `ativa` and `status` columns.
 *
 * @param groupId - The group UUID
 * @param excludeListId - Optional list ID to skip during update
 */
const closeOrphanedActiveLists = async (groupId: string, excludeListId?: string): Promise<void> => {
  let query = supabase
    .from("shopping_lists")
    .update({
      ativa: false,
      status: "closed",
      finalizada_em: new Date().toISOString(),
    })
    .eq("group_id", groupId)
    .or("ativa.eq.true,status.eq.active");

  if (excludeListId) {
    query = query.neq("id", excludeListId);
  }

  await query;
};

export async function ensureActiveListForGroup(groupId: string): Promise<ShoppingListRecord> {
  const existing = await loadActiveList(groupId);
  if (existing) return existing;

  const { data, error } = await supabase
    .from("shopping_lists")
    .insert({ group_id: groupId, ativa: true, status: "active" })
    .select("id, ativa, finalizada_em, closed_purchase_date, total, group_id")
    .maybeSingle();

  if (error) {
    if (isActiveShoppingListUniqueViolation(error.message)) {
      // Another concurrent request might have created the list, try to find it.
      const concurrentList = await loadActiveList(groupId);
      if (concurrentList) return concurrentList;

      // If we still can't find an active list, there might be orphaned rows
      // blocking the unique constraint. Close them and retry once.
      await closeOrphanedActiveLists(groupId);

      const { data: retryData, error: retryError } = await supabase
        .from("shopping_lists")
        .insert({ group_id: groupId, ativa: true, status: "active" })
        .select("id, ativa, finalizada_em, closed_purchase_date, total, group_id")
        .maybeSingle();

      if (retryError) {
        // One more attempt to find an existing list after the retry insert failed.
        const lastChanceList = await loadActiveList(groupId);
        if (lastChanceList) return lastChanceList;
        throw new Error(retryError.message);
      }
      if (retryData) return retryData;
    }

    throw new Error(error.message);
  }
  if (!data) {
    throw new Error("Não foi possível criar a lista ativa do grupo");
  }
  return data;
}

const isMissingColumnError = (
  error: { code?: string; message?: string } | null | undefined,
  columnNames: string[],
): boolean => {
  if (!error) return false;
  const code = error.code ?? "";
  const message = (error.message ?? "").toLowerCase();
  const mentionsColumn = columnNames.some((col) => message.includes(col.toLowerCase()));
  if (!mentionsColumn) return false;
  return (
    code === "42703" ||
    code === "PGRST204" ||
    message.includes("does not exist") ||
    message.includes("schema cache")
  );
};

const isMissingUrgentColumnError = (
  error: { code?: string; message?: string } | null | undefined,
): boolean => isMissingColumnError(error, ["urgente"]);

const isMissingAuditColumnError = (
  error: { code?: string; message?: string } | null | undefined,
): boolean => isMissingColumnError(error, ["updated_by", "atualizado_em"]);

const isMissingPurchaseColumnError = (
  error: { code?: string; message?: string } | null | undefined,
): boolean =>
  isMissingColumnError(error, ["destino_estoque", "destination_metadata", "desconto"]);

const stripUrgente = <T extends { urgente?: boolean }>(payload: T): Omit<T, "urgente"> => {
  const copy = { ...payload };
  delete copy.urgente;
  return copy;
};

const LIST_ITEMS_SELECT_CORE =
  "id, nome, marca, produto_base, quantidade, quantidade_num, unidade, categoria, comprado, preco, preco_unitario, preco_total, criado_por, list_id, criado_em, data_validade, nao_aplica_validade, product_id, pack_label, pack_size, pack_unit";
const LIST_ITEMS_SELECT_BASE = `${LIST_ITEMS_SELECT_CORE}, atualizado_em, updated_by`;
const LIST_ITEMS_SELECT_WITH_URGENT = `${LIST_ITEMS_SELECT_BASE}, urgente`;
const LIST_ITEMS_SELECT_FULL = `${LIST_ITEMS_SELECT_WITH_URGENT}, destino_estoque, destination_metadata, desconto`;

export async function loadListItems(listId: string): Promise<ItemRecord[]> {
  let { data, error } = await supabase
    .from("items")
    .select(LIST_ITEMS_SELECT_FULL)
    .eq("list_id", listId)
    .order("criado_em", { ascending: true });

  if (error && isMissingPurchaseColumnError(error)) {
    const retry = await supabase
      .from("items")
      .select(LIST_ITEMS_SELECT_WITH_URGENT)
      .eq("list_id", listId)
      .order("criado_em", { ascending: true });
    data = retry.data as typeof data;
    error = retry.error;
  }

  let rows: ItemRecord[];
  if (!error) {
    rows = (data ?? []) as ItemRecord[];
  } else if (isMissingUrgentColumnError(error)) {
    const { data: fallbackData, error: fallbackError } = await supabase
      .from("items")
      .select(LIST_ITEMS_SELECT_BASE)
      .eq("list_id", listId)
      .order("criado_em", { ascending: true });

    if (fallbackError) {
      if (!isMissingAuditColumnError(fallbackError)) {
        throw new Error(fallbackError.message);
      }
      const { data: coreData, error: coreError } = await supabase
        .from("items")
        .select(LIST_ITEMS_SELECT_CORE)
        .eq("list_id", listId)
        .order("criado_em", { ascending: true });
      if (coreError) throw new Error(coreError.message);
      rows = ((coreData ?? []) as ItemRecord[]).map((item) => ({
        ...item,
        urgente: false,
      }));
    } else {
      rows = ((fallbackData ?? []) as ItemRecord[]).map((item) => ({
        ...item,
        urgente: false,
      }));
    }
  } else if (isMissingAuditColumnError(error)) {
    const { data: noAuditData, error: noAuditError } = await supabase
      .from("items")
      .select(`${LIST_ITEMS_SELECT_CORE}, urgente`)
      .eq("list_id", listId)
      .order("criado_em", { ascending: true });

    if (!noAuditError) {
      rows = (noAuditData ?? []) as ItemRecord[];
    } else if (isMissingUrgentColumnError(noAuditError)) {
      const { data: coreData, error: coreError } = await supabase
        .from("items")
        .select(LIST_ITEMS_SELECT_CORE)
        .eq("list_id", listId)
        .order("criado_em", { ascending: true });
      if (coreError) throw new Error(coreError.message);
      rows = ((coreData ?? []) as ItemRecord[]).map((item) => ({
        ...item,
        urgente: false,
      }));
    } else {
      throw new Error(noAuditError.message);
    }
  } else {
    throw new Error(error.message);
  }

  const updatedByIds = rows.map((item) => item.updated_by);
  const profileNames = await loadProfileNamesByIds(updatedByIds);
  if (profileNames.size === 0) return rows;

  return rows.map((item) =>
    item.updated_by
      ? { ...item, updated_by_name: profileNames.get(item.updated_by) ?? null }
      : item,
  );
}

export interface AddListItemInput {
  id?: string;
  listId: string;
  nome: string;
  quantidade: string;
  categoria: string;
  price?: number | null;
  precoUnitario?: number | null;
  precoTotal?: number | null;
  comprado?: boolean;
  urgente?: boolean;
  createdBy?: string | null;
  /** Marca opcional informada pelo usuário na lista */
  marca?: string | null;
  /** Produto base explícito opcional */
  produtoBase?: string | null;
  /** Embalagem informada na compra (ex: "pacote") */
  packLabel?: string | null;
  /** Rendimento por embalagem em unidade de estoque */
  packSize?: number | null;
  /** Unidade do rendimento (ex: "Kg", "g") */
  packUnit?: string | null;
  /** Destino ao finalizar compra: stock | freezer | beverage */
  destinoEstoque?: PurchaseDestination;
  /** Metadados opcionais para freezer ou beverage */
  destinationMetadata?: PurchaseDestinationMetadata;
  /** Desconto em R$ aplicado ao item */
  desconto?: number | null;
}

const isDuplicatePrimaryKeyError = (
  error: { code?: string; message?: string } | null | undefined,
): boolean => {
  if (!error) return false;
  return (
    error.code === "23505" ||
    (error.message ?? "").toLowerCase().includes("duplicate key value violates unique constraint")
  );
};

export async function addListItem(input: AddListItemInput): Promise<void> {
  const parsed = parseListQuantityLabel(input.quantidade);
  const parts = extractProductParts(input.nome);
  const resolvedBrand =
    input.marca !== undefined ? (input.marca?.trim() || null) : parts.brand;
  const resolvedBaseProduct =
    input.produtoBase !== undefined ? (input.produtoBase?.trim() || parts.baseProduct) : parts.baseProduct;
  const destino = inferPurchaseDestination(input.categoria, input.destinoEstoque);
  const desconto =
    input.desconto !== undefined && input.desconto !== null && Number.isFinite(input.desconto)
      ? Math.max(0, Number(input.desconto.toFixed(2)))
      : 0;
  const basePayload = {
    ...(input.id ? { id: input.id } : {}),
    list_id: input.listId,
    nome: input.nome,
    marca: resolvedBrand,
    produto_base: resolvedBaseProduct,
    quantidade: input.quantidade,
    quantidade_raw: input.quantidade,
    quantidade_num: parsed.quantidade,
    unidade: parsed.unidade,
    categoria: input.categoria,
    preco: input.price ?? null,
    preco_unitario: input.precoUnitario ?? null,
    preco_total: input.precoTotal ?? input.price ?? null,
    comprado: input.comprado ?? false,
    criado_por: input.createdBy ?? null,
    pack_label: input.packLabel ?? null,
    pack_size: input.packSize ?? null,
    pack_unit: input.packUnit ?? null,
  };

  const { error } = await supabase.from("items").insert({
    ...basePayload,
    urgente: input.urgente ?? false,
    destino_estoque: destino,
    desconto,
    ...(input.destinationMetadata ? { destination_metadata: input.destinationMetadata } : {}),
  });

  if (!error) return;
  if (input.id && isDuplicatePrimaryKeyError(error)) return;

  if (isMissingPurchaseColumnError(error)) {
    const { error: withoutDestError } = await supabase.from("items").insert({
      ...basePayload,
      urgente: input.urgente ?? false,
    });
    if (!withoutDestError || (input.id && isDuplicatePrimaryKeyError(withoutDestError))) return;
    if (!isMissingUrgentColumnError(withoutDestError)) {
      throw new Error(withoutDestError.message);
    }
  } else if (!isMissingUrgentColumnError(error)) {
    throw new Error(error.message);
  }

  const { error: fallbackError } = await supabase.from("items").insert(basePayload);
  if (fallbackError && !(input.id && isDuplicatePrimaryKeyError(fallbackError))) {
    throw new Error(fallbackError.message);
  }
}

/**
 * Updates the target storage destination (`stock`, `freezer`, or `beverage`)
 * for an active shopping list item.
 *
 * @param itemId - Shopping list item UUID
 * @param destination - New destination
 */
export const updateListItemDestination = async (
  itemId: string,
  destination: PurchaseDestination,
): Promise<void> => {
  const { error } = await supabase
    .from("items")
    .update({ destino_estoque: destination })
    .eq("id", itemId);
  if (error) throw new Error(error.message);
};

/**
 * Atualiza o nome de um item da lista de compras e re-extrai sua marca e produto base.
 *
 * @param itemId - O identificador único do item
 * @param nome - O novo nome textual do item
 */
export const updateListItemName = async (itemId: string, nome: string): Promise<void> => {
  const parts = extractProductParts(nome);
  const { error } = await supabase
    .from("items")
    .update({
      nome,
      marca: parts.brand,
      produto_base: parts.baseProduct,
    })
    .eq("id", itemId);

  if (error) throw new Error(error.message);
};

export async function toggleListItemPurchased(itemId: string, purchased: boolean): Promise<void> {
  const { error } = await supabase.from("items").update({ comprado: purchased }).eq("id", itemId);

  if (error) throw new Error(error.message);
}

/**
 * Alterna o estado de urgencia de um item da lista de compras.
 */
export const toggleListItemUrgent = async (itemId: string, urgente: boolean): Promise<void> => {
  const { error } = await supabase.from("items").update({ urgente }).eq("id", itemId);

  if (error) throw new Error(error.message);
};

export async function updateListItemPrice(itemId: string, price: number | null): Promise<void> {
  const { error } = await supabase
    .from("items")
    .update({ preco: price, preco_total: price, preco_unitario: null })
    .eq("id", itemId);

  if (error) throw new Error(error.message);
}

/**
 * Updates the unit price (R$/unit) of an item and calculates preco_total automatically.
 * Used when the user enters price-per-kg or price-per-unit instead of a total.
 */
export async function updateListItemUnitPrice(
  itemId: string,
  unitPrice: number | null,
  quantityNum: number,
): Promise<void> {
  const precoTotal =
    unitPrice !== null && quantityNum > 0 ? Math.round(unitPrice * quantityNum * 100) / 100 : null;

  const { error } = await supabase
    .from("items")
    .update({ preco_unitario: unitPrice, preco_total: precoTotal, preco: precoTotal })
    .eq("id", itemId);

  if (error) throw new Error(error.message);
}

export async function updateListItemQuantity(itemId: string, quantity: string): Promise<void> {
  const parsed = parseListQuantityLabel(quantity);
  const { error } = await supabase
    .from("items")
    .update({
      quantidade: quantity,
      quantidade_raw: quantity,
      quantidade_num: parsed.quantidade,
      unidade: parsed.unidade,
    })
    .eq("id", itemId);

  if (error) throw new Error(error.message);
}

export interface ApplyReceiptMatchInput {
  itemId: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
  discount?: number;
  destination?: PurchaseDestination;
  validityDate?: string | null;
  naoAplicaValidade?: boolean;
  receiptName?: string | null;
  marca?: string | null;
}

/**
 * Aplica os dados de um item da nota fiscal (NFC-e) a um item existente na lista de compras
 * em uma única atualização atômica, preservando a validade já preenchida.
 *
 * @param input - Dados conciliados do item da nota fiscal e ID do item na lista
 * @returns Promessa resolvida quando o item for atualizado
 */
export const applyReceiptMatchToListItem = async (
  input: ApplyReceiptMatchInput,
): Promise<void> => {
  const quantityLabel = `${input.quantity} ${input.unit}`;
  const parsed = parseListQuantityLabel(quantityLabel);
  const receiptIdentity = input.receiptName
    ? extractStockProductIdentity(input.receiptName, input.marca)
    : null;
  const resolvedBrand = input.marca?.trim() || receiptIdentity?.brand || undefined;
  const updatePayload: {
    quantidade: string;
    quantidade_raw: string;
    quantidade_num: number;
    unidade: Unit;
    preco_unitario: number;
    preco_total: number;
    preco: number;
    comprado: boolean;
    desconto?: number;
    destino_estoque?: PurchaseDestination;
    data_validade?: string | null;
    nao_aplica_validade?: boolean;
    marca?: string | null;
    produto_base?: string | null;
  } = {
    quantidade: quantityLabel,
    quantidade_raw: quantityLabel,
    quantidade_num: parsed.quantidade,
    unidade: parsed.unidade,
    preco_unitario: input.unitPrice,
    preco_total: input.totalPrice,
    preco: input.totalPrice,
    comprado: true,
  };

  if (resolvedBrand) {
    updatePayload.marca = resolvedBrand;
  }
  if (receiptIdentity?.baseProduct) {
    updatePayload.produto_base = receiptIdentity.baseProduct;
  }

  if (input.discount !== undefined) {
    updatePayload.desconto = Math.max(0, Number(input.discount.toFixed(2)));
  }
  if (input.destination !== undefined) {
    updatePayload.destino_estoque = input.destination;
  }
  if (input.validityDate !== undefined) {
    updatePayload.data_validade = input.validityDate;
  }
  if (input.naoAplicaValidade !== undefined) {
    updatePayload.nao_aplica_validade = input.naoAplicaValidade;
  }

  let { error } = await supabase
    .from("items")
    .update(updatePayload)
    .eq("id", input.itemId);

  if (error && isMissingPurchaseColumnError(error)) {
    const fallbackPayload = { ...updatePayload };
    delete fallbackPayload.desconto;
    delete fallbackPayload.destino_estoque;
    const retry = await supabase
      .from("items")
      .update(fallbackPayload)
      .eq("id", input.itemId);
    error = retry.error;
  }

  if (error) throw new Error(error.message);
};

export async function deleteListItem(itemId: string): Promise<void> {
  const { error } = await supabase.from("items").delete().eq("id", itemId);

  if (error) throw new Error(error.message);
}

export async function deleteListItemsBulk(itemIds: string[]): Promise<void> {
  if (itemIds.length === 0) return;
  const { error } = await supabase.from("items").delete().in("id", itemIds);

  if (error) throw new Error(error.message);
}

/**
 * Updates the expiration date or sets the non-perishable flag for an item in the active shopping list.
 * This is used to persist temporary validity choices before checkout.
 *
 * @param itemId - The UUID of the shopping list item.
 * @param validityDate - The expiration date in YYYY-MM-DD format, or null to clear.
 * @param naoAplicaValidade - Optional flag indicating the item does not expire.
 */
export async function updateListItemValidityDate(
  itemId: string,
  validityDate: string | null,
  naoAplicaValidade?: boolean,
): Promise<void> {
  const updateData: { data_validade: string | null; nao_aplica_validade?: boolean } = {
    data_validade: validityDate,
  };
  if (naoAplicaValidade !== undefined) {
    updateData.nao_aplica_validade = naoAplicaValidade;
  }

  const { error } = await supabase.from("items").update(updateData).eq("id", itemId);

  if (error) throw new Error(error.message);
}

/**
 * Updates the pack/package conversion info for a shopping list item.
 * This defines how many base units fit in each purchased package.
 *
 * @param itemId - UUID of the shopping list item
 * @param packLabel - Package name (ex: "pacote", "caixa") — null to clear
 * @param packSize - How many base units per package (ex: 5 for 5 kg) — null to clear
 * @param packUnit - Unit of the pack size (ex: "Kg", "g", "Un") — null to clear
 */
export async function updateListItemPackSize(
  itemId: string,
  packLabel: string | null,
  packSize: number | null,
  packUnit: string | null,
): Promise<void> {
  const { error } = await supabase
    .from("items")
    .update({ pack_label: packLabel, pack_size: packSize, pack_unit: packUnit })
    .eq("id", itemId);

  if (error) throw new Error(error.message);
}

export async function duplicateShoppingListToActive(
  groupId: string,
  sourceListId: string,
  createdBy?: string | null,
): Promise<{ targetListId: string; duplicatedCount: number }> {
  const sourceItems = await loadListItems(sourceListId);
  const activeList = await ensureActiveListForGroup(groupId);

  if (sourceItems.length === 0) {
    return { targetListId: activeList.id, duplicatedCount: 0 };
  }

  const targetItems = await loadListItems(activeList.id);
  const existingKeys = new Set(
    targetItems.map((item) => {
      return `${item.nome.trim().toLowerCase()}::${item.quantidade.trim().toLowerCase()}::${item.categoria.trim().toLowerCase()}`;
    }),
  );

  const itemsToInsert = sourceItems
    .filter((item) => {
      const key = `${item.nome.trim().toLowerCase()}::${item.quantidade.trim().toLowerCase()}::${item.categoria.trim().toLowerCase()}`;
      return !existingKeys.has(key);
    })
    .map((item) => {
      const parts = extractProductParts(item.nome);
      return {
        list_id: activeList.id,
        nome: item.nome,
        marca: parts.brand,
        produto_base: parts.baseProduct,
        quantidade: item.quantidade,
        categoria: item.categoria,
        preco: item.preco,
        comprado: false,
        urgente: false,
        destino_estoque: inferPurchaseDestination(item.categoria, item.destino_estoque ?? null),
        criado_por: createdBy ?? item.criado_por ?? null,
      };
    });

  if (itemsToInsert.length === 0) {
    return { targetListId: activeList.id, duplicatedCount: 0 };
  }

  const { error } = await supabase.from("items").insert(itemsToInsert);

  if (error) {
    if (isMissingPurchaseColumnError(error)) {
      const withoutDest = itemsToInsert.map((entry) => {
        const copy: Record<string, unknown> = { ...entry };
        delete copy.destino_estoque;
        return copy;
      });
      const { error: retryErr } = await supabase.from("items").insert(withoutDest as never);
      if (!retryErr) {
        return { targetListId: activeList.id, duplicatedCount: itemsToInsert.length };
      }
      if (!isMissingUrgentColumnError(retryErr)) {
        throw new Error(retryErr.message);
      }
    } else if (!isMissingUrgentColumnError(error)) {
      throw new Error(error.message);
    }

    const itemsWithoutUrgente = itemsToInsert.map((entry) => {
      const copy: Record<string, unknown> = { ...stripUrgente(entry) };
      delete copy.destino_estoque;
      return copy;
    });
    const { error: fallbackError } = await supabase.from("items").insert(itemsWithoutUrgente as never);
    if (fallbackError) {
      throw new Error(fallbackError.message);
    }
  }

  return { targetListId: activeList.id, duplicatedCount: itemsToInsert.length };
}

const parseListQuantityLabel = (rawQuantity: string): { quantidade: number; unidade: Unit } => {
  const normalized = rawQuantity.trim().replace(/\s+/g, " ");
  const match = normalized.match(/^(\d+(?:[.,]\d+)?)(?:\s+([a-zA-Z]+))?$/);

  if (!match) {
    return { quantidade: 1, unidade: "Un" };
  }

  const parsedQuantity = Number.parseFloat(match[1].replace(",", "."));
  const quantidade = Number.isFinite(parsedQuantity) && parsedQuantity > 0 ? parsedQuantity : 1;

  return {
    quantidade,
    unidade: toUnit(match[2]),
  };
};

export async function finishShoppingList(
  listId: string,
  groupId: string,
  purchaseDate?: string,
): Promise<string | null> {
  const effectivePurchaseDate = purchaseDate
    ? purchaseDate.slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  try {
    const { data: rpcData, error: rpcError } = await supabase.rpc("rpc_finalize_shopping_list", {
      p_list_id: listId,
      p_purchase_date: effectivePurchaseDate,
    });

    if (rpcError) {
      console.warn("Erro retornado pela RPC rpc_finalize_shopping_list:", rpcError);
    }

    if (!rpcError && rpcData) {
      const normalizedRpcData = Array.isArray(rpcData)
        ? (rpcData[0] as FinalizeShoppingRpcResult | undefined)
        : (rpcData as FinalizeShoppingRpcResult);

      if (normalizedRpcData?.next_list_id) {
        return normalizedRpcData.next_list_id;
      }
    }
  } catch (err) {
    console.warn("Falha ao executar rpc_finalize_shopping_list, usando fallback:", err);
    // Fallback para implementação legada quando a RPC ainda não estiver disponível.
  }

  const finishItemsSelectBase =
    "id, nome, marca, produto_base, quantidade, quantidade_num, unidade, categoria, comprado, preco, preco_unitario, preco_total, criado_por, data_validade, pack_label, pack_size, pack_unit";
  const initialItemsResult = await supabase
    .from("items")
    .select(`${finishItemsSelectBase}, urgente`)
    .eq("list_id", listId);

  let items = initialItemsResult.data as Array<{
    id: string;
    nome: string;
    marca?: string | null;
    produto_base?: string | null;
    quantidade: string;
    quantidade_num?: number | null;
    unidade?: string | null;
    categoria: string;
    comprado: boolean;
    urgente?: boolean;
    preco: number | null;
    preco_unitario: number | null;
    preco_total: number | null;
    criado_por: string | null;
    data_validade: string | null;
    pack_label?: string | null;
    pack_size?: number | null;
    pack_unit?: string | null;
  }> | null;
  let itemsError = initialItemsResult.error;

  if (itemsError && isMissingUrgentColumnError(itemsError)) {
    const fallbackItemsResult = await supabase
      .from("items")
      .select(finishItemsSelectBase)
      .eq("list_id", listId);
    items = (fallbackItemsResult.data ?? []).map((item) => ({
      ...item,
      urgente: false,
    }));
    itemsError = fallbackItemsResult.error;
  }

  if (itemsError) throw new Error(itemsError.message);

  const todayDate = effectivePurchaseDate;
  // Prefer preco_total (unit-price-based) over preco (manually entered total) for accuracy.
  const total = (items ?? []).reduce((sum, item) => sum + (item.preco_total ?? item.preco ?? 0), 0);

  const boughtItems = (items ?? []).filter((item) => item.comprado);
  const pendingItems = (items ?? []).filter((item) => !item.comprado);
  const sourceItems = boughtItems;

  if (sourceItems.length > 0) {
    const currentStockItems = await getStockItems(groupId, { includeArchived: true });
    const stockByKey = new Map(
      currentStockItems.map((stockItem) => {
        const siIdentity = extractStockProductIdentity(stockItem.nome);
        return [`${siIdentity.normalizedBaseKey}::${stockItem.unidade.toLowerCase()}`, stockItem];
      }),
    );
    type AggregatedStockUpdate = {
      key: string;
      nome: string;
      categoria: string | null | undefined;
      unidade: Unit;
      quantidade: number;
    };
    const aggregatedStockUpdates = new Map<string, AggregatedStockUpdate>();

    const stockItemsArr = Array.from(stockByKey.values());

    for (const boughtItem of sourceItems) {
      const parsed = parseListQuantityLabel(boughtItem.quantidade);
      if (parsed.quantidade <= 0) continue;

      const identity = extractStockProductIdentity(boughtItem.nome, boughtItem.marca);
      const itemName = identity.normalizedBaseKey || boughtItem.nome.trim().toLowerCase();
      const baseDisplayName = identity.baseProduct || boughtItem.nome.trim();
      const itemUnit = parsed.unidade.toLowerCase();

      let key = `${itemName}::${itemUnit}`;
      let matchedStockItem = stockByKey.get(key);

      let isPackConversion = false;
      let conversionFactor = 1;

      // Priority 1: item has explicit pack_size (informed by user in the shopping list)
      if (boughtItem.pack_size && boughtItem.pack_size > 0) {
        isPackConversion = true;
        conversionFactor = boughtItem.pack_size;
        // The stock unit is the pack_unit from the item (e.g., "Kg") or infer from stock
        const stockUnit = (boughtItem.pack_unit ?? "").toLowerCase();
        // Try to match by base name + pack_unit as the base unit
        if (!matchedStockItem && stockUnit) {
          matchedStockItem = stockItemsArr.find(
            (si) =>
              isSameStockBaseProduct(si.nome, baseDisplayName) &&
              si.unidade.toLowerCase() === stockUnit,
          );
          if (matchedStockItem) {
            key = `${itemName}::${matchedStockItem.unidade.toLowerCase()}`;
          }
        }
        if (!matchedStockItem) {
          // Fallback: match by base name only and use first result
          matchedStockItem = stockItemsArr.find((si) =>
            isSameStockBaseProduct(si.nome, baseDisplayName),
          );
          if (matchedStockItem) {
            key = `${itemName}::${matchedStockItem.unidade.toLowerCase()}`;
          }
        }
      } else if (!matchedStockItem) {
        // Priority 2: match by pack_label on stock_items (legacy behavior)
        matchedStockItem = stockItemsArr.find(
          (si) =>
            isSameStockBaseProduct(si.nome, baseDisplayName) &&
            si.pack_label?.trim().toLowerCase() === itemUnit,
        );

        if (matchedStockItem && matchedStockItem.pack_size) {
          isPackConversion = true;
          conversionFactor = matchedStockItem.pack_size;
          key = `${itemName}::${matchedStockItem.unidade.toLowerCase()}`;
        }
      }

      const finalQuantity = parsed.quantidade * conversionFactor;
      const existingAggregatedUpdate = aggregatedStockUpdates.get(key);

      if (existingAggregatedUpdate) {
        existingAggregatedUpdate.quantidade += finalQuantity;
        continue;
      }

      aggregatedStockUpdates.set(key, {
        key,
        nome: baseDisplayName,
        categoria: boughtItem.categoria,
        unidade:
          isPackConversion && boughtItem.pack_unit
            ? (toUnit(boughtItem.pack_unit) as Unit)
            : isPackConversion && matchedStockItem
              ? (matchedStockItem.unidade as Unit)
              : (parsed.unidade as Unit),
        quantidade: finalQuantity,
      });
    }

    const savedStockItems = await Promise.all(
      Array.from(aggregatedStockUpdates.values()).map(async (aggregatedUpdate) => {
        const existingStockItem = stockByKey.get(aggregatedUpdate.key);

        return upsertStockItem({
          id: existingStockItem?.id,
          groupId,
          nome: aggregatedUpdate.nome,
          categoria: existingStockItem?.categoria ?? aggregatedUpdate.categoria ?? "Outros",
          unidade: aggregatedUpdate.unidade,
          quantidade: (existingStockItem?.quantidade ?? 0) + aggregatedUpdate.quantidade,
          quantidadeMinima: existingStockItem?.quantidade_minima ?? 0,
          tamanhoPorcao: existingStockItem?.tamanho_porcao ?? 1,
          autoAdicionarLista: existingStockItem?.auto_adicionar_lista ?? false,
          consumoFrequencia: existingStockItem?.consumo_frequencia ?? "weekly",
          consumoValor: existingStockItem?.consumo_valor ?? 0,
          dataCompra: todayDate,
          dataValidade: existingStockItem?.data_validade ?? null,
          archivedAt: existingStockItem?.archived_at ? null : undefined,
        });
      }),
    );

    for (const savedStockItem of savedStockItems) {
      const siIdentity = extractStockProductIdentity(savedStockItem.nome);
      const key = `${siIdentity.normalizedBaseKey}::${savedStockItem.unidade.toLowerCase()}`;
      stockByKey.set(key, savedStockItem);
    }

    // Create stock lots and movements for each bought item (mirrors RPC behavior)
    for (const boughtItem of sourceItems) {
      const parsed = parseListQuantityLabel(boughtItem.quantidade);
      if (parsed.quantidade <= 0) continue;

      const identity = extractStockProductIdentity(boughtItem.nome, boughtItem.marca);
      const baseDisplayName = identity.baseProduct || boughtItem.nome.trim();
      const itemUnit = parsed.unidade.toLowerCase();

      let isPackConversion = false;
      let conversionFactor = 1;

      const stockItemsArr = Array.from(stockByKey.values());
      let matchedStockItem = stockItemsArr.find(
        (si) =>
          isSameStockBaseProduct(si.nome, baseDisplayName) && si.unidade.toLowerCase() === itemUnit,
      );

      // Priority 1: use pack_size explicitly informed in the list item
      if (boughtItem.pack_size && boughtItem.pack_size > 0) {
        isPackConversion = true;
        conversionFactor = boughtItem.pack_size;
        const stockUnit = (boughtItem.pack_unit ?? "").toLowerCase();
        if (!matchedStockItem && stockUnit) {
          matchedStockItem = stockItemsArr.find(
            (si) =>
              isSameStockBaseProduct(si.nome, baseDisplayName) &&
              si.unidade.toLowerCase() === stockUnit,
          );
        }
        if (!matchedStockItem) {
          matchedStockItem = stockItemsArr.find((si) =>
            isSameStockBaseProduct(si.nome, baseDisplayName),
          );
        }
      } else if (!matchedStockItem) {
        // Priority 2: legacy pack_label on stock_items
        matchedStockItem = stockItemsArr.find(
          (si) =>
            isSameStockBaseProduct(si.nome, baseDisplayName) &&
            si.pack_label?.trim().toLowerCase() === itemUnit,
        );
        if (matchedStockItem && matchedStockItem.pack_size) {
          isPackConversion = true;
          conversionFactor = matchedStockItem.pack_size;
        }
      }

      if (!matchedStockItem) continue;

      const finalQuantity = parsed.quantidade * conversionFactor;
      const finalUnit = matchedStockItem.unidade;

      const precoTotal = boughtItem.preco_total ?? boughtItem.preco ?? null;
      const precoUnitario =
        boughtItem.preco_unitario ??
        (precoTotal != null && parsed.quantidade > 0
          ? Math.round((precoTotal / parsed.quantidade) * 100) / 100
          : null);

      const precoUnitarioConvertido =
        isPackConversion && precoTotal != null && finalQuantity > 0
          ? Math.round((precoTotal / finalQuantity) * 100) / 100
          : precoUnitario;

      try {
        const lot = await createStockLot({
          stockItemId: matchedStockItem.id,
          sourceListItemId: boughtItem.id,
          quantidade: finalQuantity,
          unidade: finalUnit,
          custoUnitario: precoUnitarioConvertido,
          custoTotal: precoTotal != null ? precoTotal : null,
          dataCompra: todayDate,
          dataValidade: boughtItem.data_validade ?? null,
          createdBy: boughtItem.criado_por,
          marca: boughtItem.marca ?? identity.brand ?? null,
          nomeOriginal: boughtItem.nome,
          packSize: boughtItem.pack_size ?? null,
          packUnit: boughtItem.pack_unit ?? (boughtItem.pack_size ? finalUnit : null),
          packLabel: boughtItem.pack_label ?? (boughtItem.pack_size ? "pct" : null),
        });

        await recordStockMovement({
          itemId: matchedStockItem.id,
          tipo: "entrada",
          quantidade: finalQuantity,
          observacao: isPackConversion
            ? `Entrada por compra de ${parsed.quantidade} ${parsed.unidade} (convertido para ${finalUnit})`
            : "Entrada por finalização de compra",
          createdBy: boughtItem.criado_por,
          lotId: lot.id,
          unidade: finalUnit,
          custoUnitarioRef: precoUnitarioConvertido,
          origem: "list_finalize",
          sourceListId: listId,
          sourceListItemId: boughtItem.id,
        });
      } catch (lotError) {
        // Non-critical: if lot creation fails, the stock item quantity was already updated
        console.warn("Falha ao criar lote para item:", boughtItem.nome, lotError);
      }
    }
  }

  // Close the current list AND any other orphaned active lists for this group.
  // This prevents unique constraint violations from stale data.
  const { error: updateError } = await supabase
    .from("shopping_lists")
    .update({
      ativa: false,
      status: "closed",
      finalizada_em: new Date().toISOString(),
      closed_purchase_date: todayDate,
      total: total > 0 ? total : null,
    })
    .eq("id", listId);

  if (updateError) throw new Error(updateError.message);

  // Also close any other orphaned active lists for the group to avoid constraint conflicts.
  await closeOrphanedActiveLists(groupId);

  const nextList = await ensureActiveListForGroup(groupId);

  if (pendingItems.length > 0) {
    const pendingPayload = pendingItems.map((item) => ({
      list_id: nextList.id,
      nome: item.nome,
      quantidade: item.quantidade,
      categoria: item.categoria,
      preco: item.preco,
      comprado: false,
      urgente: item.urgente ?? false,
      criado_por: item.criado_por,
    }));

    const { error: pendingInsertError } = await supabase.from("items").insert(pendingPayload);

    if (pendingInsertError) {
      if (!isMissingUrgentColumnError(pendingInsertError)) {
        throw new Error(pendingInsertError.message);
      }

      const pendingWithoutUrgente = pendingPayload.map(stripUrgente);
      const { error: fallbackInsertError } = await supabase
        .from("items")
        .insert(pendingWithoutUrgente);

      if (fallbackInsertError) {
        throw new Error(fallbackInsertError.message);
      }
    }
  }

  return nextList.id;
}

export async function loadShoppingHistory(groupId: string): Promise<ShoppingListRecord[]> {
  const historySelectWithAudit =
    "id, ativa, finalizada_em, closed_purchase_date, total, group_id, updated_by, atualizado_em, items(*)";
  const historySelectBase =
    "id, ativa, finalizada_em, closed_purchase_date, total, group_id, items(*)";

  const { data, error } = await supabase
    .from("shopping_lists")
    .select(historySelectWithAudit)
    .eq("group_id", groupId)
    .eq("ativa", false)
    .order("finalizada_em", { ascending: false });

  let records: ShoppingListRecord[];
  if (!error) {
    records = (data ?? []) as ShoppingListRecord[];
  } else {
    if (!isMissingAuditColumnError(error)) {
      throw new Error(error.message);
    }

    const { data: fallbackData, error: fallbackError } = await supabase
      .from("shopping_lists")
      .select(historySelectBase)
      .eq("group_id", groupId)
      .eq("ativa", false)
      .order("finalizada_em", { ascending: false });

    if (fallbackError) throw new Error(fallbackError.message);
    records = (fallbackData ?? []) as ShoppingListRecord[];
  }

  const auditUserIds: Array<string | null | undefined> = [];
  for (const list of records) {
    auditUserIds.push(list.updated_by);
    for (const item of list.items ?? []) {
      auditUserIds.push(item.updated_by);
    }
  }

  const profileNames = await loadProfileNamesByIds(auditUserIds);
  const enrichedRecords =
    profileNames.size === 0
      ? records
      : records.map((list) => ({
          ...list,
          updated_by_name: list.updated_by
            ? (profileNames.get(list.updated_by) ?? null)
            : list.updated_by_name,
          items: list.items?.map((item) => ({
            ...item,
            updated_by_name: item.updated_by
              ? (profileNames.get(item.updated_by) ?? null)
              : item.updated_by_name,
          })),
        }));

  return enrichedRecords.sort((first, second) => {
    const firstDate = first.finalizada_em ?? first.closed_purchase_date ?? "";
    const secondDate = second.finalizada_em ?? second.closed_purchase_date ?? "";
    return secondDate.localeCompare(firstDate);
  });
}

export const updateShoppingHistoryPurchaseDate = async (
  listId: string,
  purchaseDate: string,
): Promise<void> => {
  const normalizedDate = purchaseDate.trim();
  if (!normalizedDate) {
    throw new Error("Data de compra inválida");
  }

  const { error } = await supabase
    .from("shopping_lists")
    .update({ closed_purchase_date: normalizedDate })
    .eq("id", listId)
    .eq("ativa", false);

  if (error) throw new Error(error.message);
};

export const deleteShoppingHistory = async (listId: string): Promise<void> => {
  const { error } = await supabase
    .from("shopping_lists")
    .delete()
    .eq("id", listId)
    .eq("ativa", false);

  if (error) throw new Error(error.message);
};

export async function createGroupForCurrentUser(groupName: string): Promise<{
  groupId: string;
  inviteCode: string;
  listId: string | null;
  groupName: string;
}> {
  const code = Math.random().toString(36).slice(2, 10).toUpperCase();

  let group: { id: string; nome: string; codigo_convite: string } | null = null;

  const { data: groupId, error: rpcError } = await supabase.rpc("create_group", {
    group_name: groupName.trim(),
    invite_code: code,
  });

  if (!rpcError && groupId) {
    const { data: createdGroup, error: groupError } = await supabase
      .from("groups")
      .select("id, nome, codigo_convite")
      .eq("id", groupId)
      .maybeSingle();

    if (groupError) throw new Error(groupError.message);
    if (!createdGroup) {
      throw new Error(
        "Grupo criado, mas não visível pelo usuário atual. Verifique policy SELECT em groups.",
      );
    }
    group = createdGroup;
  } else {
    // Fallback for projects that do not have the create_group RPC in schema cache.
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) throw new Error(authError.message);

    const currentUserId = authData.user?.id;
    if (!currentUserId) throw new Error("Usuário não autenticado para criar grupo");

    const { data: insertedGroup, error: insertedGroupError } = await supabase
      .from("groups")
      .insert({ nome: groupName.trim(), codigo_convite: code })
      .select("id, nome, codigo_convite")
      .maybeSingle();

    if (insertedGroupError) throw new Error(insertedGroupError.message);
    if (!insertedGroup) {
      throw new Error("Não foi possível recuperar o grupo recém-criado");
    }

    const { error: memberError } = await supabase
      .from("group_members")
      .insert({ group_id: insertedGroup.id, user_id: currentUserId });

    if (memberError) throw new Error(memberError.message);
    group = insertedGroup;
  }

  if (!group) throw new Error("Não foi possível criar o grupo");

  const { data: list, error: listError } = await supabase
    .from("shopping_lists")
    .insert({ group_id: group.id, ativa: true, status: "active" })
    .select("id")
    .maybeSingle();

  if (listError) throw new Error(listError.message);
  if (!list) throw new Error("Não foi possível criar a lista inicial do grupo");

  return {
    groupId: group.id,
    inviteCode: code,
    listId: list.id,
    groupName: group.nome,
  };
}

export async function joinGroupByCode(
  inviteCode: string,
  userId: string,
): Promise<{
  groupId: string;
  groupName: string;
  inviteCode: string;
  listId: string | null;
}> {
  const normalizedCode = normalizeInviteCode(inviteCode);

  type JoinGroupRpcResult = {
    group_id: string;
    group_name: string;
    invite_code: string;
  };

  const isJoinGroupRpcResult = (value: unknown): value is JoinGroupRpcResult => {
    if (typeof value !== "object" || value === null) return false;
    const obj = value as Record<string, unknown>;
    return (
      typeof obj.group_id === "string" &&
      typeof obj.group_name === "string" &&
      typeof obj.invite_code === "string"
    );
  };

  const { data: rpcJoinData, error: rpcJoinError } = await supabase.rpc("join_group_by_code", {
    invite_code_input: normalizedCode,
  });

  if (!rpcJoinError && rpcJoinData) {
    const rawJoined: unknown = Array.isArray(rpcJoinData) ? rpcJoinData[0] : rpcJoinData;
    if (isJoinGroupRpcResult(rawJoined)) {
      const activeList = await ensureActiveListForGroup(rawJoined.group_id);

      return {
        groupId: rawJoined.group_id,
        groupName: rawJoined.group_name,
        inviteCode: rawJoined.invite_code,
        listId: activeList?.id ?? null,
      };
    }
  }

  const { data: group, error: groupError } = await supabase
    .from("groups")
    .select("id, nome, codigo_convite")
    .eq("codigo_convite", normalizedCode)
    .maybeSingle();

  if (groupError) throw new Error(groupError.message);
  if (!group) {
    throw new Error(
      "Grupo não encontrado para este código (ou sem permissão RLS para leitura por código de convite).",
    );
  }

  const { data: existing, error: existingError } = await supabase
    .from("group_members")
    .select("user_id")
    .eq("group_id", group.id)
    .eq("user_id", userId)
    .maybeSingle();

  if (existingError) throw new Error(existingError.message);

  if (!existing) {
    const { error: joinError } = await supabase
      .from("group_members")
      .insert({ group_id: group.id, user_id: userId });

    if (joinError) throw new Error(joinError.message);
  }

  const activeList = await ensureActiveListForGroup(group.id);

  return {
    groupId: group.id,
    groupName: group.nome,
    inviteCode: group.codigo_convite,
    listId: activeList?.id ?? null,
  };
}

export async function leaveGroup(groupId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from("group_members")
    .delete()
    .eq("group_id", groupId)
    .eq("user_id", userId);

  if (error) throw new Error(error.message);
}

export async function deleteGroup(groupId: string): Promise<void> {
  const { data, error } = await supabase.from("groups").delete().eq("id", groupId).select("id");

  if (error) throw new Error(error.message);
  if (!data || data.length === 0) {
    throw new Error("Você não tem permissão para excluir este grupo ou ele não existe.");
  }
}

export async function createShoppingListForGroup(groupId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("shopping_lists")
    .insert({ group_id: groupId, ativa: true, status: "active" })
    .select("id")
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data?.id ?? null;
}

export type StockFrequency = "daily" | "weekly" | "monthly";

export interface ProductCatalogRecord {
  id: string;
  group_id: string;
  nome: string;
  categoria: string;
  unidade_estoque: string;
  ean: string | null;
}

export interface StockItemRecord {
  id: string;
  group_id: string;
  nome: string;
  categoria: string;
  unidade: Unit;
  quantidade: number;
  quantidade_minima: number;
  tamanho_porcao: number;
  na_lista: boolean;
  auto_adicionar_lista: boolean;
  consumo_frequencia: StockFrequency;
  consumo_valor: number;
  data_compra: string | null;
  data_validade: string | null;
  data_validade_alerta: string | null;
  validade_nao_aplica: boolean;
  ultimo_consumo_auto_em: string | null;
  criado_em: string;
  atualizado_em: string;
  updated_by?: string | null;
  updated_by_name?: string | null;
  pack_label: string | null;
  pack_size: number | null;
  product_id: string | null;
  archived_at?: string | null;
}

export type StockIncidentCategory =
  | "praga"
  | "vencimento"
  | "energia"
  | "armazenamento"
  | "acidente"
  | "outro";

export type StockLossType = "perda" | "descarte";

export interface StockIncidentRecord {
  id: string;
  group_id: string;
  titulo: string;
  categoria: StockIncidentCategory;
  ocorrido_em: string;
  observacoes: string | null;
  custo_total_estimado: number;
  criado_por: string | null;
  criado_em: string;
  stock_incidents?: { titulo: string; categoria: StockIncidentCategory } | null;
  stock_items?: { nome: string } | null;
}

export interface StockMovementRecord {
  id: string;
  item_id: string;
  stock_item_id: string | null;
  lot_id: string | null;
  incident_id?: string | null;
  tipo:
    | "entrada"
    | "saida"
    | "ajuste"
    | "consumo"
    | "consumo_auto"
    | "ajuste_validade_bulk"
    | "estoque_inicial"
    | "perda"
    | "descarte"
    | "ajuste_compra_entrada"
    | "ajuste_compra_saida"
    | "ajuste_compra_preco";
  quantidade: number;
  unidade: string | null;
  custo_unitario_ref: number | null;
  observacao: string | null;
  origem: string | null;
  source_list_id: string | null;
  source_list_item_id: string | null;
  criado_por: string | null;
  criado_em: string;
  stock_incidents?: { titulo: string; categoria: StockIncidentCategory } | null;
  stock_items?: { nome: string } | null;
}

export interface StockLotRecord {
  id: string;
  stock_item_id: string;
  source_list_item_id: string | null;
  quantidade_inicial: number;
  quantidade_restante: number;
  unidade: string;
  custo_total: number | null;
  custo_unitario: number | null;
  fator_consumo: number | null;
  data_compra: string;
  data_validade: string | null;
  created_by: string | null;
  created_at: string;
  marca?: string | null;
  nome_original?: string | null;
  ean?: string | null;
  pack_size?: number | null;
  pack_unit?: string | null;
  pack_label?: string | null;
}

export interface CreateStockLotInput {
  stockItemId: string;
  sourceListItemId?: string | null;
  quantidade: number;
  unidade: string;
  custoUnitario?: number | null;
  custoTotal?: number | null;
  dataCompra: string;
  dataValidade?: string | null;
  createdBy?: string | null;
  marca?: string | null;
  nomeOriginal?: string | null;
  ean?: string | null;
  packSize?: number | null;
  packUnit?: string | null;
  packLabel?: string | null;
}

export interface UpsertStockItemInput {
  id?: string;
  groupId: string;
  nome: string;
  categoria: string;
  unidade: Unit;
  quantidade: number;
  quantidadeMinima: number;
  tamanhoPorcao: number;
  autoAdicionarLista: boolean;
  consumoFrequencia: StockFrequency;
  consumoValor: number;
  dataCompra?: string | null;
  dataValidade?: string | null;
  packLabel?: string;
  packSize?: number;
  packUnit?: string | null;
  marca?: string | null;
  ean?: string | null;
  matchByBaseProduct?: boolean;
  archivedAt?: string | null;
}

export interface RecordStockMovementInput {
  itemId: string;
  tipo:
    | "entrada"
    | "saida"
    | "ajuste"
    | "consumo_auto"
    | "ajuste_validade_bulk"
    | "perda"
    | "descarte";
  quantidade: number;
  observacao?: string;
  createdBy?: string | null;
  lotId?: string | null;
  unidade?: string | null;
  custoUnitarioRef?: number | null;
  origem?: string | null;
  sourceListId?: string | null;
  sourceListItemId?: string | null;
}

export interface StockLossItemInput {
  stockItemId: string;
  quantidade: number;
  tipo?: StockLossType;
  observacao?: string | null;
  addToShoppingList?: boolean;
}

export interface RegisterStockLossInput {
  groupId: string;
  items: StockLossItemInput[];
  incidentId?: string | null;
  createIncident?: boolean;
  titulo?: string | null;
  categoria?: StockIncidentCategory;
  ocorridoEm?: string | null;
  observacoes?: string | null;
  addToShoppingList?: boolean;
  origem?: "loss_incident" | "incident" | "loss_register";
  createdBy?: string | null;
}

export interface RegisterStockLossResult {
  incident_id: string | null;
  total_cost: number;
  processed_items: number;
  shopping_list_added: number;
}

export interface StockConsumptionSummary {
  averageDaily: number;
  averageWeekly: number;
  averageMonthly: number;
  runoutDays: number | null;
  consumedLast30Days: number;
}

const normalizeStockCategory = (categoria: string): string => {
  const trimmed = categoria.trim();
  return trimmed.length > 0 ? trimmed : "Outros";
};

const normalizeStockText = (value: string): string => {
  return value.trim().replace(/\s+/g, " ");
};

const toPositiveNumber = (value: number, fallback = 0): number => {
  if (Number.isNaN(value) || !Number.isFinite(value)) return fallback;
  return Math.max(0, value);
};

export const autoAddToShoppingList = async (
  groupId: string,
  itemName: string,
  category = "Outros",
): Promise<boolean> => {
  const list = await ensureActiveListForGroup(groupId);
  const identity = extractStockProductIdentity(itemName);
  const baseName = normalizeStockText(identity.baseProduct || itemName);

  // Escape backslashes first, then ILIKE wildcards (% and _) to prevent wildcard injection in PostgreSQL.
  const escapedName = baseName
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");

  const { data: existingListItems, error: existingError } = await supabase
    .from("items")
    .select("id, nome, produto_base")
    .eq("list_id", list.id);

  if (existingError) {
    // Fallback para ambientes de teste onde items.select retorna mock simples por ilike
    const { data: fallbackExisting, error: fallbackError } = await supabase
      .from("items")
      .select("id")
      .eq("list_id", list.id)
      .ilike("nome", escapedName)
      .limit(1);

    if (fallbackError) throw new Error(fallbackError.message);
    if (fallbackExisting && fallbackExisting.length > 0) return false;
  } else if (existingListItems && existingListItems.length > 0) {
    const alreadyInList = existingListItems.some((row) => {
      const candidateName = (row as { produto_base?: string | null; nome?: string }).produto_base || (row as { nome?: string }).nome || "";
      return isSameStockBaseProduct(candidateName, baseName);
    });
    if (alreadyInList) return false;
  }

  const baseAutoPayload = {
    list_id: list.id,
    nome: baseName,
    marca: null,
    produto_base: baseName,
    quantidade: "1 un",
    categoria: category,
    comprado: false,
  };
  let { error: insertError } = await supabase.from("items").insert({
    ...baseAutoPayload,
    destino_estoque: inferPurchaseDestination(category, null),
  });
  if (insertError && isMissingPurchaseColumnError(insertError)) {
    const retry = await supabase.from("items").insert(baseAutoPayload);
    insertError = retry.error;
  }

  if (insertError) throw new Error(insertError.message);
  return true;
};

export const getDailyConsumption = (item: StockItemRecord): number => {
  const value = toPositiveNumber(item.consumo_valor);

  if (item.consumo_frequencia === "daily") return value;
  if (item.consumo_frequencia === "weekly") return value / 7;
  return value / 30;
};

export const runAutoConsumption = async (
  groupId: string,
  createdBy?: string | null,
): Promise<void> => {
  const items = await getStockItems(groupId);
  const now = new Date();

  for (const item of items) {
    const dailyConsumption = getDailyConsumption(item);
    if (dailyConsumption <= 0) continue;

    const lastDate = item.ultimo_consumo_auto_em ? new Date(item.ultimo_consumo_auto_em) : null;
    const lastTimestamp = lastDate?.getTime() ?? 0;
    const diffMs = Math.max(0, now.getTime() - lastTimestamp);
    const diffDays = lastTimestamp === 0 ? 1 : Math.floor(diffMs / (24 * 60 * 60 * 1000));
    if (diffDays <= 0) continue;

    const amountToConsume = dailyConsumption * diffDays;
    if (amountToConsume <= 0) continue;

    await recordStockMovement({
      itemId: item.id,
      tipo: "consumo_auto",
      quantidade: amountToConsume,
      observacao: `Consumo automatico de ${diffDays} dia(s)`,
      createdBy,
    });

    const { error } = await supabase
      .from("stock_items")
      .update({ ultimo_consumo_auto_em: now.toISOString() })
      .eq("id", item.id);

    if (error) throw new Error(error.message);
  }
};

const STOCK_ITEM_SELECT_BASE =
  "id, group_id, nome, categoria, unidade, quantidade, quantidade_minima, tamanho_porcao, na_lista, auto_adicionar_lista, consumo_frequencia, consumo_valor, data_compra, data_validade, validade_nao_aplica, ultimo_consumo_auto_em, criado_em, atualizado_em, pack_label, pack_size, product_id";
const STOCK_ITEM_SELECT_WITH_ARCHIVED = `${STOCK_ITEM_SELECT_BASE}, archived_at`;
const STOCK_ITEM_SELECT_WITH_AUDIT = `${STOCK_ITEM_SELECT_BASE}, archived_at, updated_by`;

const isMissingArchivedAtColumnError = (
  error: { code?: string; message?: string } | null | undefined,
): boolean => isMissingColumnError(error, ["archived_at"]);

const isMissingRpcFunctionError = (
  error: { code?: string; message?: string } | null | undefined,
  rpcName: string,
): boolean => {
  if (!error) return false;
  const code = error.code ?? "";
  const message = (error.message ?? "").toLowerCase();
  return (
    (code === "42883" || code === "PGRST202" || message.includes("could not find the function")) &&
    message.includes(rpcName.toLowerCase())
  );
};

export interface GetStockItemsOptions {
  includeArchived?: boolean;
}

const enrichStockItemsWithProfileNames = async (
  rows: StockItemRecord[],
): Promise<StockItemRecord[]> => {
  const profileNames = await loadProfileNamesByIds(rows.map((item) => item.updated_by));
  if (profileNames.size === 0) return rows;

  return rows.map((item) =>
    item.updated_by
      ? { ...item, updated_by_name: profileNames.get(item.updated_by) ?? null }
      : item,
  );
};

/**
 * Lists stock items for a group.
 * By default (`includeArchived: false`), archived items (`archived_at IS NOT NULL`) are excluded.
 *
 * @param groupId - The group UUID
 * @param options - Optional query flags
 */
export const getStockItems = async (
  groupId: string,
  options?: GetStockItemsOptions,
): Promise<StockItemRecord[]> => {
  const includeArchived = Boolean(options?.includeArchived);
  let query = supabase
    .from("stock_items")
    .select(STOCK_ITEM_SELECT_WITH_AUDIT)
    .eq("group_id", groupId);

  if (!includeArchived) {
    query = query.is("archived_at", null);
  }

  const { data, error } = await query.order("nome", { ascending: true });

  let rows: StockItemRecord[];
  if (!error) {
    rows = ((data ?? []) as StockItemRecord[]).map((item) => ({
      ...item,
      archived_at: item.archived_at ?? null,
    }));
  } else if (isMissingAuditColumnError(error)) {
    let noAuditQuery = supabase
      .from("stock_items")
      .select(STOCK_ITEM_SELECT_WITH_ARCHIVED)
      .eq("group_id", groupId);

    if (!includeArchived) {
      noAuditQuery = noAuditQuery.is("archived_at", null);
    }

    const { data: noAuditData, error: noAuditError } = await noAuditQuery.order("nome", {
      ascending: true,
    });

    if (!noAuditError) {
      rows = ((noAuditData ?? []) as StockItemRecord[]).map((item) => ({
        ...item,
        archived_at: item.archived_at ?? null,
      }));
    } else if (isMissingArchivedAtColumnError(noAuditError)) {
      const { data: fallbackData, error: fallbackError } = await supabase
        .from("stock_items")
        .select(STOCK_ITEM_SELECT_BASE)
        .eq("group_id", groupId)
        .order("nome", { ascending: true });

      if (fallbackError) throw new Error(fallbackError.message);
      rows = ((fallbackData ?? []) as StockItemRecord[]).map((item) => ({
        ...item,
        archived_at: null,
      }));
    } else {
      throw new Error(noAuditError.message);
    }
  } else if (isMissingArchivedAtColumnError(error)) {
    const { data: fallbackData, error: fallbackError } = await supabase
      .from("stock_items")
      .select(STOCK_ITEM_SELECT_BASE)
      .eq("group_id", groupId)
      .order("nome", { ascending: true });

    if (fallbackError) throw new Error(fallbackError.message);
    rows = ((fallbackData ?? []) as StockItemRecord[]).map((item) => ({
      ...item,
      archived_at: null,
    }));
  } else {
    throw new Error(error.message);
  }

  return enrichStockItemsWithProfileNames(rows);
};

/**
 * Lists only archived stock items (`archived_at IS NOT NULL`) for a group.
 *
 * @param groupId - The group UUID
 */
export const getArchivedStockItems = async (groupId: string): Promise<StockItemRecord[]> => {
  const { data, error } = await supabase
    .from("stock_items")
    .select(STOCK_ITEM_SELECT_WITH_AUDIT)
    .eq("group_id", groupId)
    .not("archived_at", "is", null)
    .order("archived_at", { ascending: false });

  if (!error) {
    return enrichStockItemsWithProfileNames((data ?? []) as StockItemRecord[]);
  }

  if (isMissingAuditColumnError(error)) {
    const { data: noAuditData, error: noAuditError } = await supabase
      .from("stock_items")
      .select(STOCK_ITEM_SELECT_WITH_ARCHIVED)
      .eq("group_id", groupId)
      .not("archived_at", "is", null)
      .order("archived_at", { ascending: false });

    if (!noAuditError) {
      return (noAuditData ?? []) as StockItemRecord[];
    }
    if (isMissingArchivedAtColumnError(noAuditError)) {
      return [];
    }
    throw new Error(noAuditError.message);
  }

  if (isMissingArchivedAtColumnError(error)) {
    return [];
  }

  throw new Error(error.message);
};

export const getStockItemById = async (itemId: string): Promise<StockItemRecord | null> => {
  const { data, error } = await supabase
    .from("stock_items")
    .select(STOCK_ITEM_SELECT_WITH_AUDIT)
    .eq("id", itemId)
    .maybeSingle();

  let row: StockItemRecord | null = null;
  if (!error) {
    row = data
      ? { ...(data as StockItemRecord), archived_at: (data as StockItemRecord).archived_at ?? null }
      : null;
  } else if (isMissingAuditColumnError(error)) {
    const { data: noAuditData, error: noAuditError } = await supabase
      .from("stock_items")
      .select(STOCK_ITEM_SELECT_WITH_ARCHIVED)
      .eq("id", itemId)
      .maybeSingle();

    if (!noAuditError) {
      row = noAuditData
        ? {
            ...(noAuditData as StockItemRecord),
            archived_at: (noAuditData as StockItemRecord).archived_at ?? null,
          }
        : null;
    } else if (isMissingArchivedAtColumnError(noAuditError)) {
      const { data: fallbackData, error: fallbackError } = await supabase
        .from("stock_items")
        .select(STOCK_ITEM_SELECT_BASE)
        .eq("id", itemId)
        .maybeSingle();

      if (fallbackError) throw new Error(fallbackError.message);
      row = fallbackData ? { ...(fallbackData as StockItemRecord), archived_at: null } : null;
    } else {
      throw new Error(noAuditError.message);
    }
  } else if (isMissingArchivedAtColumnError(error)) {
    const { data: fallbackData, error: fallbackError } = await supabase
      .from("stock_items")
      .select(STOCK_ITEM_SELECT_BASE)
      .eq("id", itemId)
      .maybeSingle();

    if (fallbackError) throw new Error(fallbackError.message);
    row = fallbackData ? { ...(fallbackData as StockItemRecord), archived_at: null } : null;
  } else {
    throw new Error(error.message);
  }

  if (!row || !row.updated_by) return row;

  const profileNames = await loadProfileNamesByIds([row.updated_by]);
  return {
    ...row,
    updated_by_name: profileNames.get(row.updated_by) ?? null,
  };
};

export const upsertStockItem = async (input: UpsertStockItemInput): Promise<StockItemRecord> => {
  const identity = extractStockProductIdentity(input.nome, input.marca);
  const shouldMatchByBase = input.matchByBaseProduct === true || !input.id;
  const resolvedName = shouldMatchByBase
    ? normalizeStockText(identity.baseProduct || input.nome)
    : normalizeStockText(input.nome);
  const resolvedBrand = input.marca?.trim() || identity.brand || null;
  const resolvedPackSize =
    input.packSize ??
    (identity.size && toUnit(identity.size.unit) === input.unidade ? identity.size.value : null);
  const resolvedPackUnit = input.packUnit ?? (resolvedPackSize ? input.unidade : null);
  const resolvedPackLabel = input.packLabel ?? (resolvedPackSize ? "pct" : null);
  const normalizedQty = toPositiveNumber(input.quantidade);

  if (shouldMatchByBase) {
    try {
      const existingItems = await getStockItems(input.groupId, { includeArchived: true });
      const matched = existingItems.find(
        (existing) =>
          existing.unidade.toLowerCase() === normalizeStockText(input.unidade).toLowerCase() &&
          isSameStockBaseProduct(existing.nome, resolvedName),
      );

      if (matched) {
        const nextQty = toPositiveNumber(matched.quantidade + normalizedQty);
        const { data: updatedData, error: updateErr } = await supabase
          .from("stock_items")
          .update({
            quantidade: nextQty,
            quantidade_atual: nextQty,
            data_compra: normalizedQty > 0 ? (input.dataCompra ?? new Date().toISOString().slice(0, 10)) : matched.data_compra,
            archived_at: null,
          })
          .eq("id", matched.id)
          .select(STOCK_ITEM_SELECT_WITH_AUDIT)
          .maybeSingle();

        if (updateErr) throw new Error(updateErr.message);

        if (normalizedQty > 0) {
          try {
            await createStockLot({
              stockItemId: matched.id,
              quantidade: normalizedQty,
              unidade: matched.unidade,
              dataCompra: input.dataCompra ?? new Date().toISOString().slice(0, 10),
              dataValidade: input.dataValidade ?? null,
              marca: resolvedBrand,
              nomeOriginal: normalizeStockText(input.nome),
              ean: input.ean ?? null,
              packSize: resolvedPackSize,
              packUnit: resolvedPackUnit,
              packLabel: resolvedPackLabel,
            });
          } catch {
            // Compatibilidade com ambientes onde stock_lots ainda não tem novas colunas
          }
        }

        const mergedRow = (updatedData as StockItemRecord | null) ?? {
          ...matched,
          quantidade: nextQty,
          archived_at: null,
        };
        return { ...mergedRow, archived_at: mergedRow.archived_at ?? null };
      }
    } catch {
      // Prossegue para upsert padrão se a leitura prévia não estiver disponível
    }
  }

  const basePayload = {
    id: input.id,
    group_id: input.groupId,
    nome: resolvedName,
    categoria: normalizeStockCategory(input.categoria),
    unidade: normalizeStockText(input.unidade),
    quantidade: normalizedQty,
    quantidade_atual: normalizedQty,
    quantidade_minima: toPositiveNumber(input.quantidadeMinima),
    tamanho_porcao: Math.max(1, toPositiveNumber(input.tamanhoPorcao, 1)),
    auto_adicionar_lista: input.autoAdicionarLista,
    consumo_frequencia: input.consumoFrequencia,
    consumo_valor: toPositiveNumber(input.consumoValor),
    data_compra: input.dataCompra ?? null,
    data_validade: input.dataValidade ?? null,
    pack_label: input.packLabel ?? null,
    pack_size: input.packSize ?? null,
  };

  const payload =
    input.archivedAt !== undefined
      ? { ...basePayload, archived_at: input.archivedAt }
      : basePayload;

  const { data, error } = await supabase
    .from("stock_items")
    .upsert(payload)
    .select(STOCK_ITEM_SELECT_WITH_AUDIT)
    .maybeSingle();

  let savedRecord: StockItemRecord | null = null;
  if (!error) {
    if (!data) throw new Error("Nao foi possivel salvar item de estoque");
    savedRecord = {
      ...(data as StockItemRecord),
      archived_at: (data as StockItemRecord).archived_at ?? null,
    };
  } else if (isMissingAuditColumnError(error)) {
    const { data: noAuditData, error: noAuditError } = await supabase
      .from("stock_items")
      .upsert(payload)
      .select(STOCK_ITEM_SELECT_WITH_ARCHIVED)
      .maybeSingle();

    if (!noAuditError) {
      if (!noAuditData) throw new Error("Nao foi possivel salvar item de estoque");
      savedRecord = {
        ...(noAuditData as StockItemRecord),
        archived_at: (noAuditData as StockItemRecord).archived_at ?? null,
      };
    } else if (!isMissingArchivedAtColumnError(noAuditError)) {
      throw new Error(noAuditError.message);
    }
  } else if (!isMissingArchivedAtColumnError(error)) {
    throw new Error(error.message);
  }

  if (!savedRecord) {
    const { data: fallbackData, error: fallbackError } = await supabase
      .from("stock_items")
      .upsert(basePayload)
      .select(STOCK_ITEM_SELECT_BASE)
      .maybeSingle();

    if (fallbackError) throw new Error(fallbackError.message);
    if (!fallbackData) throw new Error("Nao foi possivel salvar item de estoque");
    savedRecord = { ...(fallbackData as StockItemRecord), archived_at: null };
  }

  if (shouldMatchByBase && normalizedQty > 0 && (resolvedBrand || resolvedPackSize || input.ean)) {
    try {
      await createStockLot({
        stockItemId: savedRecord.id,
        quantidade: normalizedQty,
        unidade: savedRecord.unidade,
        dataCompra: input.dataCompra ?? new Date().toISOString().slice(0, 10),
        dataValidade: input.dataValidade ?? null,
        marca: resolvedBrand,
        nomeOriginal: normalizeStockText(input.nome),
        ean: input.ean ?? null,
        packSize: resolvedPackSize,
        packUnit: resolvedPackUnit,
        packLabel: resolvedPackLabel,
      });
    } catch {
      // Compatibilidade caso o ambiente não suporte criação de lote no cadastro manual
    }
  }

  return savedRecord;
};

/**
 * Archives a single stock item without deleting stock lots or movement history.
 *
 * @param itemId - The stock item UUID
 */
export const archiveStockItem = async (itemId: string): Promise<StockItemRecord> => {
  const existing = await getStockItemById(itemId);
  if (!existing) throw new Error("Item de estoque não encontrado");

  const nextArchivedAt = existing.archived_at ?? new Date().toISOString();
  const { data, error } = await supabase
    .from("stock_items")
    .update({ archived_at: nextArchivedAt })
    .eq("id", itemId)
    .select(STOCK_ITEM_SELECT_WITH_ARCHIVED)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) throw new Error("Não foi possível arquivar item de estoque");
  return {
    ...(data as StockItemRecord),
    archived_at: (data as StockItemRecord).archived_at ?? nextArchivedAt,
  };
};

/**
 * Restores (unarchives) a single stock item back to active inventory.
 *
 * @param itemId - The stock item UUID
 */
export const unarchiveStockItem = async (itemId: string): Promise<StockItemRecord> => {
  const { data, error } = await supabase
    .from("stock_items")
    .update({ archived_at: null })
    .eq("id", itemId)
    .select(STOCK_ITEM_SELECT_WITH_ARCHIVED)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) throw new Error("Item de estoque não encontrado");
  return { ...(data as StockItemRecord), archived_at: null };
};

/**
 * Archives multiple stock items atomically via `rpc_archive_stock_items`,
 * falling back to direct update if the RPC is not yet deployed.
 *
 * @param itemIds - List of stock item UUIDs
 */
export const archiveStockItemsBulk = async (itemIds: string[]): Promise<void> => {
  if (itemIds.length === 0) return;

  const { error: rpcError } = await supabase.rpc("rpc_archive_stock_items", {
    p_item_ids: itemIds,
    p_archived: true,
  });

  if (!rpcError) return;
  if (!isMissingRpcFunctionError(rpcError, "rpc_archive_stock_items")) {
    throw new Error(rpcError.message);
  }

  const { error } = await supabase
    .from("stock_items")
    .update({ archived_at: new Date().toISOString() })
    .in("id", itemIds)
    .is("archived_at", null);

  if (error) throw new Error(error.message);
};

/**
 * Restores (unarchives) multiple stock items atomically via `rpc_archive_stock_items`,
 * falling back to direct update if the RPC is not yet deployed.
 *
 * @param itemIds - List of stock item UUIDs
 */
export const unarchiveStockItemsBulk = async (itemIds: string[]): Promise<void> => {
  if (itemIds.length === 0) return;

  const { error: rpcError } = await supabase.rpc("rpc_archive_stock_items", {
    p_item_ids: itemIds,
    p_archived: false,
  });

  if (!rpcError) return;
  if (!isMissingRpcFunctionError(rpcError, "rpc_archive_stock_items")) {
    throw new Error(rpcError.message);
  }

  const { error } = await supabase
    .from("stock_items")
    .update({ archived_at: null })
    .in("id", itemIds);

  if (error) throw new Error(error.message);
};

export const deleteStockItemById = async (itemId: string): Promise<void> => {
  const { error } = await supabase.from("stock_items").delete().eq("id", itemId);
  if (error) throw new Error(error.message);
};

export const deleteStockItemsBulk = async (itemIds: string[]): Promise<void> => {
  if (itemIds.length === 0) return;
  const { error } = await supabase.from("stock_items").delete().in("id", itemIds);
  if (error) throw new Error(error.message);
};

export const getStockMovements = async (
  itemId: string,
  limit = 30,
): Promise<StockMovementRecord[]> => {
  const { data, error } = await supabase
    .from("stock_movements")
    .select(
      "id, item_id, stock_item_id, lot_id, incident_id, tipo, quantidade, unidade, custo_unitario_ref, observacao, origem, source_list_id, source_list_item_id, criado_por, criado_em, stock_incidents(titulo, categoria)",
    )
    .or(`item_id.eq.${itemId},stock_item_id.eq.${itemId}`)
    .order("criado_em", { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as StockMovementRecord[];
};

const STOCK_LOT_SELECT_FULL =
  "id, stock_item_id, source_list_item_id, quantidade_inicial, quantidade_restante, unidade, custo_total, custo_unitario, fator_consumo, data_compra, data_validade, created_by, created_at, marca, nome_original, ean, pack_size, pack_unit, pack_label";
const STOCK_LOT_SELECT_BASE =
  "id, stock_item_id, source_list_item_id, quantidade_inicial, quantidade_restante, unidade, custo_total, custo_unitario, fator_consumo, data_compra, data_validade, created_by, created_at";

const isMissingLotMetaColumnError = (
  error: { code?: string; message?: string } | null | undefined,
): boolean =>
  isMissingColumnError(error, ["marca", "nome_original", "ean", "pack_size", "pack_unit", "pack_label"]);

export const getStockLotsByStockItem = async (stockItemId: string): Promise<StockLotRecord[]> => {
  try {
    let { data, error } = await supabase
      .from("stock_lots")
      .select(STOCK_LOT_SELECT_FULL)
      .eq("stock_item_id", stockItemId)
      .order("data_compra", { ascending: false });

    if (error && isMissingLotMetaColumnError(error)) {
      const retry = await supabase
        .from("stock_lots")
        .select(STOCK_LOT_SELECT_BASE)
        .eq("stock_item_id", stockItemId)
        .order("data_compra", { ascending: false });
      data = retry.data as typeof data;
      error = retry.error;
    }

    if (error) throw new Error(error.message);
    return (data ?? []) as StockLotRecord[];
  } catch {
    // Compatibilidade com ambientes onde a migration V2 ainda não foi aplicada.
    return [];
  }
};

/**
 * Fetches active stock lots (`quantidade_restante > 0`) for multiple items in FIFO order.
 */
export const getActiveStockLotsByStockItems = async (
  stockItemIds: string[],
): Promise<StockLotRecord[]> => {
  if (stockItemIds.length === 0) return [];
  try {
    let { data, error } = await supabase
      .from("stock_lots")
      .select(STOCK_LOT_SELECT_FULL)
      .in("stock_item_id", stockItemIds)
      .gt("quantidade_restante", 0)
      .order("data_validade", { ascending: true, nullsFirst: false })
      .order("data_compra", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: true });

    if (error && isMissingLotMetaColumnError(error)) {
      const retry = await supabase
        .from("stock_lots")
        .select(STOCK_LOT_SELECT_BASE)
        .in("stock_item_id", stockItemIds)
        .gt("quantidade_restante", 0)
        .order("data_validade", { ascending: true, nullsFirst: false })
        .order("data_compra", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: true });
      data = retry.data as typeof data;
      error = retry.error;
    }

    if (error) throw new Error(error.message);
    return (data ?? []) as StockLotRecord[];
  } catch {
    return [];
  }
};
/**
 * Fetches all available stock lots for a specific item, sorted by purchase date.
 *
 * @param stockItemId - The item UUID
 */
/**
 * Creates a stock lot for a given stock item.
 * The trigger `trg_sync_stock_item_quantity` will automatically
 * recalculate `stock_items.quantidade` after insert.
 */
export const createStockLot = async (input: CreateStockLotInput): Promise<StockLotRecord> => {
  const baseInsert = {
    stock_item_id: input.stockItemId,
    source_list_item_id: input.sourceListItemId ?? null,
    quantidade_inicial: input.quantidade,
    quantidade_restante: input.quantidade,
    unidade: input.unidade,
    custo_unitario: input.custoUnitario ?? null,
    custo_total: input.custoTotal ?? null,
    data_compra: input.dataCompra,
    data_validade: input.dataValidade ?? null,
    created_by: input.createdBy ?? null,
  };

  let { data, error } = await supabase
    .from("stock_lots")
    .insert({
      ...baseInsert,
      marca: input.marca ?? null,
      nome_original: input.nomeOriginal ?? null,
      ean: input.ean ?? null,
      pack_size: input.packSize ?? null,
      pack_unit: input.packUnit ?? null,
      pack_label: input.packLabel ?? null,
    })
    .select(STOCK_LOT_SELECT_FULL)
    .maybeSingle();

  if (error && isMissingLotMetaColumnError(error)) {
    const retry = await supabase
      .from("stock_lots")
      .insert(baseInsert)
      .select(STOCK_LOT_SELECT_BASE)
      .maybeSingle();
    data = retry.data as typeof data;
    error = retry.error;
  }

  if (error) throw new Error(error.message);
  if (!data) throw new Error("Não foi possível criar o lote de estoque");
  return data as StockLotRecord;
};

/**
 * Toggles whether a stock item should be added to the shopping list.
 *
 * @param itemId - The stock item UUID
 * @param include - Whether it should be on the list
 */
export const setStockItemInShoppingList = async (
  itemId: string,
  include: boolean,
): Promise<StockItemRecord> => {
  const item = await getStockItemById(itemId);
  if (!item) throw new Error("Item de estoque nao encontrado");

  if (include) {
    await autoAddToShoppingList(item.group_id, item.nome);
  }

  const { data, error } = await supabase
    .from("stock_items")
    .update({ na_lista: include })
    .eq("id", itemId)
    .select(STOCK_ITEM_SELECT_WITH_AUDIT)
    .maybeSingle();

  if (!error) {
    if (!data) throw new Error("Nao foi possivel atualizar status do item na lista");
    return {
      ...(data as StockItemRecord),
      archived_at: (data as StockItemRecord).archived_at ?? null,
    };
  }

  if (isMissingAuditColumnError(error)) {
    const { data: noAuditData, error: noAuditError } = await supabase
      .from("stock_items")
      .update({ na_lista: include })
      .eq("id", itemId)
      .select(STOCK_ITEM_SELECT_WITH_ARCHIVED)
      .maybeSingle();

    if (!noAuditError) {
      if (!noAuditData) throw new Error("Nao foi possivel atualizar status do item na lista");
      return {
        ...(noAuditData as StockItemRecord),
        archived_at: (noAuditData as StockItemRecord).archived_at ?? null,
      };
    }

    if (!isMissingArchivedAtColumnError(noAuditError)) {
      throw new Error(noAuditError.message);
    }
  } else if (!isMissingArchivedAtColumnError(error)) {
    throw new Error(error.message);
  }

  const { data: fallbackData, error: fallbackError } = await supabase
    .from("stock_items")
    .update({ na_lista: include })
    .eq("id", itemId)
    .select(STOCK_ITEM_SELECT_BASE)
    .maybeSingle();

  if (fallbackError) throw new Error(fallbackError.message);
  if (!fallbackData) throw new Error("Nao foi possivel atualizar status do item na lista");
  return { ...(fallbackData as StockItemRecord), archived_at: null };
};

export interface RecordStockMovementResult {
  autoAddedToList: boolean;
}

/**
 * Records a stock movement (in/out/adjustment) and updates item quantity.
 *
 * If it's a "saida" (exit) or "consumo_auto" (auto-consume), it uses FIFO logic
 * to consume from existing lots via RPC.
 *
 * @param input - The movement details
 */
export const recordStockMovement = async (
  input: RecordStockMovementInput,
): Promise<RecordStockMovementResult> => {
  const quantity = toPositiveNumber(input.quantidade);
  if (quantity <= 0) throw new Error("Quantidade deve ser maior que zero");

  const item = await getStockItemById(input.itemId);
  if (!item) throw new Error("Item de estoque nao encontrado");

  let nextQuantity: number;

  if (input.tipo === "saida" || input.tipo === "consumo_auto") {
    // Phase 3.4: Consumo FIFO (com suporte opcional a lote específico p_lot_id)
    const rpcArgs: Record<string, unknown> = {
      p_stock_item_id: input.itemId,
      p_quantidade: quantity,
      p_tipo: input.tipo,
      p_observacao: input.observacao ?? null,
      p_origem: input.origem ?? null,
      p_criado_por: input.createdBy ?? null,
    };
    if (input.lotId) {
      rpcArgs.p_lot_id = input.lotId;
    }

    const { error: rpcError } = await supabase.rpc("consume_stock_fifo", rpcArgs);

    if (rpcError) {
      console.error("Falha ao consumir FIFO, fallback para logica padrao:", rpcError);
      throw new Error(rpcError.message);
    }

    // Recarrega saldo consolidado após baixa nos lotes para avaliar mínimo global
    const refreshed = await getStockItemById(input.itemId).catch(() => null);
    nextQuantity = refreshed ? toPositiveNumber(refreshed.quantidade) : Math.max(0, item.quantidade - quantity);
  } else {
    // Entrada ou ajuste
    nextQuantity = input.tipo === "entrada" ? item.quantidade + quantity : Math.max(0, quantity);

    const { error: updateError } = await supabase
      .from("stock_items")
      .update({ quantidade: nextQuantity })
      .eq("id", input.itemId);

    if (updateError) throw new Error(updateError.message);

    const { error: movementError } = await supabase.from("stock_movements").insert({
      item_id: input.itemId,
      stock_item_id: input.itemId,
      lot_id: input.lotId ?? null,
      tipo: input.tipo,
      quantidade: quantity,
      unidade: input.unidade ?? null,
      custo_unitario_ref: input.custoUnitarioRef ?? null,
      observacao: input.observacao ?? null,
      origem: input.origem ?? null,
      source_list_id: input.sourceListId ?? null,
      source_list_item_id: input.sourceListItemId ?? null,
      criado_por: input.createdBy ?? null,
    });

    if (movementError) throw new Error(movementError.message);
  }

  let autoAddedToList = false;

  const reachedMinimum = nextQuantity <= item.quantidade_minima;
  if (input.tipo !== "entrada" && item.auto_adicionar_lista && reachedMinimum) {
    autoAddedToList = await autoAddToShoppingList(item.group_id, item.nome);

    const { error: updateListFlagError } = await supabase
      .from("stock_items")
      .update({ na_lista: true })
      .eq("id", input.itemId);

    if (updateListFlagError) throw new Error(updateListFlagError.message);
  }

  return { autoAddedToList };
};

export const getStockConsumptionSummary = async (
  itemId: string,
): Promise<StockConsumptionSummary> => {
  const item = await getStockItemById(itemId);
  if (!item) {
    return {
      averageDaily: 0,
      averageWeekly: 0,
      averageMonthly: 0,
      runoutDays: null,
      consumedLast30Days: 0,
    };
  }

  const date30DaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from("stock_movements")
    .select("quantidade, tipo, criado_em")
    .eq("item_id", itemId)
    .in("tipo", ["saida", "consumo_auto"])
    .gte("criado_em", date30DaysAgo);

  if (error) throw new Error(error.message);

  const consumedLast30Days = (data ?? []).reduce((sum, movement) => sum + movement.quantidade, 0);
  const averageDaily = consumedLast30Days / 30;
  const averageWeekly = averageDaily * 7;
  const averageMonthly = averageDaily * 30;
  const runoutDays = averageDaily > 0 ? item.quantidade / averageDaily : null;

  return {
    averageDaily,
    averageWeekly,
    averageMonthly,
    runoutDays,
    consumedLast30Days,
  };
};
/**
 * Performs a bulk update of the expiration date or non-perishable flag across multiple stock items.
 * Uses a backend RPC to ensure all updates happen within a single transaction,
 * preventing race conditions and generating the appropriate 'ajuste_validade_bulk' stock movements.
 *
 * @param itemIds - An array of stock item UUIDs to update.
 * @param validityDate - The new expiration date (YYYY-MM-DD), or null if clearing/not applicable.
 * @param naoAplica - If true, marks the items as non-perishable (validade_nao_aplica = true) and updates the global product catalog. Defaults to false.
 */
export async function bulkUpdateStockValidity(
  itemIds: string[],
  validityDate: string | null,
  naoAplica: boolean = false,
): Promise<void> {
  const { error } = await supabase.rpc("rpc_bulk_update_stock_validity", {
    p_item_ids: itemIds,
    p_data_validade: validityDate,
    p_nao_aplica: naoAplica,
  });

  if (error) throw new Error(error.message);
}

/**
 * Re-enables expiration tracking for a single stock item that was previously marked as
 * "Não se aplica" (non-perishable). Also flips the catalog learning flag back to perishable
 * so future purchases of this product require a validity date again.
 *
 * This is the single-item "undo" complement to the bulk "Não se aplica" action.
 *
 * @param stockItemId - The UUID of the stock item to revert.
 */
export async function setStockItemPerishable(stockItemId: string): Promise<void> {
  const { data: stockItem, error: fetchError } = await supabase
    .from("stock_items")
    .select("product_id")
    .eq("id", stockItemId)
    .maybeSingle();

  if (fetchError) throw new Error(fetchError.message);

  const { error: updateError } = await supabase
    .from("stock_items")
    .update({ validade_nao_aplica: false })
    .eq("id", stockItemId);

  if (updateError) throw new Error(updateError.message);

  if (stockItem?.product_id) {
    const { error: catalogError } = await supabase
      .from("product_catalog")
      .update({ perecivel: true })
      .eq("id", stockItem.product_id);

    if (catalogError) throw new Error(catalogError.message);
  }
}

/**
 * Registers stock losses or discards atomically via `rpc_register_stock_loss`.
 * Deducts FIFO lots, computes estimated loss cost, records `stock_movements`
 * with `tipo` in ('perda', 'descarte'), clears expiration dates when quantity reaches 0,
 * and optionally adds items to the active shopping list without duplicates.
 */
export async function registerStockLoss(
  input: RegisterStockLossInput,
): Promise<RegisterStockLossResult> {
  if (!input.groupId) {
    throw new Error("groupId é obrigatório");
  }
  if (!input.items || input.items.length === 0) {
    throw new Error("Informe ao menos um item para registrar perda");
  }

  const serializedItems = input.items.map((item) => {
    const qty = toPositiveNumber(item.quantidade);
    if (qty <= 0) {
      throw new Error("Quantidade deve ser maior que zero");
    }
    return {
      stock_item_id: item.stockItemId,
      quantidade: qty,
      tipo: item.tipo ?? "perda",
      observacao: item.observacao ?? null,
      add_to_shopping_list: item.addToShoppingList ?? null,
    };
  });

  const { data, error } = await supabase.rpc("rpc_register_stock_loss", {
    p_group_id: input.groupId,
    p_items: serializedItems,
    p_incident_id: input.incidentId ?? null,
    p_create_incident: input.createIncident ?? true,
    p_titulo: input.titulo ?? null,
    p_categoria: input.categoria ?? "outro",
    p_ocorrido_em: input.ocorridoEm ?? null,
    p_observacoes: input.observacoes ?? null,
    p_add_to_shopping_list: input.addToShoppingList ?? false,
    p_origem: input.origem ?? "loss_incident",
    p_criado_por: input.createdBy ?? null,
  });

  if (error) throw new Error(error.message);

  const result = (data ?? {}) as Partial<RegisterStockLossResult>;
  return {
    incident_id: result.incident_id ?? null,
    total_cost: Number(result.total_cost ?? 0),
    processed_items: Number(result.processed_items ?? 0),
    shopping_list_added: Number(result.shopping_list_added ?? 0),
  };
}

/**
 * Lists stock incidents for a group ordered by occurrence date descending.
 */
export async function getStockIncidents(
  groupId: string,
  options?: { limit?: number; fromDate?: string; toDate?: string },
): Promise<StockIncidentRecord[]> {
  let query = supabase
    .from("stock_incidents")
    .select(
      "id, group_id, titulo, categoria, ocorrido_em, observacoes, custo_total_estimado, criado_por, criado_em",
    )
    .eq("group_id", groupId)
    .order("ocorrido_em", { ascending: false })
    .limit(options?.limit ?? 50);

  if (options?.fromDate) {
    query = query.gte("ocorrido_em", options.fromDate);
  }
  if (options?.toDate) {
    query = query.lte("ocorrido_em", options.toDate);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as StockIncidentRecord[];
}

/**
 * Creates a standalone incident header (e.g. for freezer-only discards).
 */
export async function createStockIncident(input: {
  groupId: string;
  titulo: string;
  categoria?: StockIncidentCategory;
  ocorridoEm?: string;
  observacoes?: string | null;
  createdBy?: string | null;
}): Promise<StockIncidentRecord> {
  const titulo = input.titulo.trim();
  if (!titulo) {
    throw new Error("Título do incidente é obrigatório");
  }

  const { data, error } = await supabase
    .from("stock_incidents")
    .insert({
      group_id: input.groupId,
      titulo,
      categoria: input.categoria ?? "outro",
      ocorrido_em: input.ocorridoEm ?? new Date().toISOString(),
      observacoes: input.observacoes ?? null,
      criado_por: input.createdBy ?? null,
    })
    .select(
      "id, group_id, titulo, categoria, ocorrido_em, observacoes, custo_total_estimado, criado_por, criado_em",
    )
    .single();

  if (error) throw new Error(error.message);
  return data as StockIncidentRecord;
}

/**
 * Fetches an incident with its linked stock movements and freezer items.
 */
export async function getStockIncidentDetails(incidentId: string): Promise<{
  incident: StockIncidentRecord | null;
  movements: StockMovementRecord[];
  freezerItems: Array<{
    id: string;
    nome: string;
    quantidade: number;
    unidade: string;
    status: string;
    observacoes: string | null;
    updated_at: string;
  }>;
}> {
  const [incidentRes, movementsRes, freezerRes] = await Promise.all([
    supabase
      .from("stock_incidents")
      .select(
        "id, group_id, titulo, categoria, ocorrido_em, observacoes, custo_total_estimado, criado_por, criado_em",
      )
      .eq("id", incidentId)
      .maybeSingle(),
    supabase
      .from("stock_movements")
      .select(
        "id, item_id, stock_item_id, lot_id, incident_id, tipo, quantidade, unidade, custo_unitario_ref, observacao, origem, source_list_id, source_list_item_id, criado_por, criado_em, stock_items(nome)",
      )
      .eq("incident_id", incidentId)
      .order("criado_em", { ascending: false }),
    supabase
      .from("freezer_items")
      .select("id, nome, quantidade, unidade, status, observacoes, updated_at")
      .eq("incident_id", incidentId)
      .order("updated_at", { ascending: false }),
  ]);

  if (incidentRes.error) throw new Error(incidentRes.error.message);
  if (movementsRes.error) throw new Error(movementsRes.error.message);
  if (freezerRes.error) throw new Error(freezerRes.error.message);

  return {
    incident: (incidentRes.data as StockIncidentRecord | null) ?? null,
    movements: (movementsRes.data ?? []) as unknown as StockMovementRecord[],
    freezerItems: (freezerRes.data ?? []) as Array<{
      id: string;
      nome: string;
      quantidade: number;
      unidade: string;
      status: string;
      observacoes: string | null;
      updated_at: string;
    }>,
  };
}

export interface AdjustClosedListItemInput {
  itemId: string;
  quantidadeNum?: number | null;
  precoUnitario?: number | null;
  precoTotal?: number | null;
  precoBruto?: number | null;
  desconto?: number | null;
  clearPrice?: boolean;
  observacao?: string | null;
}

export interface AdjustClosedListItemResult {
  item_id: string;
  list_id: string;
  stock_item_id: string | null;
  freezer_item_id?: string | null;
  beverage_item_id?: string | null;
  destino_estoque?: PurchaseDestination;
  lot_id: string | null;
  movement_id: string | null;
  previous_quantidade_num: number;
  new_quantidade_num: number;
  unidade: string;
  previous_preco_total: number | null;
  new_preco_total: number | null;
  new_preco_unitario: number | null;
  previous_desconto?: number;
  new_desconto?: number;
  stock_quantity_delta: number;
  new_stock_quantity: number | null;
  list_total: number | null;
  updated_by: string | null;
}

export interface AddItemToClosedListInput {
  listId: string;
  nome: string;
  quantidadeNum: number;
  unidade: string;
  categoria: string;
  precoTotal?: number | null;
  precoUnitario?: number | null;
  desconto?: number;
  destinoEstoque?: PurchaseDestination;
  destinationMetadata?: PurchaseDestinationMetadata;
  dataValidade?: string | null;
  naoAplicaValidade?: boolean;
  observacao?: string | null;
}

export interface AddItemToClosedListResult {
  item_id: string;
  list_id: string;
  destino_estoque: PurchaseDestination;
  stock_item_id: string | null;
  freezer_item_id: string | null;
  beverage_item_id: string | null;
  lot_id: string | null;
  movement_id: string | null;
  nome: string;
  quantidade_num: number;
  unidade: string;
  categoria: string;
  preco_total: number | null;
  preco_unitario: number | null;
  desconto: number;
  list_total: number | null;
  purchase_date: string | null;
  updated_by: string | null;
}

/**
 * Edita retroativamente quantidade, preco e/ou desconto de um item comprado em uma lista ja fechada
 * via RPC transacional `rpc_adjust_closed_list_item`, recalculando lotes/freezer/adega, saldo,
 * total da lista e registrando movimento de ajuste auditavel.
 *
 * @param input - Parametros de ajuste retroativo do item
 * @returns Resumo do ajuste persistido no banco
 * @throws {Error} Quando os parametros sao invalidos ou a RPC retorna erro
 */
export const adjustClosedListItem = async (
  input: AdjustClosedListItemInput,
): Promise<AdjustClosedListItemResult> => {
  if (!input.itemId || input.itemId.trim().length === 0) {
    throw new Error("itemId é obrigatório");
  }

  const hasQty = input.quantidadeNum !== undefined && input.quantidadeNum !== null;
  const hasUnitPrice = input.precoUnitario !== undefined && input.precoUnitario !== null;
  const hasTotalPrice = input.precoTotal !== undefined && input.precoTotal !== null;
  const hasGrossPrice = input.precoBruto !== undefined && input.precoBruto !== null;
  const hasDiscount = input.desconto !== undefined && input.desconto !== null;
  const clearPrice = Boolean(input.clearPrice);

  if (hasQty && (!Number.isFinite(input.quantidadeNum) || (input.quantidadeNum as number) <= 0)) {
    throw new Error("Quantidade deve ser maior que zero");
  }

  if (
    hasUnitPrice &&
    (!Number.isFinite(input.precoUnitario) || (input.precoUnitario as number) < 0)
  ) {
    throw new Error("Preço unitário não pode ser negativo");
  }

  if (hasTotalPrice && (!Number.isFinite(input.precoTotal) || (input.precoTotal as number) < 0)) {
    throw new Error("Preço total não pode ser negativo");
  }

  if (hasGrossPrice && (!Number.isFinite(input.precoBruto) || (input.precoBruto as number) < 0)) {
    throw new Error("Preço bruto não pode ser negativo");
  }

  if (hasDiscount && (!Number.isFinite(input.desconto) || (input.desconto as number) < 0)) {
    throw new Error("Desconto não pode ser negativo");
  }

  if (!hasQty && !hasUnitPrice && !hasTotalPrice && !hasGrossPrice && !hasDiscount && !clearPrice) {
    throw new Error("Informe ao menos quantidade, preço ou desconto para ajustar o item");
  }

  const rpcArgs: Record<string, unknown> = {
    p_item_id: input.itemId,
    p_quantidade_num: input.quantidadeNum ?? null,
    p_preco_unitario: input.precoUnitario ?? null,
    p_preco_total: input.precoTotal ?? null,
    p_clear_price: clearPrice,
    p_observacao: input.observacao ?? null,
  };
  if (hasDiscount) {
    rpcArgs.p_desconto = input.desconto;
  }
  if (hasGrossPrice) {
    rpcArgs.p_preco_bruto = input.precoBruto;
  }

  const { data, error } = await supabase.rpc("rpc_adjust_closed_list_item", rpcArgs);

  if (error) throw new Error(error.message);

  const raw = (data ?? {}) as Partial<AdjustClosedListItemResult>;
  return {
    item_id: raw.item_id ?? input.itemId,
    list_id: raw.list_id ?? "",
    stock_item_id: raw.stock_item_id ?? null,
    freezer_item_id: raw.freezer_item_id ?? null,
    beverage_item_id: raw.beverage_item_id ?? null,
    destino_estoque: raw.destino_estoque ?? "stock",
    lot_id: raw.lot_id ?? null,
    movement_id: raw.movement_id ?? null,
    previous_quantidade_num: Number(raw.previous_quantidade_num ?? 0),
    new_quantidade_num: Number(raw.new_quantidade_num ?? 0),
    unidade: raw.unidade ?? "Un",
    previous_preco_total:
      raw.previous_preco_total !== undefined && raw.previous_preco_total !== null
        ? Number(raw.previous_preco_total)
        : null,
    new_preco_total:
      raw.new_preco_total !== undefined && raw.new_preco_total !== null
        ? Number(raw.new_preco_total)
        : null,
    new_preco_unitario:
      raw.new_preco_unitario !== undefined && raw.new_preco_unitario !== null
        ? Number(raw.new_preco_unitario)
        : null,
    previous_desconto: Number(raw.previous_desconto ?? 0),
    new_desconto: Number(raw.new_desconto ?? 0),
    stock_quantity_delta: Number(raw.stock_quantity_delta ?? 0),
    new_stock_quantity:
      raw.new_stock_quantity !== undefined && raw.new_stock_quantity !== null
        ? Number(raw.new_stock_quantity)
        : null,
    list_total:
      raw.list_total !== undefined && raw.list_total !== null ? Number(raw.list_total) : null,
    updated_by: raw.updated_by ?? null,
  };
};

/**
 * Inclui retroativamente um item comprado esquecido dentro de uma compra já fechada
 * via RPC `rpc_add_item_to_closed_list`, roteando para Estoque, Congelados ou Adega.
 *
 * @param input - Dados do item a incluir na compra fechada
 * @returns Resumo do item persistido e novo total da compra
 * @throws {Error} Quando os parametros sao invalidos ou a RPC retorna erro
 */
export const addItemToClosedList = async (
  input: AddItemToClosedListInput,
): Promise<AddItemToClosedListResult> => {
  if (!input.listId.trim()) {
    throw new Error("listId é obrigatório");
  }
  const nome = input.nome.trim();
  if (!nome) {
    throw new Error("Nome do item é obrigatório");
  }
  if (!Number.isFinite(input.quantidadeNum) || input.quantidadeNum <= 0) {
    throw new Error("Quantidade deve ser maior que zero");
  }
  const discount = Number(input.desconto ?? 0);
  if (!Number.isFinite(discount) || discount < 0) {
    throw new Error("Desconto não pode ser negativo");
  }

  const destino = inferPurchaseDestination(input.categoria, input.destinoEstoque);
  const { data, error } = await supabase.rpc("rpc_add_item_to_closed_list", {
    p_list_id: input.listId,
    p_nome: nome,
    p_quantidade_num: input.quantidadeNum,
    p_unidade: input.unidade.trim() || "Un",
    p_categoria: input.categoria.trim() || "Outros",
    p_preco_total: input.precoTotal ?? null,
    p_preco_unitario: input.precoUnitario ?? null,
    p_desconto: discount,
    p_destino_estoque: destino,
    p_destination_metadata: input.destinationMetadata ?? null,
    p_data_validade: input.naoAplicaValidade ? null : (input.dataValidade ?? null),
    p_nao_aplica_validade: Boolean(input.naoAplicaValidade),
    p_observacao: input.observacao ?? null,
  });

  if (error) throw new Error(error.message);

  const raw = (data ?? {}) as Partial<AddItemToClosedListResult>;
  return {
    item_id: raw.item_id ?? "",
    list_id: raw.list_id ?? input.listId,
    destino_estoque: raw.destino_estoque ?? destino,
    stock_item_id: raw.stock_item_id ?? null,
    freezer_item_id: raw.freezer_item_id ?? null,
    beverage_item_id: raw.beverage_item_id ?? null,
    lot_id: raw.lot_id ?? null,
    movement_id: raw.movement_id ?? null,
    nome: raw.nome ?? nome,
    quantidade_num: Number(raw.quantidade_num ?? input.quantidadeNum),
    unidade: raw.unidade ?? input.unidade,
    categoria: raw.categoria ?? input.categoria,
    preco_total:
      raw.preco_total !== undefined && raw.preco_total !== null ? Number(raw.preco_total) : null,
    preco_unitario:
      raw.preco_unitario !== undefined && raw.preco_unitario !== null
        ? Number(raw.preco_unitario)
        : null,
    desconto: Number(raw.desconto ?? discount),
    list_total:
      raw.list_total !== undefined && raw.list_total !== null ? Number(raw.list_total) : null,
    purchase_date: raw.purchase_date ?? null,
    updated_by: raw.updated_by ?? null,
  };
};

export interface ExpiryAlertPreferences {
  expiryAlertDays: number;
  expiryAlertHours: number | null;
}

interface ProfileExpiryAlertRow {
  expiry_alert_days?: number | null;
  expiry_alert_hours?: number | null;
}

const isMissingExpiryAlertColumnError = (
  error: { code?: string; message?: string } | null | undefined,
): boolean => {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    msg.includes("expiry_alert_days") ||
    msg.includes("expiry_alert_hours")
  );
};

/**
 * Loads the user's configured expiration alert thresholds from `public.profiles`.
 * Falls back to 7 days and null hours when unset or if the migration is pending.
 *
 * @param userId - Authenticated user UUID
 * @returns Normalized expiry alert preferences
 */
export const getUserExpiryAlertPreferences = async (
  userId: string,
): Promise<ExpiryAlertPreferences> => {
  if (!userId.trim()) {
    return { expiryAlertDays: DEFAULT_EXPIRY_ALERT_DAYS, expiryAlertHours: null };
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("expiry_alert_days, expiry_alert_hours")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    if (isMissingExpiryAlertColumnError(error)) {
      return { expiryAlertDays: DEFAULT_EXPIRY_ALERT_DAYS, expiryAlertHours: null };
    }
    throw new Error(error.message);
  }

  const row = (data as ProfileExpiryAlertRow | null) ?? null;
  const normalized = normalizeExpiryAlertWindow({
    days: row?.expiry_alert_days,
    hours: row?.expiry_alert_hours,
  });

  return {
    expiryAlertDays: normalized.days,
    expiryAlertHours: normalized.hours,
  };
};

/**
 * Updates the user's expiration alert thresholds in `public.profiles`.
 *
 * @param userId - Authenticated user UUID
 * @param preferences - Days (0..365) and optional short window in hours (1..168 or null)
 * @returns Persisted and normalized preferences
 */
export const updateUserExpiryAlertPreferences = async (
  userId: string,
  preferences: { expiryAlertDays: number; expiryAlertHours?: number | null },
): Promise<ExpiryAlertPreferences> => {
  const cleanUserId = userId.trim();
  if (!cleanUserId) {
    throw new Error("userId é obrigatório");
  }

  if (
    typeof preferences.expiryAlertDays !== "number" ||
    !Number.isInteger(preferences.expiryAlertDays) ||
    preferences.expiryAlertDays < MIN_EXPIRY_ALERT_DAYS ||
    preferences.expiryAlertDays > MAX_EXPIRY_ALERT_DAYS
  ) {
    throw new Error(
      `Dias de antecedência deve ser um inteiro entre ${MIN_EXPIRY_ALERT_DAYS} e ${MAX_EXPIRY_ALERT_DAYS}.`,
    );
  }

  if (
    preferences.expiryAlertHours !== undefined &&
    preferences.expiryAlertHours !== null &&
    (typeof preferences.expiryAlertHours !== "number" ||
      !Number.isInteger(preferences.expiryAlertHours) ||
      preferences.expiryAlertHours < MIN_EXPIRY_ALERT_HOURS ||
      preferences.expiryAlertHours > MAX_EXPIRY_ALERT_HOURS)
  ) {
    throw new Error(
      `Janela curta em horas deve ser um inteiro entre ${MIN_EXPIRY_ALERT_HOURS} e ${MAX_EXPIRY_ALERT_HOURS}.`,
    );
  }

  const normalized = normalizeExpiryAlertWindow({
    days: preferences.expiryAlertDays,
    hours: preferences.expiryAlertHours ?? null,
  });

  const payload = {
    expiry_alert_days: normalized.days,
    expiry_alert_hours: normalized.hours,
  };

  const { data, error } = await supabase
    .from("profiles")
    .update(payload)
    .eq("id", cleanUserId)
    .select("expiry_alert_days, expiry_alert_hours")
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (data) {
    const row = data as ProfileExpiryAlertRow;
    const saved = normalizeExpiryAlertWindow({
      days: row.expiry_alert_days,
      hours: row.expiry_alert_hours,
    });
    return { expiryAlertDays: saved.days, expiryAlertHours: saved.hours };
  }

  const { data: upsertData, error: upsertError } = await supabase
    .from("profiles")
    .upsert({ id: cleanUserId, ...payload }, { onConflict: "id" })
    .select("expiry_alert_days, expiry_alert_hours")
    .maybeSingle();

  if (upsertError) {
    throw new Error(upsertError.message);
  }

  const savedRow = (upsertData as ProfileExpiryAlertRow | null) ?? payload;
  const saved = normalizeExpiryAlertWindow({
    days: savedRow.expiry_alert_days,
    hours: savedRow.expiry_alert_hours,
  });

  return {
    expiryAlertDays: saved.days,
    expiryAlertHours: saved.hours,
  };
};
