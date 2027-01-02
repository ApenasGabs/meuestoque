import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  createOfflineEntityId,
  enqueueOfflineMutation,
  getOfflineMutations,
  isNavigatorOnline,
  isOfflineOrNetworkError,
  removeOfflineMutationsByKey,
  type OfflineMutation,
} from "../lib/offlineQueue";
import {
  archiveStockItem as archiveStockItemRemote,
  archiveStockItemsBulk as archiveStockItemsBulkRemote,
  deleteStockItemById,
  deleteStockItemsBulk,
  getArchivedStockItems,
  getStockItems,
  getStockLotsByStockItem,
  getStockLotsByStockItems,
  mergeStockItems,
  recordStockMovement,
  registerStockLoss,
  setStockItemInShoppingList,
  unarchiveStockItem as unarchiveStockItemRemote,
  unarchiveStockItemsBulk as unarchiveStockItemsBulkRemote,
  upsertStockItem,
  type GetStockItemsOptions,
  type MergeStockItemsInput,
  type MergeStockItemsResult,
  type RegisterStockLossInput,
  type RegisterStockLossResult,
  type StockItemRecord,
  type StockLotRecord,
  type UpsertStockItemInput,
} from "../lib/webData";
import { useSyncStore } from "./syncStore";

const STOCK_WRITE_DEBOUNCE_MS = 700;

interface PendingStockMovement {
  itemId: string;
  groupId: string;
  createdBy?: string | null;
  itemName: string;
  delta: number;
}

const pendingStockMovements = new Map<string, PendingStockMovement>();
const pendingStockTimers = new Map<string, ReturnType<typeof setTimeout>>();

interface StockState {
  items: StockItemRecord[];
  archivedItems: StockItemRecord[];
  lotsByItemId: Record<string, StockLotRecord[]>;
  loading: boolean;
  keepScreenOn: boolean;
  lastAutoAddedItemName: string | null;
  clearAutoAddedNotice: () => void;
  setKeepScreenOn: (value: boolean) => void;
  fetchItems: (groupId: string, options?: GetStockItemsOptions) => Promise<void>;
  fetchArchivedItems: (groupId: string) => Promise<void>;
  upsertItem: (payload: UpsertStockItemInput) => Promise<StockItemRecord>;
  updateItemQuantity: (
    itemId: string,
    delta: number,
    createdBy?: string | null,
  ) => Promise<{ item: StockItemRecord | null; autoAddedToList: boolean }>;
  consumeLot: (
    itemId: string,
    lotId: string,
    amount?: number,
    createdBy?: string | null,
  ) => Promise<{ item: StockItemRecord | null; autoAddedToList: boolean }>;
  mergeItems: (groupId: string, input: MergeStockItemsInput) => Promise<MergeStockItemsResult>;
  toggleInShoppingList: (itemId: string, include: boolean) => Promise<StockItemRecord>;
  registerLoss: (input: RegisterStockLossInput) => Promise<RegisterStockLossResult>;
  archiveStockItem: (itemId: string) => Promise<StockItemRecord>;
  unarchiveStockItem: (itemId: string) => Promise<StockItemRecord>;
  archiveStockItemsBulk: (itemIds: string[]) => Promise<void>;
  unarchiveStockItemsBulk: (itemIds: string[]) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  removeItemsBulk: (itemIds: string[]) => Promise<void>;
  clearStock: () => void;
}

const groupLotsByItemId = (
  lots: ReadonlyArray<StockLotRecord>,
): Record<string, StockLotRecord[]> => {
  const grouped: Record<string, StockLotRecord[]> = {};
  for (const lot of lots) {
    const bucket = grouped[lot.stock_item_id] ?? [];
    bucket.push(lot);
    grouped[lot.stock_item_id] = bucket;
  }
  return grouped;
};

const sortByName = (items: StockItemRecord[]): StockItemRecord[] => {
  return [...items].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
};

const clearPendingStockWrites = (itemIds?: readonly string[]): void => {
  if (!itemIds) {
    pendingStockTimers.forEach((timer) => {
      clearTimeout(timer);
    });
    pendingStockTimers.clear();
    pendingStockMovements.clear();
    return;
  }

  for (const itemId of itemIds) {
    const timer = pendingStockTimers.get(itemId);
    if (timer) {
      clearTimeout(timer);
      pendingStockTimers.delete(itemId);
    }
    pendingStockMovements.delete(itemId);
  }
};

