import { extractProductParts } from "../services/brandDictionaryService";
import { toUnit } from "../types/inventory.types";
import { useSyncStore } from "../stores/syncStore";
import {
  createOfflineEntityId,
  enqueueOfflineMutation,
  getOfflineMutations,
  isNavigatorOnline,
  isOfflineOrNetworkError,
  removeOfflineMutationsByKey,
  type OfflineListAddItemPayload,
  type OfflineMutation,
  type OfflineMutationPayloadMap,
  type OfflineMutationType,
} from "./offlineQueue";
import {
  addListItem,
  deleteListItem,
  deleteListItemsBulk,
  toggleListItemPurchased,
  toggleListItemUrgent,
  updateListItemMarca,
  updateListItemName,
  updateListItemPackSize,
  updateListItemPrice,
  updateListItemQuantity,
  updateListItemUnitPrice,
  updateListItemValidityDate,
  type AddListItemInput,
  type ItemRecord,
} from "./webData";

const LIST_CACHE_PREFIX = "list-items-cache:";

const parseQuantityInfo = (rawQuantity: string): { quantidadeNum: number; unidade: ItemRecord["unidade"] } => {
  const normalized = rawQuantity.trim().replace(/\s+/g, " ");
  const match = normalized.match(/^(\d+(?:[.,]\d+)?)(?:\s+([a-zA-Z]+))?$/);
  if (!match) {
    return { quantidadeNum: 1, unidade: "Un" };
  }
  const parsed = Number.parseFloat(match[1].replace(",", "."));
  return {
    quantidadeNum: Number.isFinite(parsed) && parsed > 0 ? parsed : 1,
    unidade: toUnit(match[2]),
  };
};

export const buildOptimisticListItem = (payload: OfflineListAddItemPayload): ItemRecord => {
  const parsed = parseQuantityInfo(payload.quantidade);
  const parts = extractProductParts(payload.nome);
  const resolvedBrand =
    payload.marca !== undefined ? (payload.marca?.trim() || null) : parts.brand;
  const resolvedBaseProduct =
    payload.produtoBase !== undefined
      ? (payload.produtoBase?.trim() || parts.baseProduct)
      : parts.baseProduct;
  return {
    id: payload.id,
    nome: payload.nome,
    marca: resolvedBrand,
    produto_base: resolvedBaseProduct,
    quantidade: payload.quantidade,
    quantidade_num: parsed.quantidadeNum,
    unidade: parsed.unidade,
    categoria: payload.categoria,
    comprado: payload.comprado ?? false,
    urgente: payload.urgente ?? false,
    preco: payload.price ?? null,
    preco_unitario: payload.precoUnitario ?? null,
    preco_total: payload.precoTotal ?? payload.price ?? null,
    criado_por: payload.createdBy ?? null,
    list_id: payload.listId,
    criado_em: new Date().toISOString(),
    data_validade: null,
    nao_aplica_validade: false,
    product_id: null,
    pack_label: payload.packLabel ?? null,
    pack_size: payload.packSize ?? null,
    pack_unit: payload.packUnit ?? null,
  };
};

/**
 * Salva snapshot local dos itens da lista ativa para leitura offline.
 */
