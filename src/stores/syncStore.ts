import { create } from "zustand";
import { executeOfflineMutation } from "../lib/offlineExecutor";
import {
  getOfflineMutations,
  getOfflineQueueCount,
  isNavigatorOnline,
  replayOfflineQueue,
  subscribeOfflineQueue,
  type OfflineDomain,
  type OfflineMutationExecutor,
  type ReplayOfflineQueueResult,
  type SyncStatus,
} from "../lib/offlineQueue";

type DomainSyncCallback = () => void | Promise<void>;

const domainListeners = new Map<OfflineDomain, Set<DomainSyncCallback>>();

let customExecutorOverride: OfflineMutationExecutor | null = null;

/**
 * Permite substituir o executor de replay em testes unitários.
 *
 * @param executor - Executor customizado ou null para restaurar padrão
 */
export const setOfflineSyncExecutorForTests = (
  executor: OfflineMutationExecutor | null,
): void => {
  customExecutorOverride = executor;
};

const notifyDomainSynced = async (domains: OfflineDomain[]): Promise<void> => {
  const uniqueDomains = Array.from(new Set(domains));
  for (const domain of uniqueDomains) {
    const callbacks = domainListeners.get(domain);
    if (!callbacks) continue;
    for (const cb of callbacks) {
      try {
        await cb();
      } catch (err) {
        console.warn(`[syncStore] Falha ao atualizar domínio ${domain} após replay:`, err);
      }
    }
  }
};

export interface SyncStoreState {
  status: SyncStatus;
  pendingCount: number;
  isOnline: boolean;
  bannerDismissed: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  refreshQueueCount: () => Promise<void>;
  syncNow: () => Promise<ReplayOfflineQueueResult>;
  initSyncListeners: () => () => void;
  dismissOfflineBanner: () => void;
  markOffline: () => void;
  markSynced: () => void;
  markError: (message: string) => void;
  registerDomainSyncListener: (
    domain: OfflineDomain,
    callback: DomainSyncCallback,
  ) => () => void;
  resetSyncState: () => void;
}

const computeIdleStatus = (
  isOnline: boolean,
  pendingCount: number,
  lastError: string | null,
): SyncStatus => {
  if (!isOnline) return "offline";
  if (lastError) return "error";
  if (pendingCount > 0) return "syncing";
  return "synced";
};

