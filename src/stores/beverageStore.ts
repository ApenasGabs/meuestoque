import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  computeOpenDeadlineIso,
  DEFAULT_BEVERAGE_DOSE_ML,
  type BeverageConsumptionPlan,
  type BeverageItem,
  type BeverageItemInput,
  type BeverageStatus,
  type BeverageThermalState,
} from "../domain/beverageRules";
import {
  enqueueOfflineMutation,
  isNavigatorOnline,
  removeOfflineMutationsByKey,
} from "../lib/offlineQueue";
import {
  buildConsumedBeverageItem,
  buildOpenedBeverageItem,
  buildThermalUpdatedBeverageItem,
  deleteBeverageItemInSupabase,
  loadBeverageItemsFromSupabase,
  upsertBeverageItemInSupabase,
} from "../services/beverageService";
import { useSyncStore } from "./syncStore";

interface BeverageState {
  items: BeverageItem[];
  pendingUpsertIds: string[];
  pendingDeleteIds: string[];
  loading: boolean;
  error: string | null;
  lastSaveSynced: boolean;
  fetchItems: (groupId: string) => Promise<void>;
  saveItem: (
    input: BeverageItemInput,
    groupId: string,
    createdBy?: string | null,
  ) => Promise<BeverageItem>;
  openBeverage: (itemId: string) => Promise<BeverageItem | null>;
  consumeBeverage: (
    itemId: string,
    requestedVolumeMl?: number,
  ) => Promise<{ item: BeverageItem; plan: BeverageConsumptionPlan } | null>;
  consumeUnit: (
    itemId: string,
    units?: number,
  ) => Promise<{ item: BeverageItem; plan: BeverageConsumptionPlan } | null>;
  setThermalState: (
    itemId: string,
    estadoTermico: BeverageThermalState,
  ) => Promise<BeverageItem | null>;
  discardItem: (itemId: string, observacoes?: string | null) => Promise<BeverageItem | null>;
  deleteItem: (itemId: string) => Promise<void>;
  clearBeverages: () => void;
}

const createUuid = (): string => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const segment = (len: number): string =>
    Array.from({ length: len }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  return `${segment(8)}-${segment(4)}-4${segment(3)}-a${segment(3)}-${segment(12)}`;
};

const sortBeverages = (items: BeverageItem[]): BeverageItem[] => {
  return [...items].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
};

const updateItemInStore = (items: BeverageItem[], updated: BeverageItem): BeverageItem[] => {
  return sortBeverages(items.map((item) => (item.id === updated.id ? updated : item)));
};

const addUniqueId = (ids: string[], id: string): string[] => {
  return ids.includes(id) ? ids : [...ids, id];
};

const removeId = (ids: string[], id: string): string[] => {
  return ids.filter((entry) => entry !== id);
};

const syncBeverageUpsert = async (item: BeverageItem): Promise<boolean> => {
  const synced = isNavigatorOnline() ? await upsertBeverageItemInSupabase(item) : false;
  if (synced) {
    await removeOfflineMutationsByKey("beverage.upsertItem", `beverage:${item.id}`);
    useSyncStore.getState().markSynced();
  } else {
    await enqueueOfflineMutation({
      domain: "beverage",
      type: "beverage.upsertItem",
      entityKey: `beverage:${item.id}`,
      payload: { item },
      updatedAt: item.updated_at,
    });
    if (!isNavigatorOnline()) {
      useSyncStore.getState().markOffline();
    }
  }
  return synced;
};

