import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  computeDefrostDeadlineIso,
  getTotalAvailablePortions,
  type FreezerItem,
  type FreezerItemInput,
  type FreezerStatus,
} from "../domain/freezerRules";
import {
  enqueueOfflineMutation,
  isNavigatorOnline,
  removeOfflineMutationsByKey,
} from "../lib/offlineQueue";
import {
  deleteFreezerItemInSupabase,
  loadFreezerItemsFromSupabase,
  upsertFreezerItemInSupabase,
} from "../services/freezerService";
import { useSyncStore } from "./syncStore";

interface FreezerState {
  items: FreezerItem[];
  pendingUpsertIds: string[];
  pendingDeleteIds: string[];
  loading: boolean;
  lastSaveSynced: boolean;
  fetchItems: (groupId: string) => Promise<void>;
  saveItem: (
    input: FreezerItemInput,
    groupId: string,
    createdBy?: string | null,
  ) => Promise<FreezerItem>;
  startDefrost: (itemId: string) => Promise<FreezerItem | null>;
  markReady: (itemId: string) => Promise<FreezerItem | null>;
  consumePortion: (itemId: string, portionsToConsume?: number) => Promise<FreezerItem | null>;
  discardItem: (
    itemId: string,
    options?: { incidentId?: string | null; observacoes?: string | null },
  ) => Promise<FreezerItem | null>;
  deleteItem: (itemId: string) => Promise<void>;
  clearFreezer: () => void;
}

const createUuid = (): string => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const segment = (len: number): string =>
    Array.from({ length: len }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  return `${segment(8)}-${segment(4)}-4${segment(3)}-a${segment(3)}-${segment(12)}`;
};

const sortByExpiry = (items: FreezerItem[]): FreezerItem[] => {
  return [...items].sort((a, b) => a.validade_congelado.localeCompare(b.validade_congelado));
};

const roundQuantity = (value: number): number => {
  return Math.round(Math.max(0, value) * 1000) / 1000;
};

const updateItemInStore = (
  items: FreezerItem[],
  updated: FreezerItem,
): FreezerItem[] => {
  return sortByExpiry(items.map((item) => (item.id === updated.id ? updated : item)));
};

const addUniqueId = (ids: string[], id: string): string[] => {
  return ids.includes(id) ? ids : [...ids, id];
};

const removeId = (ids: string[], id: string): string[] => {
  return ids.filter((entry) => entry !== id);
};

const syncFreezerUpsert = async (item: FreezerItem): Promise<boolean> => {
  const synced = isNavigatorOnline() ? await upsertFreezerItemInSupabase(item) : false;
  if (synced) {
    await removeOfflineMutationsByKey("freezer.upsertItem", `freezer:${item.id}`);
    useSyncStore.getState().markSynced();
  } else {
    await enqueueOfflineMutation({
      domain: "freezer",
      type: "freezer.upsertItem",
      entityKey: `freezer:${item.id}`,
      payload: { item },
      updatedAt: item.updated_at,
    });
    if (!isNavigatorOnline()) {
      useSyncStore.getState().markOffline();
    }
  }
  return synced;
};

