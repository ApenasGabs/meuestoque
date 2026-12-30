import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BeverageItem } from "../../domain/beverageRules";
import type { FreezerItem } from "../../domain/freezerRules";
import {
  clearOfflineQueue,
  enqueueOfflineMutation,
  getOfflineMutations,
  getOfflineQueueCount,
  replayOfflineQueue,
  resetOfflineQueueConnection,
} from "../offlineQueue";

const setOnlineStatus = (online: boolean): void => {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    value: online,
  });
};

const makeFreezerItem = (id: string, nome: string, updatedAt: string): FreezerItem => ({
  id,
  group_id: "group-1",
  created_by: "user-1",
  nome,
  origem: "caseiro",
  categoria_freezer: "pratos_prontos",
  tags: [],
  data_congelamento: "2026-12-01",
  validade_congelado: "2027-03-01",
  dias_validade_descongelado: 3,
  sugestao_automatica_validade: true,
  quantidade: 2,
  unidade: "pote",
  porcoes_por_recipiente: 2,
  peso_estimado: 500,
  tipo_embalagem: "pote_plastico",
  compartimento: "gaveta_meio_1",
  status: "congelado",
  data_inicio_descongelamento: null,
  limite_consumo_descongelado: null,
  metodo_descongelamento: "geladeira_lento",
  observacoes: null,
  created_at: "2026-12-01T10:00:00.000Z",
  updated_at: updatedAt,
});

const makeBeverageItem = (id: string, nome: string, updatedAt: string): BeverageItem => ({
  id,
  group_id: "group-1",
  created_by: "user-1",
  nome,
  marca: null,
  classificacao: "alcoolica",
  tipo_bebida: "vinho",
  teor_alcoolico: 13,
  quantidade: 1,
  volume_ml: 750,
  volume_restante_ml: 750,
  dose_padrao_ml: 50,
  tipo_embalagem: "garrafa_vidro",
  local_armazenamento: "adega",
  estado_termico: "ambiente",
  status: "fechada",
  data_validade: null,
  validade_nao_aplica: true,
  data_abertura: null,
  dias_validade_aberta: null,
  limite_consumo_aberta: null,
  tags: [],
  observacoes: null,
  created_at: "2026-12-01T10:00:00.000Z",
  updated_at: updatedAt,
});

