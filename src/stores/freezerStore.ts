import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  computeDefrostDeadlineIso,
  type FreezerItem,
  type FreezerItemInput,
  type FreezerStatus,
} from "../domain/freezerRules";
import {
  deleteFreezerItemInSupabase,
  loadFreezerItemsFromSupabase,
  upsertFreezerItemInSupabase,
} from "../services/freezerService";

interface FreezerState {
  items: FreezerItem[];
  loading: boolean;
  fetchItems: (groupId: string) => Promise<void>;
  saveItem: (
    input: FreezerItemInput,
    groupId: string,
    createdBy?: string | null,
  ) => Promise<FreezerItem>;
  startDefrost: (itemId: string) => Promise<FreezerItem | null>;
  markReady: (itemId: string) => Promise<FreezerItem | null>;
  consumePortion: (itemId: string, amount?: number) => Promise<FreezerItem | null>;
  discardItem: (itemId: string) => Promise<FreezerItem | null>;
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

export const useFreezerStore = create<FreezerState>()(
  persist(
    (set, get) => ({
      items: [],
      loading: false,

      fetchItems: async (groupId) => {
        if (!groupId) return;
        set({ loading: true });
        try {
          const remote = await loadFreezerItemsFromSupabase(groupId);
          if (remote !== null) {
            set((state) => {
              const otherGroups = state.items.filter((item) => item.group_id !== groupId);
              return { items: sortByExpiry([...remote, ...otherGroups]) };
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

        set((state) => {
          const withoutCurrent = state.items.filter((item) => item.id !== nextItem.id);
          return { items: sortByExpiry([...withoutCurrent, nextItem]) };
        });

        await upsertFreezerItemInSupabase(nextItem);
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

        set((state) => ({ items: updateItemInStore(state.items, updated) }));
        await upsertFreezerItemInSupabase(updated);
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

        set((state) => ({ items: updateItemInStore(state.items, updated) }));
        await upsertFreezerItemInSupabase(updated);
        return updated;
      },

      consumePortion: async (itemId, amount = 1) => {
        const target = get().items.find((item) => item.id === itemId);
        if (!target) return null;

        const step = Math.max(0.001, amount);
        const nextQty = roundQuantity(target.quantidade - step);
        const nextStatus: FreezerStatus = nextQty <= 0 ? "consumido" : target.status;

        const updated: FreezerItem = {
          ...target,
          quantidade: nextQty,
          status: nextStatus,
          updated_at: new Date().toISOString(),
        };

        set((state) => ({ items: updateItemInStore(state.items, updated) }));
        await upsertFreezerItemInSupabase(updated);
        return updated;
      },

      discardItem: async (itemId) => {
        const target = get().items.find((item) => item.id === itemId);
        if (!target) return null;

        const updated: FreezerItem = {
          ...target,
          status: "descartado",
          updated_at: new Date().toISOString(),
        };

        set((state) => ({ items: updateItemInStore(state.items, updated) }));
        await upsertFreezerItemInSupabase(updated);
        return updated;
      },

      deleteItem: async (itemId) => {
        set((state) => ({
          items: state.items.filter((item) => item.id !== itemId),
        }));
        await deleteFreezerItemInSupabase(itemId);
      },

      clearFreezer: () => {
        set({ items: [], loading: false });
      },
    }),
    {
      name: "freezer-storage",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        items: state.items,
      }),
    },
  ),
);
