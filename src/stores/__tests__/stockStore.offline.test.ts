import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearOfflineQueue,
  getOfflineMutations,
  resetOfflineQueueConnection,
} from "../../lib/offlineQueue";
import * as webData from "../../lib/webData";
import { useStockStore } from "../stockStore";
import { useSyncStore } from "../syncStore";

vi.mock("../../lib/webData", async () => {
  const actual = await vi.importActual<typeof import("../../lib/webData")>("../../lib/webData");
  return {
    ...actual,
    getStockItems: vi.fn(),
    getStockLotsByStockItems: vi.fn().mockResolvedValue([]),
    getStockLotsByStockItem: vi.fn().mockResolvedValue([]),
    upsertStockItem: vi.fn(),
    recordStockMovement: vi.fn(),
    setStockItemInShoppingList: vi.fn(),
    deleteStockItemById: vi.fn(),
    deleteStockItemsBulk: vi.fn(),
  };
});

const setOnlineStatus = (online: boolean): void => {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    value: online,
  });
};

const baseStockItem: webData.StockItemRecord = {
  id: "stock-1",
  group_id: "group-1",
  nome: "Leite Integral",
  categoria: "Laticinios",
  unidade: "L",
  quantidade: 4,
  quantidade_minima: 2,
  tamanho_porcao: 1,
  na_lista: false,
  auto_adicionar_lista: false,
  consumo_frequencia: "weekly",
  consumo_valor: 2,
  data_compra: "2026-12-20",
  data_validade: "2027-01-15",
  data_validade_alerta: null,
  validade_nao_aplica: false,
  ultimo_consumo_auto_em: null,
  criado_em: "2026-12-20T10:00:00.000Z",
  atualizado_em: "2026-12-20T10:00:00.000Z",
  pack_label: null,
  pack_size: null,
  product_id: null,
};

describe("useStockStore offline IndexedDB queue & replay", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    setOnlineStatus(true);
    await clearOfflineQueue();
    await resetOfflineQueueConnection();
    useStockStore.getState().clearStock();
    useSyncStore.getState().resetSyncState();
  });

  afterEach(async () => {
    setOnlineStatus(true);
    await clearOfflineQueue();
    await resetOfflineQueueConnection();
    useStockStore.getState().clearStock();
    useSyncStore.getState().resetSyncState();
  });

  it("persiste movimentação de quantidade em IndexedDB offline e faz replay ao voltar online", async () => {
    vi.mocked(webData.getStockItems).mockResolvedValue([baseStockItem]);
    await useStockStore.getState().fetchItems("group-1");

    setOnlineStatus(false);
    await useStockStore.getState().updateItemQuantity("stock-1", -1, "user-1");
    await useStockStore.getState().updateItemQuantity("stock-1", -1, "user-1");

    expect(useStockStore.getState().items[0].quantidade).toBe(2);
    expect(useSyncStore.getState().status).toBe("offline");

    // Simula reload antes de reconectar
    await resetOfflineQueueConnection();
    const persistedQueue = await getOfflineMutations();
    expect(persistedQueue).toHaveLength(1);
    expect(persistedQueue[0].type).toBe("stock.recordMovement");
    expect(persistedQueue[0].payload).toMatchObject({
      itemId: "stock-1",
      tipo: "saida",
      quantidade: 2,
    });

    // fetchItems ainda offline preserva o delta pendente sobre o snapshot local
    await useStockStore.getState().fetchItems("group-1");
    expect(useStockStore.getState().items[0].quantidade).toBe(2);

    // Reconecta e dispara replay
    vi.mocked(webData.recordStockMovement).mockResolvedValueOnce({ autoAddedToList: false });
    setOnlineStatus(true);
    const result = await useSyncStore.getState().syncNow();

    expect(result.status).toBe("synced");
    expect(webData.recordStockMovement).toHaveBeenCalledWith({
      itemId: "stock-1",
      tipo: "saida",
      quantidade: 2,
      observacao: undefined,
      createdBy: "user-1",
    });
    expect(await getOfflineMutations()).toHaveLength(0);
  });

  it("enfileira upsertItem offline e sincroniza com Supabase ao reconectar", async () => {
    setOnlineStatus(false);
    const saved = await useStockStore.getState().upsertItem({
      groupId: "group-1",
      nome: "Feijão Carioca",
      categoria: "Graos e secos",
      unidade: "Kg",
      quantidade: 3,
      quantidadeMinima: 1,
      tamanhoPorcao: 1,
      autoAdicionarLista: true,
      consumoFrequencia: "weekly",
      consumoValor: 1,
    });

    expect(saved.id).toBeTruthy();
    expect(useStockStore.getState().items).toHaveLength(1);
    expect(useSyncStore.getState().status).toBe("offline");
    expect(await getOfflineMutations()).toHaveLength(1);

    vi.mocked(webData.upsertStockItem).mockResolvedValueOnce({
      ...baseStockItem,
      id: saved.id,
      nome: "Feijão Carioca",
      quantidade: 3,
    });

    setOnlineStatus(true);
    const result = await useSyncStore.getState().syncNow();
    expect(result.status).toBe("synced");
    expect(webData.upsertStockItem).toHaveBeenCalledWith(
      expect.objectContaining({
        id: saved.id,
        nome: "Feijão Carioca",
        quantidade: 3,
      }),
    );
  });
});