describe("offlineQueue (IndexedDB persistence, LWW & ordered replay)", () => {
  beforeEach(async () => {
    setOnlineStatus(true);
    await clearOfflineQueue();
    await resetOfflineQueueConnection();
  });

  afterEach(async () => {
    setOnlineStatus(true);
    await clearOfflineQueue();
    await resetOfflineQueueConnection();
  });

  it("persiste mutações de lista, estoque, congelados e adega no IndexedDB e sobrevive a reload simulado", async () => {
    setOnlineStatus(false);

    await enqueueOfflineMutation({
      domain: "list",
      type: "list.addItem",
      entityKey: "list:item-1",
      payload: {
        id: "item-1",
        listId: "list-1",
        nome: "Arroz 5kg",
        quantidade: "1 pct",
        categoria: "Grãos",
      },
    });

    await enqueueOfflineMutation({
      domain: "stock",
      type: "stock.recordMovement",
      entityKey: "stock-movement:stock-1",
      payload: {
        itemId: "stock-1",
        groupId: "group-1",
        itemName: "Leite",
        tipo: "saida",
        quantidade: 1,
      },
    });

    await enqueueOfflineMutation({
      domain: "freezer",
      type: "freezer.upsertItem",
      entityKey: "freezer:freezer-1",
      payload: {
        item: makeFreezerItem("freezer-1", "Lasanha", "2026-12-30T10:00:00.000Z"),
      },
    });

    await enqueueOfflineMutation({
      domain: "beverage",
      type: "beverage.upsertItem",
      entityKey: "beverage:bev-1",
      payload: {
        item: makeBeverageItem("bev-1", "Cabernet", "2026-12-30T10:01:00.000Z"),
      },
    });

    expect(await getOfflineQueueCount()).toBe(4);

    // Simula reload da página fechando a conexão em memória com IndexedDB
    await resetOfflineQueueConnection();

    const reloaded = await getOfflineMutations();
    expect(reloaded).toHaveLength(4);
    expect(reloaded.map((m) => m.type)).toEqual([
      "list.addItem",
      "stock.recordMovement",
      "freezer.upsertItem",
      "beverage.upsertItem",
    ]);
    expect(reloaded[0].sequence).toBeLessThan(reloaded[1].sequence);
    expect(reloaded[1].sequence).toBeLessThan(reloaded[2].sequence);
    expect(reloaded[2].sequence).toBeLessThan(reloaded[3].sequence);
  });

  it("coalesce movimentações de estoque e aplica Last Write Wins em edições repetidas", async () => {
    await enqueueOfflineMutation({
      domain: "stock",
      type: "stock.recordMovement",
      entityKey: "stock-movement:stock-1",
      payload: {
        itemId: "stock-1",
        groupId: "group-1",
        itemName: "Café",
        tipo: "entrada",
        quantidade: 2,
      },
    });

    await enqueueOfflineMutation({
      domain: "stock",
      type: "stock.recordMovement",
      entityKey: "stock-movement:stock-1",
      payload: {
        itemId: "stock-1",
        groupId: "group-1",
        itemName: "Café",
        tipo: "entrada",
        quantidade: 3,
      },
    });

    let queue = await getOfflineMutations();
    expect(queue).toHaveLength(1);
    expect(queue[0].payload).toMatchObject({ tipo: "entrada", quantidade: 5 });

    // Se somar -5, movimento líquido vira 0 e sai da fila
    await enqueueOfflineMutation({
      domain: "stock",
      type: "stock.recordMovement",
      entityKey: "stock-movement:stock-1",
      payload: {
        itemId: "stock-1",
        groupId: "group-1",
        itemName: "Café",
        tipo: "saida",
        quantidade: 5,
      },
    });
    expect(await getOfflineQueueCount()).toBe(0);

    // Last Write Wins em freezer.upsertItem
    await enqueueOfflineMutation({
      domain: "freezer",
      type: "freezer.upsertItem",
      entityKey: "freezer:f-1",
      payload: { item: makeFreezerItem("f-1", "Nome Antigo", "2026-12-30T10:00:00.000Z") },
      updatedAt: "2026-12-30T10:00:00.000Z",
    });

    await enqueueOfflineMutation({
      domain: "freezer",
      type: "freezer.upsertItem",
      entityKey: "freezer:f-1",
      payload: { item: makeFreezerItem("f-1", "Nome Novo", "2026-12-30T10:05:00.000Z") },
      updatedAt: "2026-12-30T10:05:00.000Z",
    });

    queue = await getOfflineMutations();
    expect(queue).toHaveLength(1);
    expect((queue[0].payload as { item: FreezerItem }).item.nome).toBe("Nome Novo");
    expect(queue[0].updatedAt).toBe("2026-12-30T10:05:00.000Z");
  });

  it("cancela addItem + edições quando item criado offline é excluído antes de sincronizar", async () => {
    await enqueueOfflineMutation({
      domain: "list",
      type: "list.addItem",
      entityKey: "list:temp-1",
      payload: {
        id: "temp-1",
        listId: "list-1",
        nome: "Iogurte",
        quantidade: "2 un",
        categoria: "Laticínios",
      },
    });

    await enqueueOfflineMutation({
      domain: "list",
      type: "list.togglePurchased",
      entityKey: "list:temp-1",
      payload: { itemId: "temp-1", purchased: true },
    });

    await enqueueOfflineMutation({
      domain: "list",
      type: "list.deleteItem",
      entityKey: "list:temp-1",
      payload: { itemId: "temp-1" },
    });

    expect(await getOfflineQueueCount()).toBe(0);
  });

  it("faz replay ordenado na reconexão e preserva itens dependentes quando há falha", async () => {
    setOnlineStatus(false);

    await enqueueOfflineMutation({
      domain: "list",
      type: "list.addItem",
      entityKey: "list:item-a",
      payload: {
        id: "item-a",
        listId: "list-1",
        nome: "Feijão",
        quantidade: "1 kg",
        categoria: "Grãos",
      },
    });
    await enqueueOfflineMutation({
      domain: "list",
      type: "list.togglePurchased",
      entityKey: "list:item-a",
      payload: { itemId: "item-a", purchased: true },
    });
    await enqueueOfflineMutation({
      domain: "beverage",
      type: "beverage.upsertItem",
      entityKey: "beverage:b-1",
      payload: { item: makeBeverageItem("b-1", "Suco", "2026-12-30T11:00:00.000Z") },
    });

    // Offline não executa
    const offlineResult = await replayOfflineQueue(vi.fn());
    expect(offlineResult.status).toBe("offline");
    expect(offlineResult.remaining).toBe(3);

    // Online com erro de validação em item-a: item-a toggle deve ser pulado, mas b-1 sincroniza
    setOnlineStatus(true);
    const executedTypes: string[] = [];
    const partialResult = await replayOfflineQueue(async (mutation) => {
      executedTypes.push(`${mutation.type}:${mutation.entityKey}`);
      if (mutation.entityKey === "list:item-a") {
        throw new Error("Erro de permissão RLS");
      }
    });

    expect(executedTypes).toEqual([
      "list.addItem:list:item-a",
      "beverage.upsertItem:beverage:b-1",
    ]);
    expect(partialResult.status).toBe("error");
    expect(partialResult.succeeded).toBe(1);
    expect(partialResult.failed).toBe(1);
    expect(partialResult.remaining).toBe(2);

    // Novo replay agora com sucesso drena os 2 restantes na ordem correta
    const replayOrder: string[] = [];
    const finalResult = await replayOfflineQueue(async (mutation) => {
      replayOrder.push(mutation.type);
    });

    expect(replayOrder).toEqual(["list.addItem", "list.togglePurchased"]);
    expect(finalResult.status).toBe("synced");
    expect(finalResult.succeeded).toBe(2);
    expect(finalResult.remaining).toBe(0);
  });
});
