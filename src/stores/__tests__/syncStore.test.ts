import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearOfflineQueue,
  enqueueOfflineMutation,
  getOfflineQueueCount,
  resetOfflineQueueConnection,
} from "../../lib/offlineQueue";
import { setOfflineSyncExecutorForTests, useSyncStore } from "../syncStore";

const setOnlineStatus = (online: boolean): void => {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    value: online,
  });
};

describe("useSyncStore (4 estados reativos e replay online/manual)", () => {
  beforeEach(async () => {
    setOnlineStatus(true);
    setOfflineSyncExecutorForTests(null);
    await clearOfflineQueue();
    await resetOfflineQueueConnection();
    useSyncStore.getState().resetSyncState();
  });

  afterEach(async () => {
    setOnlineStatus(true);
    setOfflineSyncExecutorForTests(null);
    await clearOfflineQueue();
    await resetOfflineQueueConnection();
    useSyncStore.getState().resetSyncState();
  });

  it("expõe estados offline -> syncing -> synced com contador de pendências e notifica listeners", async () => {
    const cleanup = useSyncStore.getState().initSyncListeners();
    const listSyncedSpy = vi.fn();
    const unsubDomain = useSyncStore.getState().registerDomainSyncListener("list", listSyncedSpy);

    const executorCalls: string[] = [];
    let releaseSync!: () => void;
    const syncBarrier = new Promise<void>((resolve) => {
      releaseSync = resolve;
    });

    setOfflineSyncExecutorForTests(async (mutation) => {
      executorCalls.push(mutation.type);
      await syncBarrier;
    });

    setOnlineStatus(false);
    window.dispatchEvent(new Event("offline"));
    expect(useSyncStore.getState().status).toBe("offline");

    await enqueueOfflineMutation({
      domain: "list",
      type: "list.addItem",
      entityKey: "list:i-1",
      payload: {
        id: "i-1",
        listId: "list-1",
        nome: "Açúcar",
        quantidade: "1 kg",
        categoria: "Mercearia",
      },
    });

    expect(useSyncStore.getState().pendingCount).toBe(1);
    expect(useSyncStore.getState().status).toBe("offline");

    // Simula reload de página offline
    cleanup();
    await resetOfflineQueueConnection();
    useSyncStore.getState().resetSyncState();
    const cleanupAfterReload = useSyncStore.getState().initSyncListeners();

    await vi.waitFor(() => {
      expect(useSyncStore.getState().pendingCount).toBe(1);
      expect(useSyncStore.getState().status).toBe("offline");
    });

    // Volta online: dispara sync automático -> syncing -> synced
    setOnlineStatus(true);
    window.dispatchEvent(new Event("online"));

    await vi.waitFor(() => {
      expect(useSyncStore.getState().status).toBe("syncing");
    });

    releaseSync();

    await vi.waitFor(() => {
      expect(useSyncStore.getState().status).toBe("synced");
    });

    expect(useSyncStore.getState().pendingCount).toBe(0);
    expect(useSyncStore.getState().lastSyncedAt).toBeTruthy();
    expect(executorCalls).toEqual(["list.addItem"]);
    expect(listSyncedSpy).toHaveBeenCalledTimes(1);
    expect(await getOfflineQueueCount()).toBe(0);

    unsubDomain();
    cleanupAfterReload();
  });

  it("expõe estado error quando replay falha e permite retry via syncNow()", async () => {
    setOnlineStatus(false);
    await enqueueOfflineMutation({
      domain: "stock",
      type: "stock.toggleInShoppingList",
      entityKey: "stock:s-1",
      payload: { itemId: "s-1", include: true },
    });

    setOnlineStatus(true);
    setOfflineSyncExecutorForTests(async () => {
      throw new Error("Permissão negada no Supabase");
    });

    const failedResult = await useSyncStore.getState().syncNow();
    expect(failedResult.status).toBe("error");
    expect(useSyncStore.getState().status).toBe("error");
    expect(useSyncStore.getState().lastError).toBe("Permissão negada no Supabase");
    expect(useSyncStore.getState().pendingCount).toBe(1);

    // Retry manual após correção
    setOfflineSyncExecutorForTests(async () => {});
    const retryResult = await useSyncStore.getState().syncNow();
    expect(retryResult.status).toBe("synced");
    expect(useSyncStore.getState().status).toBe("synced");
    expect(useSyncStore.getState().lastError).toBeNull();
    expect(useSyncStore.getState().pendingCount).toBe(0);
  });

  it("não marca status como error ao chamar markSynced() com pendências e lastError null", async () => {
    const cleanup = useSyncStore.getState().initSyncListeners();

    setOnlineStatus(false);
    await enqueueOfflineMutation({
      domain: "list",
      type: "list.addItem",
      entityKey: "list:i-pending",
      payload: {
        id: "i-pending",
        listId: "list-1",
        nome: "Café",
        quantidade: "1 un",
        categoria: "Mercearia",
      },
    });

    await vi.waitFor(() => {
      expect(useSyncStore.getState().pendingCount).toBe(1);
    });

    setOnlineStatus(true);
    useSyncStore.getState().markError("Erro anterior");
    expect(useSyncStore.getState().status).toBe("error");

    useSyncStore.getState().markSynced();
    expect(useSyncStore.getState().lastError).toBeNull();
    expect(useSyncStore.getState().status).toBe("syncing");
    expect(useSyncStore.getState().status).not.toBe("error");

    await clearOfflineQueue();
    await vi.waitFor(() => {
      expect(useSyncStore.getState().pendingCount).toBe(0);
    });

    useSyncStore.getState().markSynced();
    expect(useSyncStore.getState().status).toBe("synced");

    cleanup();
  });

  it("reseta bannerDismissed ao reconectar ou zerar fila", async () => {
    setOnlineStatus(false);
    useSyncStore.getState().markOffline();
    useSyncStore.getState().dismissOfflineBanner();
    expect(useSyncStore.getState().bannerDismissed).toBe(true);

    setOnlineStatus(true);
    useSyncStore.getState().markSynced();
    expect(useSyncStore.getState().bannerDismissed).toBe(false);
  });

  it("recupera fila offline via focus/probe quando navigator.onLine reinicia como true após reload offline", async () => {
    setOnlineStatus(false);
    await enqueueOfflineMutation({
      domain: "list",
      type: "list.addItem",
      entityKey: "list:i-focus",
      payload: {
        id: "i-focus",
        listId: "list-1",
        nome: "Leite",
        quantidade: "1 L",
        categoria: "Laticínios",
      },
    });

    setOfflineSyncExecutorForTests(async () => {
      throw new Error("Failed to fetch");
    });

    const cleanup = useSyncStore.getState().initSyncListeners();
    await vi.waitFor(() => {
      expect(useSyncStore.getState().pendingCount).toBe(1);
      expect(useSyncStore.getState().status).toBe("offline");
    });

    // Simula navegador voltando com conectividade real sem disparar evento "online"
    setOnlineStatus(true);
    setOfflineSyncExecutorForTests(async () => {});
    window.dispatchEvent(new Event("focus"));

    await vi.waitFor(() => {
      expect(useSyncStore.getState().status).toBe("synced");
      expect(useSyncStore.getState().pendingCount).toBe(0);
    });

    cleanup();
  });
});