export const saveCachedListItems = (listId: string, items: ItemRecord[]): void => {
  if (typeof window === "undefined" || !listId) return;
  try {
    window.localStorage.setItem(`${LIST_CACHE_PREFIX}${listId}`, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
};

/**
 * Lê snapshot local dos itens da lista ativa quando offline.
 */
export const getCachedListItems = (listId: string): ItemRecord[] => {
  if (typeof window === "undefined" || !listId) return [];
  try {
    const raw = window.localStorage.getItem(`${LIST_CACHE_PREFIX}${listId}`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ItemRecord[]) : [];
  } catch {
    return [];
  }
};

/**
 * Remove todos os caches locais da lista de compras (ex.: no logout).
 */
export const clearCachedListItems = (): void => {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(LIST_CACHE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Ignore storage cleanup failures
  }
};

/**
 * Projeta mutações pendentes do domínio `list` sobre um conjunto base de itens.
 */
export const applyPendingListMutations = (
  listId: string,
  baseItems: ItemRecord[],
  mutations: OfflineMutation[],
): ItemRecord[] => {
  let next = [...baseItems];
  const listMutations = mutations.filter((mutation) => mutation.domain === "list");

  for (const mutation of listMutations) {
    switch (mutation.type) {
      case "list.addItem": {
        const payload = mutation.payload as OfflineMutationPayloadMap["list.addItem"];
        if (payload.listId !== listId) break;
        if (!next.some((item) => item.id === payload.id)) {
          next = [...next, buildOptimisticListItem(payload)];
        }
        break;
      }
      case "list.togglePurchased": {
        const payload = mutation.payload as OfflineMutationPayloadMap["list.togglePurchased"];
        next = next.map((item) =>
          item.id === payload.itemId ? { ...item, comprado: payload.purchased } : item,
        );
        break;
      }
      case "list.toggleUrgent": {
        const payload = mutation.payload as OfflineMutationPayloadMap["list.toggleUrgent"];
        next = next.map((item) =>
          item.id === payload.itemId ? { ...item, urgente: payload.urgente } : item,
        );
        break;
      }
      case "list.updateQuantity": {
        const payload = mutation.payload as OfflineMutationPayloadMap["list.updateQuantity"];
        const parsed = parseQuantityInfo(payload.quantity);
        next = next.map((item) =>
          item.id === payload.itemId
            ? {
                ...item,
                quantidade: payload.quantity,
                quantidade_num: parsed.quantidadeNum,
                unidade: parsed.unidade,
              }
            : item,
        );
        break;
      }
      case "list.updatePrice": {
        const payload = mutation.payload as OfflineMutationPayloadMap["list.updatePrice"];
        next = next.map((item) =>
          item.id === payload.itemId
            ? {
                ...item,
                preco: payload.price,
                preco_total: payload.price,
                preco_unitario: null,
              }
            : item,
        );
        break;
      }
      case "list.updateUnitPrice": {
        const payload = mutation.payload as OfflineMutationPayloadMap["list.updateUnitPrice"];
        const total =
          payload.unitPrice !== null && payload.quantityNum > 0
            ? Math.round(payload.unitPrice * payload.quantityNum * 100) / 100
            : null;
        next = next.map((item) =>
          item.id === payload.itemId
            ? {
                ...item,
                preco_unitario: payload.unitPrice,
                preco_total: total,
                preco: total,
              }
            : item,
        );
        break;
      }
      case "list.updateName": {
        const payload = mutation.payload as OfflineMutationPayloadMap["list.updateName"];
        const parts = extractProductParts(payload.nome);
        next = next.map((item) =>
          item.id === payload.itemId
            ? {
                ...item,
                nome: payload.nome,
                marca: parts.brand,
                produto_base: parts.baseProduct,
              }
            : item,
        );
        break;
      }
      case "list.updateMarca": {
        const payload = mutation.payload as OfflineMutationPayloadMap["list.updateMarca"];
        next = next.map((item) =>
          item.id === payload.itemId
            ? {
                ...item,
                marca: payload.marca?.trim() || null,
              }
            : item,
        );
        break;
      }
      case "list.updateValidityDate": {
        const payload = mutation.payload as OfflineMutationPayloadMap["list.updateValidityDate"];
        next = next.map((item) =>
          item.id === payload.itemId
            ? {
                ...item,
                data_validade: payload.validityDate,
                ...(payload.naoAplicaValidade !== undefined
                  ? { nao_aplica_validade: payload.naoAplicaValidade }
                  : {}),
              }
            : item,
        );
        break;
      }
      case "list.updatePackSize": {
        const payload = mutation.payload as OfflineMutationPayloadMap["list.updatePackSize"];
        next = next.map((item) =>
          item.id === payload.itemId
            ? {
                ...item,
                pack_label: payload.packLabel,
                pack_size: payload.packSize,
                pack_unit: payload.packUnit,
              }
            : item,
        );
        break;
      }
      case "list.deleteItem": {
        const payload = mutation.payload as OfflineMutationPayloadMap["list.deleteItem"];
        next = next.filter((item) => item.id !== payload.itemId);
        break;
      }
      case "list.deleteItemsBulk": {
        const payload = mutation.payload as OfflineMutationPayloadMap["list.deleteItemsBulk"];
        const idSet = new Set(payload.itemIds);
        next = next.filter((item) => !idSet.has(item.id));
        break;
      }
      default:
        break;
    }
  }

  return next;
};

const hasPendingEntityMutations = async (entityKey: string): Promise<boolean> => {
  const existing = await getOfflineMutations();
  return existing.some((mutation) => mutation.entityKey === entityKey);
};

const executeOrQueueListMutation = async <T extends OfflineMutationType>(
  type: T,
  entityKey: string,
  payload: OfflineMutationPayloadMap[T],
  remoteFn: () => Promise<void>,
): Promise<boolean> => {
  const hasPendingForEntity = await hasPendingEntityMutations(entityKey);
  if (!isNavigatorOnline() || hasPendingForEntity) {
    await enqueueOfflineMutation({
      domain: "list",
      type,
      entityKey,
      payload,
    });
    if (!isNavigatorOnline()) {
      useSyncStore.getState().markOffline();
    } else {
      void useSyncStore.getState().syncNow();
    }
    return false;
  }

  try {
    await remoteFn();
    await removeOfflineMutationsByKey(type, entityKey);
    useSyncStore.getState().markSynced();
    return true;
  } catch (error) {
    if (isOfflineOrNetworkError(error)) {
      await enqueueOfflineMutation({
        domain: "list",
        type,
        entityKey,
        payload,
      });
      useSyncStore.getState().markOffline();
      return false;
    }
    throw error;
  }
};

/**
 * Adiciona item à lista de compras com fallback offline em IndexedDB.
 */
export const mutateListAddItem = async (
  input: AddListItemInput,
): Promise<{ item: ItemRecord; synced: boolean }> => {
  const itemId = input.id ?? createOfflineEntityId();
  const payload: OfflineListAddItemPayload = {
    ...input,
    id: itemId,
  };
  const optimistic = buildOptimisticListItem(payload);

  if (!isNavigatorOnline()) {
    await enqueueOfflineMutation({
      domain: "list",
      type: "list.addItem",
      entityKey: `list:${itemId}`,
      payload,
    });
    useSyncStore.getState().markOffline();
    return { item: optimistic, synced: false };
  }

  try {
    await addListItem(payload);
    useSyncStore.getState().markSynced();
    return { item: optimistic, synced: true };
  } catch (error) {
    if (isOfflineOrNetworkError(error)) {
      await enqueueOfflineMutation({
        domain: "list",
        type: "list.addItem",
        entityKey: `list:${itemId}`,
        payload,
      });
      useSyncStore.getState().markOffline();
      return { item: optimistic, synced: false };
    }
    throw error;
  }
};

export const mutateListTogglePurchased = (itemId: string, purchased: boolean): Promise<boolean> => {
  return executeOrQueueListMutation(
    "list.togglePurchased",
    `list:${itemId}`,
    { itemId, purchased },
    () => toggleListItemPurchased(itemId, purchased),
  );
};

export const mutateListToggleUrgent = (itemId: string, urgente: boolean): Promise<boolean> => {
  return executeOrQueueListMutation(
    "list.toggleUrgent",
    `list:${itemId}`,
    { itemId, urgente },
    () => toggleListItemUrgent(itemId, urgente),
  );
};

export const mutateListUpdateQuantity = (itemId: string, quantity: string): Promise<boolean> => {
  return executeOrQueueListMutation(
    "list.updateQuantity",
    `list:${itemId}`,
    { itemId, quantity },
    () => updateListItemQuantity(itemId, quantity),
  );
};

export const mutateListUpdatePrice = (itemId: string, price: number | null): Promise<boolean> => {
  return executeOrQueueListMutation(
    "list.updatePrice",
    `list:${itemId}`,
    { itemId, price },
    () => updateListItemPrice(itemId, price),
  );
};

export const mutateListUpdateUnitPrice = (
  itemId: string,
  unitPrice: number | null,
  quantityNum: number,
): Promise<boolean> => {
  return executeOrQueueListMutation(
    "list.updateUnitPrice",
    `list:${itemId}`,
    { itemId, unitPrice, quantityNum },
    () => updateListItemUnitPrice(itemId, unitPrice, quantityNum),
  );
};

export const mutateListUpdateName = (itemId: string, nome: string): Promise<boolean> => {
  return executeOrQueueListMutation(
    "list.updateName",
    `list:${itemId}`,
    { itemId, nome },
    () => updateListItemName(itemId, nome),
  );
};

export const mutateListUpdateMarca = (
  itemId: string,
  marca: string | null,
): Promise<boolean> => {
  return executeOrQueueListMutation(
    "list.updateMarca",
    `list:${itemId}`,
    { itemId, marca },
    () => updateListItemMarca(itemId, marca),
  );
};

export const mutateListUpdateValidityDate = (
  itemId: string,
  validityDate: string | null,
  naoAplicaValidade?: boolean,
): Promise<boolean> => {
  return executeOrQueueListMutation(
    "list.updateValidityDate",
    `list:${itemId}`,
    { itemId, validityDate, naoAplicaValidade },
    () => updateListItemValidityDate(itemId, validityDate, naoAplicaValidade),
  );
};

export const mutateListUpdatePackSize = (
  itemId: string,
  packLabel: string | null,
  packSize: number | null,
  packUnit: string | null,
): Promise<boolean> => {
  return executeOrQueueListMutation(
    "list.updatePackSize",
    `list:${itemId}`,
    { itemId, packLabel, packSize, packUnit },
    () => updateListItemPackSize(itemId, packLabel, packSize, packUnit),
  );
};

export const mutateListDeleteItem = (itemId: string): Promise<boolean> => {
  return executeOrQueueListMutation(
    "list.deleteItem",
    `list:${itemId}`,
    { itemId },
    () => deleteListItem(itemId),
  );
};

export const mutateListDeleteItemsBulk = async (itemIds: string[]): Promise<boolean> => {
  if (itemIds.length === 0) return true;
  if (!isNavigatorOnline()) {
    await enqueueOfflineMutation({
      domain: "list",
      type: "list.deleteItemsBulk",
      entityKey: `list-bulk:${itemIds.join(",")}`,
      payload: { itemIds },
    });
    useSyncStore.getState().markOffline();
    return false;
  }

  try {
    await deleteListItemsBulk(itemIds);
    useSyncStore.getState().markSynced();
    return true;
  } catch (error) {
    if (isOfflineOrNetworkError(error)) {
      await enqueueOfflineMutation({
        domain: "list",
        type: "list.deleteItemsBulk",
        entityKey: `list-bulk:${itemIds.join(",")}`,
        payload: { itemIds },
      });
      useSyncStore.getState().markOffline();
      return false;
    }
    throw error;
  }
};
