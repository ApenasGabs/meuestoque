import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyPendingListMutations,
  clearCachedListItems,
  getCachedListItems,
  mutateListAddItem,
  mutateListTogglePurchased,
  mutateListToggleUrgent,
  mutateListUpdatePrice,
  saveCachedListItems,
} from "../listOfflineSupport";
import {
  clearOfflineQueue,
  getOfflineMutations,
  resetOfflineQueueConnection,
} from "../offlineQueue";
import * as webData from "../webData";
import { useSyncStore } from "../../stores/syncStore";

vi.mock("../webData", async () => {
  const actual = await vi.importActual<typeof import("../webData")>("../webData");
  return {
    ...actual,
    addListItem: vi.fn(),
    toggleListItemPurchased: vi.fn(),
    toggleListItemUrgent: vi.fn(),
    updateListItemPrice: vi.fn(),
  };
});

const setOnlineStatus = (online: boolean): void => {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    value: online,
  });
};

describe("listOfflineSupport (IndexedDB persistence & replay)", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    setOnlineStatus(true);
    clearCachedListItems();
    await clearOfflineQueue();
    await resetOfflineQueueConnection();
    useSyncStore.getState().resetSyncState();
  });

  afterEach(async () => {
    setOnlineStatus(true);
    clearCachedListItems();
    await clearOfflineQueue();
    await resetOfflineQueueConnection();
    useSyncStore.getState().resetSyncState();
  });

  it("persiste adições e edições offline da lista após reload e executa replay ordenado", async () => {
    saveCachedListItems("list-1", []);
    setOnlineStatus(false);

    const { item, synced } = await mutateListAddItem({
      listId: "list-1",
      nome: "Azeite Extra Virgem",
      quantidade: "1 un",
      categoria: "Mercearia",
      urgente: false,
    });

    expect(synced).toBe(false);
    expect(useSyncStore.getState().status).toBe("offline");

    await mutateListTogglePurchased(item.id, true);
    await mutateListToggleUrgent(item.id, true);
    await mutateListUpdatePrice(item.id, 34.9);

    // Simula reload fechando IndexedDB
    await resetOfflineQueueConnection();
    const mutations = await getOfflineMutations();
    expect(mutations).toHaveLength(4);

    const projected = applyPendingListMutations("list-1", getCachedListItems("list-1"), mutations);
    expect(projected).toHaveLength(1);
    expect(projected[0]).toMatchObject({
      id: item.id,
      nome: "Azeite Extra Virgem",
      comprado: true,
      urgente: true,
      preco: 34.9,
    });

    // Volta online e executa replay ordenado
    const executionOrder: string[] = [];
    vi.mocked(webData.addListItem).mockImplementation(async () => {
      executionOrder.push("add");
    });
    vi.mocked(webData.toggleListItemPurchased).mockImplementation(async () => {
      executionOrder.push("purchased");
    });
    vi.mocked(webData.toggleListItemUrgent).mockImplementation(async () => {
      executionOrder.push("urgent");
    });
    vi.mocked(webData.updateListItemPrice).mockImplementation(async () => {
      executionOrder.push("price");
    });

    setOnlineStatus(true);
    const result = await useSyncStore.getState().syncNow();

    expect(result.status).toBe("synced");
    expect(result.succeeded).toBe(4);
    expect(executionOrder).toEqual(["add", "purchased", "urgent", "price"]);
    expect(await getOfflineMutations()).toHaveLength(0);
  });
});