export const useBeverageStore = create<BeverageState>()(
  persist(
    (set, get) => ({
      items: [],
      pendingUpsertIds: [],
      pendingDeleteIds: [],
      loading: false,
      error: null,
      lastSaveSynced: true,

      fetchItems: async (groupId) => {
        if (!groupId) return;
        set({ loading: true, error: null });
        try {
          const pendingDeletes = [...get().pendingDeleteIds];
          for (const deleteId of pendingDeletes) {
            const deletedRemotely = isNavigatorOnline()
              ? await deleteBeverageItemInSupabase(deleteId)
              : false;
            if (deletedRemotely) {
              await removeOfflineMutationsByKey("beverage.deleteItem", `beverage:${deleteId}`);
              set((state) => ({
                pendingDeleteIds: removeId(state.pendingDeleteIds, deleteId),
              }));
            }
          }

          const pendingUpserts = [...get().pendingUpsertIds];
          for (const upsertId of pendingUpserts) {
            const localCandidate = get().items.find(
              (item) => item.id === upsertId && item.group_id === groupId,
            );
            if (!localCandidate) continue;
            const synced = isNavigatorOnline()
              ? await upsertBeverageItemInSupabase(localCandidate)
              : false;
            if (synced) {
              await removeOfflineMutationsByKey("beverage.upsertItem", `beverage:${upsertId}`);
              set((state) => ({
                pendingUpsertIds: removeId(state.pendingUpsertIds, upsertId),
              }));
            }
          }

          const remote = isNavigatorOnline()
            ? await loadBeverageItemsFromSupabase(groupId)
            : null;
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
                items: sortBeverages([...remoteFiltered, ...pendingLocalForGroup, ...otherGroups]),
              };
            });
          }
        } catch (err) {
          set({
            error:
              err instanceof Error
                ? err.message
                : "Não foi possível carregar as bebidas da Adega.",
          });
        } finally {
          set({ loading: false });
        }
      },

      saveItem: async (input, groupId, createdBy = null) => {
        if (!groupId) {
          throw new Error("Selecione um grupo antes de salvar na Adega.");
        }

        const trimmedName = input.nome.trim();
        if (!trimmedName) {
          throw new Error("Informe o nome da bebida.");
        }
        if (!Number.isFinite(input.quantidade) || input.quantidade < 0) {
          throw new Error("Informe uma quantidade válida (maior ou igual a zero).");
        }
        if (!Number.isFinite(input.volume_ml) || input.volume_ml <= 0) {
          throw new Error("Informe um volume por unidade válido em ml.");
        }
        if (!Number.isFinite(input.dose_padrao_ml) || input.dose_padrao_ml <= 0) {
          throw new Error("Informe uma dose padrão válida em ml.");
        }

        const parsedAbv =
          input.classificacao === "alcoolica" &&
          input.teor_alcoolico !== null &&
          Number.isFinite(input.teor_alcoolico)
            ? Math.round(input.teor_alcoolico * 100) / 100
            : null;

        if (parsedAbv !== null && (parsedAbv < 0 || parsedAbv > 100)) {
          throw new Error("O teor alcoólico (% ABV) deve estar entre 0 e 100.");
        }

        const nowIso = new Date().toISOString();
        const existing = input.id ? get().items.find((item) => item.id === input.id) : undefined;
        const safeVolume = Math.max(1, Math.round(input.volume_ml));
        const safeQuantity = Math.max(0, Math.round(input.quantidade));
        const safeDose = Math.max(1, Math.round(input.dose_padrao_ml || DEFAULT_BEVERAGE_DOSE_ML));

        const nextStatus: BeverageStatus =
          safeQuantity === 0
            ? input.status === "descartada"
              ? "descartada"
              : "consumida"
            : (input.status ?? existing?.status ?? "fechada");

        const rawRemaining =
          input.volume_restante_ml !== undefined
            ? input.volume_restante_ml
            : existing
              ? existing.volume_restante_ml
              : safeVolume;

        const nextRemaining =
          safeQuantity === 0
            ? 0
            : nextStatus === "fechada"
              ? safeVolume
              : Math.max(0, Math.min(safeVolume, Math.round(rawRemaining)));

        const nextOpenDays =
          input.dias_validade_aberta !== null && Number.isFinite(input.dias_validade_aberta)
            ? Math.max(0, Math.round(input.dias_validade_aberta))
            : null;

        let nextDataAbertura = existing?.data_abertura ?? null;
        let nextLimiteAberta = existing?.limite_consumo_aberta ?? null;

        if (nextStatus === "aberta") {
          if (!nextDataAbertura) {
            nextDataAbertura = nowIso;
          }
          nextLimiteAberta = computeOpenDeadlineIso(nextDataAbertura, nextOpenDays);
        } else if (nextStatus === "fechada") {
          nextDataAbertura = null;
          nextLimiteAberta = null;
        }

        const nextItem: BeverageItem = {
          id: existing?.id ?? input.id ?? createUuid(),
          group_id: existing?.group_id ?? groupId,
          created_by: existing?.created_by ?? createdBy,
          nome: trimmedName,
          marca: input.marca?.trim() ? input.marca.trim() : null,
          classificacao: input.classificacao,
          tipo_bebida: input.tipo_bebida,
          teor_alcoolico: parsedAbv,
          quantidade: safeQuantity,
          volume_ml: safeVolume,
          volume_restante_ml: nextRemaining,
          dose_padrao_ml: safeDose,
          tipo_embalagem: input.tipo_embalagem,
          local_armazenamento: input.local_armazenamento,
          estado_termico: input.estado_termico,
          status: nextStatus,
          data_validade: input.validade_nao_aplica ? null : input.data_validade || null,
          validade_nao_aplica: Boolean(input.validade_nao_aplica),
          data_abertura: nextDataAbertura,
          dias_validade_aberta: nextOpenDays,
          limite_consumo_aberta: nextLimiteAberta,
          tags: input.tags,
          observacoes: input.observacoes?.trim() ? input.observacoes.trim() : null,
          created_at: existing?.created_at ?? nowIso,
          updated_at: nowIso,
        };

        set((state) => ({
          items: sortBeverages([
            ...state.items.filter((item) => item.id !== nextItem.id),
            nextItem,
          ]),
          pendingUpsertIds: addUniqueId(state.pendingUpsertIds, nextItem.id),
          pendingDeleteIds: removeId(state.pendingDeleteIds, nextItem.id),
        }));

        const synced = await syncBeverageUpsert(nextItem);
        set((state) => ({
          lastSaveSynced: synced,
          pendingUpsertIds: synced
            ? removeId(state.pendingUpsertIds, nextItem.id)
            : addUniqueId(state.pendingUpsertIds, nextItem.id),
        }));
        return nextItem;
      },

      openBeverage: async (itemId) => {
        const target = get().items.find((item) => item.id === itemId);
        if (!target) return null;

        const updated = buildOpenedBeverageItem(target);

        set((state) => ({
          items: updateItemInStore(state.items, updated),
          pendingUpsertIds: addUniqueId(state.pendingUpsertIds, updated.id),
        }));

        const synced = await syncBeverageUpsert(updated);
        set((state) => ({
          lastSaveSynced: synced,
          pendingUpsertIds: synced
            ? removeId(state.pendingUpsertIds, updated.id)
            : state.pendingUpsertIds,
        }));
        return updated;
      },

      consumeBeverage: async (itemId, requestedVolumeMl) => {
        const target = get().items.find((item) => item.id === itemId);
        if (!target) return null;

        const volumeToConsume = requestedVolumeMl ?? target.dose_padrao_ml;
        const { item: updated, plan } = buildConsumedBeverageItem(target, volumeToConsume);

        set((state) => ({
          items: updateItemInStore(state.items, updated),
          pendingUpsertIds: addUniqueId(state.pendingUpsertIds, updated.id),
        }));

        const synced = await syncBeverageUpsert(updated);
        set((state) => ({
          lastSaveSynced: synced,
          pendingUpsertIds: synced
            ? removeId(state.pendingUpsertIds, updated.id)
            : state.pendingUpsertIds,
        }));
        return { item: updated, plan };
      },

      consumeUnit: async (itemId, units = 1) => {
        const target = get().items.find((item) => item.id === itemId);
        if (!target) return null;

        const safeUnits = Math.max(1, Math.round(units));
        return get().consumeBeverage(itemId, safeUnits * target.volume_ml);
      },

      setThermalState: async (itemId, estadoTermico) => {
        const target = get().items.find((item) => item.id === itemId);
        if (!target) return null;

        const updated = buildThermalUpdatedBeverageItem(target, estadoTermico);

        set((state) => ({
          items: updateItemInStore(state.items, updated),
          pendingUpsertIds: addUniqueId(state.pendingUpsertIds, updated.id),
        }));

        const synced = await syncBeverageUpsert(updated);
        set((state) => ({
          lastSaveSynced: synced,
          pendingUpsertIds: synced
            ? removeId(state.pendingUpsertIds, updated.id)
            : state.pendingUpsertIds,
        }));
        return updated;
      },

      discardItem: async (itemId, observacoes) => {
        const target = get().items.find((item) => item.id === itemId);
        if (!target) return null;

        const trimmedNote = observacoes?.trim();
        const updated: BeverageItem = {
          ...target,
          status: "descartada",
          quantidade: 0,
          volume_restante_ml: 0,
          observacoes: trimmedNote ? trimmedNote : target.observacoes,
          updated_at: new Date().toISOString(),
        };

        set((state) => ({
          items: updateItemInStore(state.items, updated),
          pendingUpsertIds: addUniqueId(state.pendingUpsertIds, updated.id),
        }));

        const synced = await syncBeverageUpsert(updated);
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

        const deleted = isNavigatorOnline() ? await deleteBeverageItemInSupabase(itemId) : false;
        if (deleted) {
          await removeOfflineMutationsByKey("beverage.upsertItem", `beverage:${itemId}`);
          await removeOfflineMutationsByKey("beverage.deleteItem", `beverage:${itemId}`);
          set((state) => ({
            pendingDeleteIds: removeId(state.pendingDeleteIds, itemId),
          }));
          useSyncStore.getState().markSynced();
        } else {
          await enqueueOfflineMutation({
            domain: "beverage",
            type: "beverage.deleteItem",
            entityKey: `beverage:${itemId}`,
            payload: { itemId },
          });
          if (!isNavigatorOnline()) {
            useSyncStore.getState().markOffline();
          }
        }
      },

      clearBeverages: () => {
        set({
          items: [],
          pendingUpsertIds: [],
          pendingDeleteIds: [],
          loading: false,
          error: null,
          lastSaveSynced: true,
        });
      },
    }),
    {
      name: "beverage-storage",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        items: state.items,
        pendingUpsertIds: state.pendingUpsertIds,
        pendingDeleteIds: state.pendingDeleteIds,
      }),
    },
  ),
);
