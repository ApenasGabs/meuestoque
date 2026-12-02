import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { type ItemRecord, type StockItemRecord, type StockLotRecord } from "../lib/webData";
import { extractProductParts } from "../services/brandDictionaryService";
import {
  deletePriceAlarmInSupabase,
  findBestPriceForAlarm,
  formatPriceAlarmNotificationMessage,
  loadPriceAlarmsFromSupabase,
  normalizeAlarmName,
  sendNativePriceNotification,
  shouldDispatchAlarmNotification,
  upsertPriceAlarmInSupabase,
  type PriceAlarm,
  type PriceAlarmInput,
  type PriceAlarmNotification,
  type PriceAlarmSourceType,
} from "../services/priceAlarmService";
import type { StorePriceRecord } from "../services/priceHistoryService";
import {
  resolveTendaBranchByCep,
  type TendaBranchInfo,
  type TendaItemQuote,
} from "../services/tendaService";

export interface DraftAlarmContext {
  sourceType: PriceAlarmSourceType;
  sourceItemId?: string | null;
  itemName: string;
  currentPrice?: number | null;
}

export interface CheckAlarmsParams {
  groupId: string;
  listItems?: ItemRecord[];
  stockItems?: StockItemRecord[];
  forceMarketCheck?: boolean;
}

interface PriceAlarmState {
  alarms: PriceAlarm[];
  notifications: PriceAlarmNotification[];
  drawerOpen: boolean;
  draftContext: DraftAlarmContext | null;
  checking: boolean;
  lastCheckedAt: string | null;
  tendaCep: string;
  includeTendaCheck: boolean;
  activeToastMessage: string | null;
  openDrawer: (draft?: DraftAlarmContext | null) => void;
  closeDrawer: () => void;
  clearDraftContext: () => void;
  dismissToast: () => void;
  setTendaCep: (cep: string) => void;
  setIncludeTendaCheck: (enabled: boolean) => void;
  loadAlarms: (groupId: string) => Promise<void>;
  upsertAlarm: (input: PriceAlarmInput) => Promise<PriceAlarm>;
  toggleAlarmActive: (alarmId: string) => Promise<void>;
  deleteAlarm: (alarmId: string) => Promise<void>;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: (groupId?: string | null) => void;
  clearNotifications: (groupId?: string | null) => void;
  checkAlarms: (params: CheckAlarmsParams) => Promise<PriceAlarmNotification[]>;
  resetStore: () => void;
}

const DEFAULT_TENDA_CEP = "13064-789";
const MAX_NOTIFICATIONS = 50;

const createUuid = (): string => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const segment = (len: number): string =>
    Array.from({ length: len }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  return `${segment(8)}-${segment(4)}-4${segment(3)}-a${segment(3)}-${segment(12)}`;
};

const mergeAlarms = (localAlarms: PriceAlarm[], remoteAlarms: PriceAlarm[], groupId: string): PriceAlarm[] => {
  const otherGroups = localAlarms.filter((alarm) => alarm.groupId !== groupId);
  const remoteIds = new Set(remoteAlarms.map((alarm) => alarm.id));
  const localOnlyForGroup = localAlarms.filter(
    (alarm) => alarm.groupId === groupId && !remoteIds.has(alarm.id),
  );
  return [...remoteAlarms, ...localOnlyForGroup, ...otherGroups].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
};