const buildOptimisticStockItem = (
  payload: UpsertStockItemInput & { id: string },
  existing?: StockItemRecord,
): StockItemRecord => {
  const nowIso = new Date().toISOString();
  return {
    id: payload.id,
    group_id: payload.groupId,
    nome: payload.nome.trim().replace(/\s+/g, " "),
    categoria: payload.categoria.trim() || "Outros",
    unidade: payload.unidade,
    quantidade: Math.max(0, payload.quantidade),
    quantidade_minima: Math.max(0, payload.quantidadeMinima),
    tamanho_porcao: Math.max(0.0001, payload.tamanhoPorcao || 1),
    na_lista: existing?.na_lista ?? false,
    auto_adicionar_lista: payload.autoAdicionarLista,
    consumo_frequencia: payload.consumoFrequencia,
    consumo_valor: Math.max(0, payload.consumoValor),
    data_compra: payload.dataCompra ?? existing?.data_compra ?? null,
    data_validade: payload.dataValidade ?? null,
    data_validade_alerta: existing?.data_validade_alerta ?? null,
    validade_nao_aplica: existing?.validade_nao_aplica ?? false,
    ultimo_consumo_auto_em: existing?.ultimo_consumo_auto_em ?? null,
    criado_em: existing?.criado_em ?? nowIso,
    atualizado_em: nowIso,
    pack_label: payload.packLabel ?? existing?.pack_label ?? null,
    pack_size: payload.packSize ?? existing?.pack_size ?? null,
    product_id: existing?.product_id ?? null,
    archived_at:
      payload.archivedAt !== undefined
        ? payload.archivedAt
        : (existing?.archived_at ?? null),
  };
};

const applyPendingStockMutations = (
  baseItems: StockItemRecord[],
  groupId: string,
  mutations: OfflineMutation[],
): StockItemRecord[] => {
  let next = [...baseItems];

  const stockMutations = mutations.filter(
    (mutation) => mutation.domain === "stock",
  );

  for (const mutation of stockMutations) {
    if (mutation.type === "stock.upsertItem") {
      const payload = mutation.payload as OfflineMutation<"stock.upsertItem">["payload"];
      if (payload.groupId !== groupId) continue;
      const existing = next.find((item) => item.id === payload.id);
      const optimistic = buildOptimisticStockItem(payload, existing);
      if (optimistic.archived_at) {
        next = next.filter((item) => item.id !== payload.id);
      } else {
        next = [...next.filter((item) => item.id !== payload.id), optimistic];
      }
    } else if (mutation.type === "stock.toggleInShoppingList") {
      const payload = mutation.payload as OfflineMutation<"stock.toggleInShoppingList">["payload"];
      next = next.map((item) =>
        item.id === payload.itemId ? { ...item, na_lista: payload.include } : item,
      );
    } else if (mutation.type === "stock.removeItem") {
      const payload = mutation.payload as OfflineMutation<"stock.removeItem">["payload"];
      next = next.filter((item) => item.id !== payload.itemId);
    } else if (mutation.type === "stock.removeItemsBulk") {
      const payload = mutation.payload as OfflineMutation<"stock.removeItemsBulk">["payload"];
      const idSet = new Set(payload.itemIds);
      next = next.filter((item) => !idSet.has(item.id));
    } else if (mutation.type === "stock.recordMovement") {
      const payload = mutation.payload as OfflineMutation<"stock.recordMovement">["payload"];
      if (payload.groupId !== groupId) continue;
      const delta = payload.tipo === "entrada" ? payload.quantidade : -payload.quantidade;
      next = next.map((item) =>
        item.id === payload.itemId
          ? { ...item, quantidade: Math.max(0, item.quantidade + delta) }
          : item,
      );
    }
  }

  const persistedMovementIds = new Set(
    stockMutations
      .filter((mutation) => mutation.type === "stock.recordMovement")
      .map((mutation) => (mutation.payload as { itemId: string }).itemId),
  );

  return next.map((item) => {
    if (persistedMovementIds.has(item.id)) {
      return item;
    }
    const pending = pendingStockMovements.get(item.id);
    if (pending && pending.delta !== 0) {
      return { ...item, quantidade: Math.max(0, item.quantidade + pending.delta) };
    }
    return item;
  });
};