export const useFreezerStore = create<FreezerState>()(
  persist(
    (set, get) => ({
      items: [],
      pendingUpsertIds: [],
      pendingDeleteIds: [],
      loading: false,
      lastSaveSynced: true,

      fetchItems: async (groupId) => {
        if (!groupId) return;
        set({ loading: true });
        try {
          // 1) Reconcile pending deletes first
          const pendingDeletes = [...get().pendingDeleteIds];
          for (const deleteId of pendingDeletes) {
            const deletedRemotely = isNavigatorOnline()
              ? await deleteFreezerItemInSupabase(deleteId)
              : false;
            if (deletedRemotely) {
              await removeOfflineMutationsByKey("freezer.deleteItem", `freezer:${deleteId}`);
              set((state) => ({
                pendingDeleteIds: removeId(state.pendingDeleteIds, deleteId),
              }));
            }
          }

          // 2) Reconcile pending local upserts for this group before fetching remote state
          const pendingUpserts = [...get().pendingUpsertIds];
          for (const upsertId of pendingUpserts) {
            const localCandidate = get().items.find(
              (item) => item.id === upsertId && item.group_id === groupId,
            );
            if (!localCandidate) continue;
            const synced = isNavigatorOnline()
              ? await upsertFreezerItemInSupabase(localCandidate)
              : false;
            if (synced) {
              await removeOfflineMutationsByKey("freezer.upsertItem", `freezer:${upsertId}`);
              set((state) => ({
                pendingUpsertIds: removeId(state.pendingUpsertIds, upsertId),
              }));
            }
          }

          const remote = isNavigatorOnline() ? await loadFreezerItemsFromSupabase(groupId) : null;
          if (remote !== null) {
            const remainingPendingUpserts = new Set(get().pendingUpsertIds);
            const remainingPendingDeletes = new Set(get().pendingDeleteIds);

            set((state) => {
              const otherGroups = state.items.filter((item) => item.group_id !== groupId);
              const pendingLocalForGroup = state.items.filter(
                (item) => item.group_id === groupId && remainingPendingUpserts.has(item.id),
              );
              const remoteFiltered = remote.filter(
                (item) =>
                  !remainingPendingDeletes.has(item.id) &&
                  !remainingPendingUpserts.has(item.id),
              );
              return {
                items: sortByExpiry([...remoteFiltered, ...pendingLocalForGroup, ...otherGroups]),
              };
            });
          }
        } finally {
          set({ loading: false });
        }
      },

      saveItem: async (input, groupId, createdBy = null) => {
        if (!groupId) {
          throw new Error("Selecione um grupo antes de salvar no freezer.");
        }

        const trimmedName = input.nome.trim();
        if (!trimmedName) {
          throw new Error("Informe o nome do item congelado.");
        }
        if (!Number.isFinite(input.quantidade) || input.quantidade < 0) {
          throw new Error("Informe uma quantidade válida (maior ou igual a zero).");
        }
        if (!input.data_congelamento || !input.validade_congelado) {
          throw new Error("Informe as datas de congelamento e validade no freezer.");
        }

        const nowIso = new Date().toISOString();
        const existing = input.id ? get().items.find((item) => item.id === input.id) : undefined;
        const nextStatus: FreezerStatus = input.status ?? existing?.status ?? "congelado";

        let defrostStart =
          input.data_inicio_descongelamento !== undefined
            ? input.data_inicio_descongelamento
            : (existing?.data_inicio_descongelamento ?? null);
        let defrostDeadline =
          input.limite_consumo_descongelado !== undefined
            ? input.limite_consumo_descongelado
            : (existing?.limite_consumo_descongelado ?? null);

        const safeDefrostDays = Math.max(0, Math.round(input.dias_validade_descongelado || 0));

        if (nextStatus === "descongelando" || nextStatus === "pronto") {
          if (!defrostStart) {
            defrostStart = nowIso;
          }
          defrostDeadline = computeDefrostDeadlineIso(defrostStart, safeDefrostDays);
        } else if (nextStatus === "congelado") {
          defrostStart = null;
          defrostDeadline = null;
        }

        const nextItem: FreezerItem = {
          id: existing?.id ?? input.id ?? createUuid(),
          group_id: existing?.group_id ?? groupId,
          created_by: existing?.created_by ?? createdBy,
          nome: trimmedName,
          origem: input.origem,
          categoria_freezer: input.categoria_freezer,
          tags: input.tags,
          data_congelamento: input.data_congelamento,
          validade_congelado: input.validade_congelado,
          dias_validade_descongelado: safeDefrostDays,
          sugestao_automatica_validade: Boolean(input.sugestao_automatica_validade),
          quantidade: roundQuantity(input.quantidade),
          unidade: input.unidade,
          porcoes_por_recipiente: Math.max(1, Math.round(input.porcoes_por_recipiente || 1)),
          peso_estimado:
            input.peso_estimado !== null && Number.isFinite(input.peso_estimado)
              ? Math.max(0, Math.round(input.peso_estimado))
              : null,
          tipo_embalagem: input.tipo_embalagem,
          compartimento: input.compartimento.trim() || "gaveta_meio_1",
          status: nextStatus,
          data_inicio_descongelamento: defrostStart,
          limite_consumo_descongelado: defrostDeadline,
          metodo_descongelamento: input.metodo_descongelamento,
          observacoes: input.observacoes?.trim() ? input.observacoes.trim() : null,
          created_at: existing?.created_at ?? nowIso,
          updated_at: nowIso,
        };

        set((state) => ({
          items: sortByExpiry([
            ...state.items.filter((item) => item.id !== nextItem.id),
            nextItem,
          ]),
          pendingUpsertIds: addUniqueId(state.pendingUpsertIds, nextItem.id),
          pendingDeleteIds: removeId(state.pendingDeleteIds, nextItem.id),
        }));

        const synced = await syncFreezerUpsert(nextItem);
        set((state) => ({
          lastSaveSynced: synced,
          pendingUpsertIds: synced
            ? removeId(state.pendingUpsertIds, nextItem.id)
            : addUniqueId(state.pendingUpsertIds, nextItem.id),
        }));
        return nextItem;
      },

      startDefrost: async (itemId) => {
        const target = get().items.find((item) => item.id === itemId);
        if (!target) return null;

        const nowIso = new Date().toISOString();
        const updated: FreezerItem = {
          ...target,
          status: "descongelando",
          data_inicio_descongelamento: nowIso,
          limite_consumo_descongelado: computeDefrostDeadlineIso(
            nowIso,
            target.dias_validade_descongelado,
          ),
          updated_at: nowIso,
        };

        set((state) => ({
          items: updateItemInStore(state.items, updated),
          pendingUpsertIds: addUniqueId(state.pendingUpsertIds, updated.id),
        }));
        const synced = await syncFreezerUpsert(updated);
        set((state) => ({
          lastSaveSynced: synced,
          pendingUpsertIds: synced
            ? removeId(state.pendingUpsertIds, updated.id)
            : state.pendingUpsertIds,
        }));
        return updated;
      },

      markReady: async (itemId) => {
        const target = get().items.find((item) => item.id === itemId);
        if (!target) return null;

        const nowIso = new Date().toISOString();
        const defrostStart = target.data_inicio_descongelamento ?? nowIso;
        const defrostDeadline =
          target.limite_consumo_descongelado ??
          computeDefrostDeadlineIso(defrostStart, target.dias_validade_descongelado);

        const updated: FreezerItem = {
          ...target,
          status: "pronto",
          data_inicio_descongelamento: defrostStart,
          limite_consumo_descongelado: defrostDeadline,
          updated_at: nowIso,
        };

        set((state) => ({
          items: updateItemInStore(state.items, updated),
          pendingUpsertIds: addUniqueId(state.pendingUpsertIds, updated.id),
        }));
        const synced = await syncFreezerUpsert(updated);
        set((state) => ({
          lastSaveSynced: synced,
          pendingUpsertIds: synced
            ? removeId(state.pendingUpsertIds, updated.id)
            : state.pendingUpsertIds,
        }));
        return updated;
      },

      consumePortion: async (itemId, portionsToConsume = 1) => {
        const target = get().items.find((item) => item.id === itemId);
        if (!target) return null;

        const portionsPerUnit = Math.max(1, target.porcoes_por_recipiente || 1);
        const currentPortions = getTotalAvailablePortions(target);
        const stepPortions = Math.max(0.001, portionsToConsume);
        const nextPortions = Math.max(0, currentPortions - stepPortions);
        const nextQty = nextPortions <= 0.001 ? 0 : roundQuantity(nextPortions / portionsPerUnit);
        const nextStatus: FreezerStatus = nextQty <= 0 ? "consumido" : target.status;

        const updated: FreezerItem = {
          ...target,
          quantidade: nextQty,
          status: nextStatus,
          updated_at: new Date().toISOString(),
        };

        set((state) => ({
          items: updateItemInStore(state.items, updated),
          pendingUpsertIds: addUniqueId(state.pendingUpsertIds, updated.id),
        }));
        const synced = await syncFreezerUpsert(updated);
        set((state) => ({
          lastSaveSynced: synced,
          pendingUpsertIds: synced
            ? removeId(state.pendingUpsertIds, updated.id)
            : state.pendingUpsertIds,
        }));
        return updated;
      },

      discardItem: async (itemId, options) => {
        const target = get().items.find((item) => item.id === itemId);
        if (!target) return null;

        const trimmedNote = options?.observacoes?.trim();
        const updated: FreezerItem = {
          ...target,
          status: "descartado",
          incident_id:
            options?.incidentId !== undefined ? options.incidentId : (target.incident_id ?? null),
          observacoes: trimmedNote ? trimmedNote : target.observacoes,
          updated_at: new Date().toISOString(),
        };

        set((state) => ({
          items: updateItemInStore(state.items, updated),
          pendingUpsertIds: addUniqueId(state.pendingUpsertIds, updated.id),
        }));
        const synced = await syncFreezerUpsert(updated);
        set((state) => ({
          lastSaveSynced: synced,
          pendingUpsertIds: synced
            ? removeId(state.pendingUpsertIds, updated.id)
            : state.pendingUpsertIds,
        }));
        return updated;
      },

      deleteItem: async (itemId) => {
        set((state) => ({
          items: state.items.filter((item) => item.id !== itemId),
          pendingUpsertIds: removeId(state.pendingUpsertIds, itemId),
          pendingDeleteIds: addUniqueId(state.pendingDeleteIds, itemId),
        }));
        const deleted = isNavigatorOnline() ? await deleteFreezerItemInSupabase(itemId) : false;
        if (deleted) {
          await removeOfflineMutationsByKey("freezer.upsertItem", `freezer:${itemId}`);
          await removeOfflineMutationsByKey("freezer.deleteItem", `freezer:${itemId}`);
          set((state) => ({
            pendingDeleteIds: removeId(state.pendingDeleteIds, itemId),
          }));
          useSyncStore.getState().markSynced();
        } else {
          await enqueueOfflineMutation({
            domain: "freezer",
            type: "freezer.deleteItem",
            entityKey: `freezer:${itemId}`,
            payload: { itemId },
          });
          if (!isNavigatorOnline()) {
            useSyncStore.getState().markOffline();
          }
        }
      },

      clearFreezer: () => {
        set({
          items: [],
          pendingUpsertIds: [],
          pendingDeleteIds: [],
          loading: false,
          lastSaveSynced: true,
        });
      },
    }),
    {
      name: "freezer-storage",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        items: state.items,
        pendingUpsertIds: state.pendingUpsertIds,
        pendingDeleteIds: state.pendingDeleteIds,
      }),
    },
  ),
);
