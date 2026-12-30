import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  archiveStockItem as archiveStockItemRemote,
  archiveStockItemsBulk as archiveStockItemsBulkRemote,
  deleteStockItemById,
  deleteStockItemsBulk,
  getArchivedStockItems,
  getStockItems,
  recordStockMovement,
  registerStockLoss,
  setStockItemInShoppingList,
  unarchiveStockItem as unarchiveStockItemRemote,
  unarchiveStockItemsBulk as unarchiveStockItemsBulkRemote,
  upsertStockItem,
  type GetStockItemsOptions,
  type RegisterStockLossInput,
  type RegisterStockLossResult,
  type StockItemRecord,
  type UpsertStockItemInput,
} from "../lib/webData";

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

const applyPendingMovements = (items: StockItemRecord[]): StockItemRecord[] => {
  return items.map((item) => {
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
      loading: false,
      keepScreenOn: false,
      lastAutoAddedItemName: null,
      clearAutoAddedNotice: () => set({ lastAutoAddedItemName: null }),
      setKeepScreenOn: (value) => set({ keepScreenOn: value }),
      fetchItems: async (groupId, options) => {
        set({ loading: true });
        try {
          const data = await getStockItems(groupId, options);
          if (options?.includeArchived) {
            const active = data.filter((item) => !item.archived_at);
            const archived = data.filter((item) => Boolean(item.archived_at));
            set({
              items: sortByName(applyPendingMovements(active)),
              archivedItems: sortByName(archived),
            });
          } else {
            set({ items: sortByName(applyPendingMovements(data)) });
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
        } finally {
          set({ loading: false });
        }
      },
      upsertItem: async (payload) => {
        const saved = await upsertStockItem(payload);
        set((state) => {
          const withoutCurrent = state.items.filter((item) => item.id !== saved.id);
          const savedWithPending = applyPendingMovements([saved])[0];
          return { items: sortByName([...withoutCurrent, savedWithPending]) };
        });
        return saved;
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

        const flushTimer = setTimeout(() => {
          void (async () => {
            const pending = pendingStockMovements.get(itemId);
            if (!pending) return;

            pendingStockMovements.delete(itemId);
            pendingStockTimers.delete(itemId);

            try {
              const movementResult = await recordStockMovement({
                itemId: pending.itemId,
                tipo: pending.delta > 0 ? "entrada" : "saida",
                quantidade: Math.abs(pending.delta),
                createdBy: pending.createdBy,
              });

              const refreshedItems = await getStockItems(pending.groupId);
              set({
                items: sortByName(applyPendingMovements(refreshedItems)),
                lastAutoAddedItemName: movementResult.autoAddedToList ? pending.itemName : null,
              });
            } catch (error) {
              try {
                const refreshedItems = await getStockItems(pending.groupId);
                set({ items: sortByName(applyPendingMovements(refreshedItems)) });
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
      toggleInShoppingList: async (itemId, include) => {
        const updated = await setStockItemInShoppingList(itemId, include);
        set((state) => {
          const withoutCurrent = state.items.filter((item) => item.id !== itemId);
          return { items: sortByName([...withoutCurrent, updated]) };
        });
        return updated;
      },
      registerLoss: async (input) => {
        const result = await registerStockLoss(input);
        const refreshedItems = await getStockItems(input.groupId);
        set({ items: sortByName(applyPendingMovements(refreshedItems)) });
        return result;
      },
      archiveStockItem: async (itemId) => {
        clearPendingStockWrites([itemId]);
        const archived = await archiveStockItemRemote(itemId);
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
        await deleteStockItemById(itemId);
        set((state) => ({
          items: state.items.filter((item) => item.id !== itemId),
          archivedItems: state.archivedItems.filter((item) => item.id !== itemId),
        }));
      },
      removeItemsBulk: async (itemIds) => {
        clearPendingStockWrites(itemIds);
        await deleteStockItemsBulk(itemIds);
        const idSet = new Set(itemIds);
        set((state) => ({
          items: state.items.filter((item) => !idSet.has(item.id)),
          archivedItems: state.archivedItems.filter((item) => !idSet.has(item.id)),
        }));
      },
      clearStock: () => {
        clearPendingStockWrites();
        set({ items: [], archivedItems: [], loading: false, lastAutoAddedItemName: null });
      },
    }),
    {
      name: "stock-store-web",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ keepScreenOn: state.keepScreenOn }),
    },
  ),
);