export const useSyncStore = create<SyncStoreState>((set, get) => ({
  status: isNavigatorOnline() ? "synced" : "offline",
  pendingCount: 0,
  isOnline: isNavigatorOnline(),
  bannerDismissed: false,
  lastSyncedAt: null,
  lastError: null,

  refreshQueueCount: async () => {
    const count = await getOfflineQueueCount();
    const online = isNavigatorOnline();
    set((state) => ({
      pendingCount: count,
      isOnline: online,
      bannerDismissed: online || count === 0 ? false : state.bannerDismissed,
      status:
        state.status === "syncing"
          ? "syncing"
          : !online
            ? "offline"
            : count === 0
              ? state.lastError && state.status === "error"
                ? "error"
                : "synced"
              : state.status === "error"
                ? "error"
                : state.status,
    }));
  },

  syncNow: async () => {
    const online = isNavigatorOnline();
    const initialQueue = await getOfflineMutations();
    const affectedDomains = initialQueue.map((item) => item.domain);

    if (!online) {
      set({
        isOnline: false,
        status: "offline",
        pendingCount: initialQueue.length,
      });
      return {
        status: "offline",
        processed: 0,
        succeeded: 0,
        failed: 0,
        remaining: initialQueue.length,
        lastError: null,
      };
    }

    if (initialQueue.length === 0) {
      set({
        isOnline: true,
        bannerDismissed: false,
        status: "synced",
        pendingCount: 0,
        lastError: null,
      });
      return {
        status: "synced",
        processed: 0,
        succeeded: 0,
        failed: 0,
        remaining: 0,
        lastError: null,
      };
    }

    set({
      isOnline: true,
      bannerDismissed: false,
      status: "syncing",
      pendingCount: initialQueue.length,
      lastError: null,
    });

    const executor = customExecutorOverride ?? executeOfflineMutation;
    const result = await replayOfflineQueue(executor);
    const currentOnline = isNavigatorOnline();

    if (result.status === "synced") {
      set({
        isOnline: currentOnline,
        status: currentOnline ? "synced" : "offline",
        pendingCount: result.remaining,
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      });
      if (result.succeeded > 0) {
        await notifyDomainSynced(affectedDomains);
      }
    } else if (result.status === "offline") {
      set({
        isOnline: false,
        status: "offline",
        pendingCount: result.remaining,
        lastError: null,
      });
      if (result.succeeded > 0) {
        await notifyDomainSynced(affectedDomains);
      }
    } else {
      set({
        isOnline: currentOnline,
        status: currentOnline ? "error" : "offline",
        pendingCount: result.remaining,
        lastError: result.lastError ?? "Erro ao sincronizar alterações pendentes.",
      });
      if (result.succeeded > 0) {
        await notifyDomainSynced(affectedDomains);
      }
    }

    return result;
  },

  initSyncListeners: () => {
    const unsubscribeQueue = subscribeOfflineQueue((count) => {
      const online = isNavigatorOnline();
      set((state) => ({
        pendingCount: count,
        isOnline: online,
        bannerDismissed: online || count === 0 ? false : state.bannerDismissed,
        status:
          state.status === "syncing"
            ? "syncing"
            : !online
              ? "offline"
              : count === 0 && !state.lastError
                ? "synced"
                : state.status,
      }));
    });

    const handleOnline = (): void => {
      set({ isOnline: true, bannerDismissed: false, lastError: null });
      void get().syncNow();
    };

    const handleOffline = (): void => {
      set({ isOnline: false, status: "offline" });
    };

    const handleVisibilityOrFocus = (): void => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }
      const current = get();
      if (current.status === "offline" && current.pendingCount > 0 && isNavigatorOnline()) {
        void current.syncNow();
      }
    };

    const reconnectProbeTimer =
      typeof window !== "undefined"
        ? window.setInterval(() => {
            const current = get();
            if (current.status === "offline" && current.pendingCount > 0 && isNavigatorOnline()) {
              void current.syncNow();
            }
          }, 2000)
        : null;

    if (typeof window !== "undefined") {
      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);
      window.addEventListener("focus", handleVisibilityOrFocus);
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", handleVisibilityOrFocus);
      }
    }

    void (async () => {
      const count = await getOfflineQueueCount();
      const online = isNavigatorOnline();
      set({
        pendingCount: count,
        isOnline: online,
        status: online ? (count > 0 ? "syncing" : "synced") : "offline",
      });
      if (online && count > 0) {
        await get().syncNow();
      }
    })();

    return () => {
      unsubscribeQueue();
      if (reconnectProbeTimer !== null && typeof window !== "undefined") {
        window.clearInterval(reconnectProbeTimer);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
        window.removeEventListener("focus", handleVisibilityOrFocus);
        if (typeof document !== "undefined") {
          document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
        }
      }
    };
  },

  dismissOfflineBanner: () => {
    set({ bannerDismissed: true });
  },

  markOffline: () => {
    set({ isOnline: false, status: "offline" });
  },

  markSynced: () => {
    const online = isNavigatorOnline();
    set((state) => ({
      isOnline: online,
      bannerDismissed: online || state.pendingCount === 0 ? false : state.bannerDismissed,
      status: online
        ? computeIdleStatus(online, state.pendingCount, null)
        : "offline",
      lastSyncedAt: new Date().toISOString(),
      lastError: null,
    }));
  },

  markError: (message) => {
    const online = isNavigatorOnline();
    set({
      isOnline: online,
      status: online ? "error" : "offline",
      lastError: message,
    });
  },

  registerDomainSyncListener: (domain, callback) => {
    const existing = domainListeners.get(domain) ?? new Set<DomainSyncCallback>();
    existing.add(callback);
    domainListeners.set(domain, existing);

    return () => {
      const current = domainListeners.get(domain);
      if (!current) return;
      current.delete(callback);
      if (current.size === 0) {
        domainListeners.delete(domain);
      }
    };
  },

  resetSyncState: () => {
    set({
      status: isNavigatorOnline() ? "synced" : "offline",
      pendingCount: 0,
      isOnline: isNavigatorOnline(),
      bannerDismissed: false,
      lastSyncedAt: null,
      lastError: null,
    });
  },
}));