export const usePriceAlarmStore = create<PriceAlarmState>()(
  persist(
    (set, get) => ({
      alarms: [],
      notifications: [],
      drawerOpen: false,
      draftContext: null,
      checking: false,
      lastCheckedAt: null,
      tendaCep: DEFAULT_TENDA_CEP,
      includeTendaCheck: true,
      activeToastMessage: null,

      openDrawer: (draft = null) => set({ drawerOpen: true, draftContext: draft }),
      closeDrawer: () => set({ drawerOpen: false, draftContext: null }),
      clearDraftContext: () => set({ draftContext: null }),
      dismissToast: () => set({ activeToastMessage: null }),
      setTendaCep: (cep) => set({ tendaCep: cep }),
      setIncludeTendaCheck: (enabled) => set({ includeTendaCheck: enabled }),

      loadAlarms: async (groupId) => {
        if (!groupId) return;
        const remote = await loadPriceAlarmsFromSupabase(groupId);
        if (!remote) return;

        set((state) => ({
          alarms: mergeAlarms(state.alarms, remote, groupId),
        }));
      },

      upsertAlarm: async (input) => {
        const trimmedName = input.itemName.trim();
        if (!trimmedName) {
          throw new Error("Informe o nome do item para configurar o alarme.");
        }
        if (!Number.isFinite(input.targetPrice) || input.targetPrice <= 0) {
          throw new Error("Informe um limite de preço válido maior que zero.");
        }

        const nowIso = new Date().toISOString();
        const parts = extractProductParts(trimmedName);
        const baseProduct = parts.baseProduct || trimmedName;
        const normalizedTarget = Math.round(input.targetPrice * 100) / 100;

        const currentAlarms = get().alarms;
        const existing = input.id
          ? currentAlarms.find((a) => a.id === input.id)
          : input.sourceItemId
            ? currentAlarms.find(
                (a) =>
                  a.groupId === input.groupId &&
                  a.sourceType === input.sourceType &&
                  a.sourceItemId === input.sourceItemId,
              )
            : currentAlarms.find(
                (a) =>
                  a.groupId === input.groupId &&
                  normalizeAlarmName(a.itemName) === normalizeAlarmName(trimmedName),
              );

        const nextAlarm: PriceAlarm = existing
          ? {
              ...existing,
              itemName: trimmedName,
              baseProduct,
              sourceType: input.sourceType,
              sourceItemId: input.sourceItemId ?? existing.sourceItemId,
              targetPrice: normalizedTarget,
              active: input.active ?? existing.active,
              // Reset notification state if target price changed so user can be notified for new limit
              lastNotifiedPrice:
                existing.targetPrice !== normalizedTarget ? null : existing.lastNotifiedPrice,
              lastNotifiedAt:
                existing.targetPrice !== normalizedTarget ? null : existing.lastNotifiedAt,
              updatedAt: nowIso,
            }
          : {
              id: createUuid(),
              groupId: input.groupId,
              createdBy: input.createdBy ?? null,
              sourceType: input.sourceType,
              sourceItemId: input.sourceItemId ?? null,
              itemName: trimmedName,
              baseProduct,
              targetPrice: normalizedTarget,
              active: input.active ?? true,
              lastCheckedPrice: null,
              lastCheckedSource: null,
              lastCheckedAt: null,
              lastNotifiedPrice: null,
              lastNotifiedAt: null,
              createdAt: nowIso,
              updatedAt: nowIso,
            };

        set((state) => ({
          alarms: [nextAlarm, ...state.alarms.filter((a) => a.id !== nextAlarm.id)],
        }));

        void upsertPriceAlarmInSupabase(nextAlarm);
        return nextAlarm;
      },

      toggleAlarmActive: async (alarmId) => {
        const target = get().alarms.find((a) => a.id === alarmId);
        if (!target) return;

        const updated: PriceAlarm = {
          ...target,
          active: !target.active,
          updatedAt: new Date().toISOString(),
        };

        set((state) => ({
          alarms: state.alarms.map((a) => (a.id === alarmId ? updated : a)),
        }));

        void upsertPriceAlarmInSupabase(updated);
      },

      deleteAlarm: async (alarmId) => {
        set((state) => ({
          alarms: state.alarms.filter((a) => a.id !== alarmId),
          notifications: state.notifications.filter((n) => n.alarmId !== alarmId),
        }));

        void deletePriceAlarmInSupabase(alarmId);
      },

      markNotificationRead: (notificationId) => {
        set((state) => ({
          notifications: state.notifications.map((n) =>
            n.id === notificationId ? { ...n, read: true } : n,
          ),
        }));
      },

      markAllNotificationsRead: (groupId) => {
        set((state) => ({
          notifications: state.notifications.map((n) =>
            !groupId || n.groupId === groupId ? { ...n, read: true } : n,
          ),
        }));
      },

      clearNotifications: (groupId) => {
        set((state) => ({
          notifications: groupId
            ? state.notifications.filter((n) => n.groupId !== groupId)
            : [],
        }));
      },

      checkAlarms: async ({
        groupId,
        listItems = [],
        stockItems = [],
        forceMarketCheck = false,
      }) => {
        if (!groupId || get().checking) {
          return [];
        }

        const activeAlarms = get().alarms.filter(
          (alarm) => alarm.groupId === groupId && alarm.active,
        );

        if (activeAlarms.length === 0) {
          return [];
        }

        set({ checking: true });

        try {
          let tendaBranch: TendaBranchInfo | null = null;
          const { includeTendaCheck, tendaCep } = get();
          const cleanCep = tendaCep.replace(/\D/g, "");

          if (includeTendaCheck && cleanCep.length === 8) {
            try {
              tendaBranch = await resolveTendaBranchByCep(cleanCep, undefined, forceMarketCheck);
            } catch {
              tendaBranch = null;
            }
          }

          const historyCache = new Map<string, StorePriceRecord[]>();
          const lotsCache = new Map<string, StockLotRecord[]>();
          const marketQuoteCache = new Map<string, TendaItemQuote>();

          const nowIso = new Date().toISOString();
          const nowMs = Date.now();
          const updatedAlarmsMap = new Map<string, PriceAlarm>();
          const newNotifications: PriceAlarmNotification[] = [];

          for (const alarm of activeAlarms) {
            const candidate = await findBestPriceForAlarm(alarm, {
              listItems,
              stockItems,
              tendaBranch,
              bypassMarketCache: forceMarketCheck,
              historyCache,
              lotsCache,
              marketQuoteCache,
            });

            if (!candidate) {
              updatedAlarmsMap.set(alarm.id, {
                ...alarm,
                lastCheckedAt: nowIso,
              });
              continue;
            }

            const shouldNotify = shouldDispatchAlarmNotification(alarm, candidate.price, nowMs);

            const updatedAlarm: PriceAlarm = {
              ...alarm,
              lastCheckedPrice: candidate.price,
              lastCheckedSource: candidate.source,
              lastCheckedAt: nowIso,
              lastNotifiedPrice: shouldNotify ? candidate.price : alarm.lastNotifiedPrice,
              lastNotifiedAt: shouldNotify ? nowIso : alarm.lastNotifiedAt,
              updatedAt: nowIso,
            };

            updatedAlarmsMap.set(alarm.id, updatedAlarm);

            if (shouldNotify) {
              const notification: PriceAlarmNotification = {
                id: createUuid(),
                alarmId: alarm.id,
                groupId: alarm.groupId,
                itemName: alarm.itemName,
                currentPrice: candidate.price,
                targetPrice: alarm.targetPrice,
                source: candidate.source,
                triggeredAt: nowIso,
                read: false,
              };
              newNotifications.push(notification);

              sendNativePriceNotification({
                alarmId: alarm.id,
                itemName: alarm.itemName,
                currentPrice: candidate.price,
                targetPrice: alarm.targetPrice,
                source: candidate.source,
              });
            }
          }

          set((state) => {
            const nextAlarms = state.alarms.map((alarm) => updatedAlarmsMap.get(alarm.id) ?? alarm);
            const nextNotifications =
              newNotifications.length > 0
                ? [...newNotifications, ...state.notifications].slice(0, MAX_NOTIFICATIONS)
                : state.notifications;

            let nextToast = state.activeToastMessage;
            if (newNotifications.length === 1) {
              const first = newNotifications[0];
              nextToast = `Alarme de preço: ${formatPriceAlarmNotificationMessage({
                itemName: first.itemName,
                currentPrice: first.currentPrice,
                targetPrice: first.targetPrice,
                source: first.source,
              })}`;
            } else if (newNotifications.length > 1) {
              const summaryList = newNotifications
                .map((n) =>
                  formatPriceAlarmNotificationMessage({
                    itemName: n.itemName,
                    currentPrice: n.currentPrice,
                    targetPrice: n.targetPrice,
                  }),
                )
                .join(" | ");
              nextToast = `${newNotifications.length} alarmes de preço atingidos: ${summaryList}`;
            }

            return {
              alarms: nextAlarms,
              notifications: nextNotifications,
              lastCheckedAt: nowIso,
              activeToastMessage: nextToast,
            };
          });

          for (const updatedAlarm of updatedAlarmsMap.values()) {
            if (updatedAlarm.lastCheckedPrice !== null) {
              void upsertPriceAlarmInSupabase(updatedAlarm);
            }
          }

          return newNotifications;
        } finally {
          set({ checking: false });
        }
      },

      resetStore: () =>
        set({
          alarms: [],
          notifications: [],
          drawerOpen: false,
          draftContext: null,
          checking: false,
          lastCheckedAt: null,
          activeToastMessage: null,
        }),
    }),
    {
      name: "price-alarm-store-web",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        alarms: state.alarms,
        notifications: state.notifications,
        tendaCep: state.tendaCep,
        includeTendaCheck: state.includeTendaCheck,
        lastCheckedAt: state.lastCheckedAt,
      }),
    },
  ),
);