export const useStockStore = create<StockState>()(
  persist(
    (set, get) => ({
      items: [],
      archivedItems: [],
      lotsByItemId: {},
      loading: false,
      keepScreenOn: false,
      lastAutoAddedItemName: null,
      clearAutoAddedNotice: () => set({ lastAutoAddedItemName: null }),
      setKeepScreenOn: (value) => set({ keepScreenOn: value }),
      fetchItems: async (groupId, options) => {
        set({ loading: true });
        try {
          const pendingMutations = await getOfflineMutations();
          try {
            const data = await getStockItems(groupId, options);
            const activeRaw = options?.includeArchived
              ? data.filter((item) => !item.archived_at)
              : data;
            const loadedLots = isNavigatorOnline()
              ? await getStockLotsByStockItems(activeRaw.map((item) => item.id)).catch(() => null)
              : null;
            const lotsMap = Array.isArray(loadedLots)
              ? groupLotsByItemId(loadedLots)
              : get().lotsByItemId;

            if (options?.includeArchived) {
              const archived = data.filter((item) => Boolean(item.archived_at));
              set({
                items: sortByName(applyPendingStockMutations(activeRaw, groupId, pendingMutations)),
                archivedItems: sortByName(archived),
                lotsByItemId: lotsMap,
              });
            } else {
              set({
                items: sortByName(applyPendingStockMutations(data, groupId, pendingMutations)),
                lotsByItemId: lotsMap,
              });
            }
          } catch (error) {
            if (!isOfflineOrNetworkError(error)) {
              throw error;
            }
            useSyncStore.getState().markOffline();
            const currentGroupItems = get().items.filter((item) => item.group_id === groupId);
            set({
              items: sortByName(
                applyPendingStockMutations(currentGroupItems, groupId, pendingMutations),
              ),
            });
          }
        } finally {
          set({ loading: false });
        }
      },
      fetchArchivedItems: async (groupId) => {
        set({ loading: true });
        try {
          const data = await getArchivedStockItems(groupId);
          set({ archivedItems: sortByName(data) });
        } catch (error) {
          if (!isOfflineOrNetworkError(error)) {
            throw error;
          }
          useSyncStore.getState().markOffline();
        } finally {
          set({ loading: false });
        }
      },

      upsertItem: async (payload) => {
        const isNewItem = !payload.id;
        const itemId = payload.id ?? createOfflineEntityId();
        const existing = get().items.find((item) => item.id === itemId);
        const fullPayload: UpsertStockItemInput & { id: string } = {
          ...payload,
          id: itemId,
          ...(isNewItem ? { matchByBaseProduct: true } : {}),
        };
        const optimistic = buildOptimisticStockItem(fullPayload, existing);

        const queueFallback = async (): Promise<StockItemRecord> => {
          set((state) => ({
            items: sortByName([...state.items.filter((item) => item.id !== itemId), optimistic]),
          }));
          await enqueueOfflineMutation({
            domain: "stock",
            type: "stock.upsertItem",
            entityKey: `stock:${itemId}`,
            payload: fullPayload,
          });
          useSyncStore.getState().markOffline();
          return optimistic;
        };

        if (!isNavigatorOnline()) {
          return queueFallback();
        }

        try {
          const saved = await upsertStockItem(fullPayload);
          await removeOfflineMutationsByKey("stock.upsertItem", `stock:${saved.id}`);
          const [pendingMutations, savedLots] = await Promise.all([
            getOfflineMutations(),
            getStockLotsByStockItem(saved.id).catch(() => null),
          ]);
          set((state) => {
            const withoutCurrent = state.items.filter((item) => item.id !== saved.id);
            const savedWithPending = applyPendingStockMutations(
              [saved],
              saved.group_id,
              pendingMutations,
            )[0];
            return {
              items: sortByName([...withoutCurrent, savedWithPending]),
              ...(Array.isArray(savedLots)
                ? { lotsByItemId: { ...state.lotsByItemId, [saved.id]: savedLots } }
                : {}),
            };
          });
          useSyncStore.getState().markSynced();
          return saved;
        } catch (error) {
          if (isOfflineOrNetworkError(error)) {
            return queueFallback();
          }
          throw error;
        }
      },

      updateItemQuantity: async (itemId, delta, createdBy) => {
        const current = get().items.find((item) => item.id === itemId);
        if (!current || delta === 0) {
          return { item: current ?? null, autoAddedToList: false };
        }

        const nextQuantity = Math.max(0, current.quantidade + delta);
        const quantityDiff = nextQuantity - current.quantidade;
        if (quantityDiff === 0) {
          return { item: current, autoAddedToList: false };
        }

        set((state) => ({
          items: sortByName(
            state.items.map((item) =>
              item.id === itemId
                ? {
                    ...item,
                    quantidade: nextQuantity,
                  }
                : item,
            ),
          ),
        }));

        await enqueueOfflineMutation({
          domain: "stock",
          type: "stock.recordMovement",
          entityKey: `stock-movement:${itemId}`,
          payload: {
            itemId,
            groupId: current.group_id,
            itemName: current.nome,
            tipo: quantityDiff > 0 ? "entrada" : "saida",
            quantidade: Math.abs(quantityDiff),
            createdBy,
          },
        });

        const previousPending = pendingStockMovements.get(itemId);
        const mergedDelta = (previousPending?.delta ?? 0) + quantityDiff;

        if (mergedDelta === 0) {
          const existingTimer = pendingStockTimers.get(itemId);
          if (existingTimer) {
            clearTimeout(existingTimer);
            pendingStockTimers.delete(itemId);
          }
          pendingStockMovements.delete(itemId);
          return { item: { ...current, quantidade: nextQuantity }, autoAddedToList: false };
        }

        pendingStockMovements.set(itemId, {
          itemId,
          groupId: current.group_id,
          createdBy,
          itemName: current.nome,
          delta: mergedDelta,
        });

        const existingTimer = pendingStockTimers.get(itemId);
        if (existingTimer) {
          clearTimeout(existingTimer);
        }

        if (!isNavigatorOnline()) {
          useSyncStore.getState().markOffline();
          return {
            item: { ...current, quantidade: nextQuantity },
            autoAddedToList: false,
          };
        }

        const flushTimer = setTimeout(() => {
          void (async () => {
            const pending = pendingStockMovements.get(itemId);
            if (!pending) return;

            pendingStockTimers.delete(itemId);

            if (!isNavigatorOnline()) {
              useSyncStore.getState().markOffline();
              return;
            }

            pendingStockMovements.delete(itemId);

            try {
              const movementResult = await recordStockMovement({
                itemId: pending.itemId,
                tipo: pending.delta > 0 ? "entrada" : "saida",
                quantidade: Math.abs(pending.delta),
                createdBy: pending.createdBy,
              });

              await removeOfflineMutationsByKey(
                "stock.recordMovement",
                `stock-movement:${pending.itemId}`,
              );

              const pendingMutations = await getOfflineMutations();
              const [refreshedItems, refreshedLots] = await Promise.all([
                getStockItems(pending.groupId),
                getStockLotsByStockItem(pending.itemId).catch(() => null),
              ]);
              set((state) => ({
                items: sortByName(
                  applyPendingStockMutations(refreshedItems, pending.groupId, pendingMutations),
                ),
                lastAutoAddedItemName: movementResult.autoAddedToList ? pending.itemName : null,
                ...(Array.isArray(refreshedLots)
                  ? { lotsByItemId: { ...state.lotsByItemId, [pending.itemId]: refreshedLots } }
                  : {}),
              }));
              useSyncStore.getState().markSynced();
            } catch (error) {
              if (isOfflineOrNetworkError(error)) {
                pendingStockMovements.set(pending.itemId, pending);
                useSyncStore.getState().markOffline();
                return;
              }
              useSyncStore
                .getState()
                .markError(error instanceof Error ? error.message : "Erro ao sincronizar estoque.");
              try {
                const pendingMutations = await getOfflineMutations();
                const refreshedItems = await getStockItems(pending.groupId);
                set({
                  items: sortByName(
                    applyPendingStockMutations(refreshedItems, pending.groupId, pendingMutations),
                  ),
                });
              } catch (refreshError) {
                console.error("Failed to refresh stock items after movement write failure.", {
                  error,
                  refreshError,
                  itemId: pending.itemId,
                  groupId: pending.groupId,
                });
              }
            }
          })();
        }, STOCK_WRITE_DEBOUNCE_MS);

        pendingStockTimers.set(itemId, flushTimer);

        return {
          item: { ...current, quantidade: nextQuantity },
          autoAddedToList: false,
        };
      },

      consumeLot: async (itemId, lotId, amount = 1, createdBy) => {
        const current = get().items.find((item) => item.id === itemId);
        const safeAmount = Math.max(0.0001, amount);
        if (!current) {
          return { item: null, autoAddedToList: false };
        }

        const currentLots = get().lotsByItemId[itemId] ?? [];
        const targetLot = currentLots.find((lot) => lot.id === lotId);
        const actualConsume = targetLot
          ? Math.min(safeAmount, Math.max(0, targetLot.quantidade_restante))
          : safeAmount;
        if (actualConsume <= 0) {
          return { item: current, autoAddedToList: false };
        }

        const optimisticTotal = Math.max(
          0,
          Math.round((current.quantidade - actualConsume) * 10000) / 10000,
        );
        set((state) => ({
          items: sortByName(
            state.items.map((item) =>
              item.id === itemId ? { ...item, quantidade: optimisticTotal } : item,
            ),
          ),
          lotsByItemId: {
            ...state.lotsByItemId,
            [itemId]: (state.lotsByItemId[itemId] ?? []).map((lot) =>
              lot.id === lotId
                ? {
                    ...lot,
                    quantidade_restante: Math.max(
                      0,
                      Math.round((lot.quantidade_restante - actualConsume) * 10000) / 10000,
                    ),
                  }
                : lot,
            ),
          },
        }));

        const movementResult = await recordStockMovement({
          itemId,
          lotId,
          tipo: "saida",
          quantidade: actualConsume,
          origem: "quick_consume",
          createdBy,
        });

        const [pendingMutations, refreshedItems, refreshedLots] = await Promise.all([
          getOfflineMutations(),
          getStockItems(current.group_id),
          getStockLotsByStockItem(itemId).catch(() => null),
        ]);
        const nextItems = sortByName(
          applyPendingStockMutations(refreshedItems, current.group_id, pendingMutations),
        );
        set((state) => ({
          items: nextItems,
          lastAutoAddedItemName: movementResult.autoAddedToList ? current.nome : null,
          ...(Array.isArray(refreshedLots)
            ? { lotsByItemId: { ...state.lotsByItemId, [itemId]: refreshedLots } }
            : {}),
        }));
        useSyncStore.getState().markSynced();
        return {
          item: nextItems.find((item) => item.id === itemId) ?? null,
          autoAddedToList: movementResult.autoAddedToList,
        };
      },

      mergeItems: async (groupId, input) => {
        clearPendingStockWrites([input.targetItemId, ...input.sourceItemIds]);
        const result = await mergeStockItems(input);
        await get().fetchItems(groupId, { includeArchived: true });
        useSyncStore.getState().markSynced();
        return result;
      },

      toggleInShoppingList: async (itemId, include) => {
        const current = get().items.find((item) => item.id === itemId);

        const queueFallback = async (): Promise<StockItemRecord> => {
          if (!current) {
            throw new Error("Item de estoque nao encontrado");
          }
          const updated: StockItemRecord = { ...current, na_lista: include };
          set((state) => ({
            items: sortByName([
              ...state.items.filter((item) => item.id !== itemId),
              updated,
            ]),
          }));
          await enqueueOfflineMutation({
            domain: "stock",
            type: "stock.toggleInShoppingList",
            entityKey: `stock:${itemId}`,
            payload: { itemId, include },
          });
          useSyncStore.getState().markOffline();
          return updated;
        };

        if (!isNavigatorOnline()) {
          return queueFallback();
        }

        try {
          const updated = await setStockItemInShoppingList(itemId, include);
          await removeOfflineMutationsByKey("stock.toggleInShoppingList", `stock:${itemId}`);
          set((state) => {
            const withoutCurrent = state.items.filter((item) => item.id !== itemId);
            return { items: sortByName([...withoutCurrent, updated]) };
          });
          useSyncStore.getState().markSynced();
          return updated;
        } catch (error) {
          if (isOfflineOrNetworkError(error) && current) {
            return queueFallback();
          }
          throw error;
        }
      },

      registerLoss: async (input) => {
        const result = await registerStockLoss(input);
        const pendingMutations = await getOfflineMutations();
        const refreshedItems = await getStockItems(input.groupId);
        set({
          items: sortByName(
            applyPendingStockMutations(refreshedItems, input.groupId, pendingMutations),
          ),
        });
        return result;
      },
      archiveStockItem: async (itemId) => {
        clearPendingStockWrites([itemId]);
        const archived = await archiveStockItemRemote(itemId);
        await removeOfflineMutationsByKey("stock.recordMovement", `stock-movement:${itemId}`);
        set((state) => ({
          items: state.items.filter((item) => item.id !== itemId),
          archivedItems: sortByName([
            ...state.archivedItems.filter((item) => item.id !== itemId),
            archived,
          ]),
        }));
        return archived;
      },
      unarchiveStockItem: async (itemId) => {
        const restored = await unarchiveStockItemRemote(itemId);
        set((state) => ({
          archivedItems: state.archivedItems.filter((item) => item.id !== itemId),
          items: sortByName([
            ...state.items.filter((item) => item.id !== itemId),
            restored,
          ]),
        }));
        return restored;
      },
      archiveStockItemsBulk: async (itemIds) => {
        if (itemIds.length === 0) return;
        clearPendingStockWrites(itemIds);
        await archiveStockItemsBulkRemote(itemIds);
        await Promise.all(
          itemIds.map((itemId) =>
            removeOfflineMutationsByKey("stock.recordMovement", `stock-movement:${itemId}`),
          ),
        );
        const idSet = new Set(itemIds);
        const archivedAt = new Date().toISOString();
        set((state) => {
          const moved = state.items
            .filter((item) => idSet.has(item.id))
            .map((item) => ({ ...item, archived_at: item.archived_at ?? archivedAt }));
          return {
            items: state.items.filter((item) => !idSet.has(item.id)),
            archivedItems: sortByName([
              ...state.archivedItems.filter((item) => !idSet.has(item.id)),
              ...moved,
            ]),
          };
        });
      },
      unarchiveStockItemsBulk: async (itemIds) => {
        if (itemIds.length === 0) return;
        await unarchiveStockItemsBulkRemote(itemIds);
        const idSet = new Set(itemIds);
        set((state) => {
          const moved = state.archivedItems
            .filter((item) => idSet.has(item.id))
            .map((item) => ({ ...item, archived_at: null }));
          return {
            archivedItems: state.archivedItems.filter((item) => !idSet.has(item.id)),
            items: sortByName([
              ...state.items.filter((item) => !idSet.has(item.id)),
              ...moved,
            ]),
          };
        });
      },

      removeItem: async (itemId) => {
        clearPendingStockWrites([itemId]);

        set((state) => ({
          items: state.items.filter((item) => item.id !== itemId),
          archivedItems: state.archivedItems.filter((item) => item.id !== itemId),
        }));

        if (!isNavigatorOnline()) {
          await enqueueOfflineMutation({
            domain: "stock",
            type: "stock.removeItem",
            entityKey: `stock:${itemId}`,
            payload: { itemId },
          });
          useSyncStore.getState().markOffline();
          return;
        }

        try {
          await deleteStockItemById(itemId);
          await removeOfflineMutationsByKey("stock.removeItem", `stock:${itemId}`);
          await removeOfflineMutationsByKey("stock.recordMovement", `stock-movement:${itemId}`);
          useSyncStore.getState().markSynced();
        } catch (error) {
          if (isOfflineOrNetworkError(error)) {
            await enqueueOfflineMutation({
              domain: "stock",
              type: "stock.removeItem",
              entityKey: `stock:${itemId}`,
              payload: { itemId },
            });
            useSyncStore.getState().markOffline();
            return;
          }
          throw error;
        }
      },

      removeItemsBulk: async (itemIds) => {
        if (itemIds.length === 0) return;
        clearPendingStockWrites(itemIds);

        const idSet = new Set(itemIds);
        set((state) => ({
          items: state.items.filter((item) => !idSet.has(item.id)),
          archivedItems: state.archivedItems.filter((item) => !idSet.has(item.id)),
        }));

        if (!isNavigatorOnline()) {
          await enqueueOfflineMutation({
            domain: "stock",
            type: "stock.removeItemsBulk",
            entityKey: `stock-bulk:${itemIds.join(",")}`,
            payload: { itemIds },
          });
          useSyncStore.getState().markOffline();
          return;
        }

        try {
          await deleteStockItemsBulk(itemIds);
          useSyncStore.getState().markSynced();
        } catch (error) {
          if (isOfflineOrNetworkError(error)) {
            await enqueueOfflineMutation({
              domain: "stock",
              type: "stock.removeItemsBulk",
              entityKey: `stock-bulk:${itemIds.join(",")}`,
              payload: { itemIds },
            });
            useSyncStore.getState().markOffline();
            return;
          }
          throw error;
        }
      },

      clearStock: () => {
        clearPendingStockWrites();
        set({
          items: [],
          archivedItems: [],
          lotsByItemId: {},
          loading: false,
          lastAutoAddedItemName: null,
        });
      },
    }),
    {
      name: "stock-store-web",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        keepScreenOn: state.keepScreenOn,
        items: state.items,
      }),
    },
  ),
);
