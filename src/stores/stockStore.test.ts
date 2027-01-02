import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StockItemRecord } from "../lib/webData";
import * as webData from "../lib/webData";
import { useStockStore } from "./stockStore";

const makeStockItem = (overrides: Partial<StockItemRecord> = {}): StockItemRecord => ({
  id: "item-1",
  group_id: "group-1",
  nome: "Arroz Integral",
  categoria: "Grãos",
  unidade: "Kg",
  quantidade: 2,
  quantidade_minima: 1,
  tamanho_porcao: 1,
  na_lista: false,
  auto_adicionar_lista: false,
  consumo_frequencia: "weekly",
  consumo_valor: 0,
  data_compra: "2026-12-20",
  data_validade: "2027-06-01",
  data_validade_alerta: "2027-06-01",
  validade_nao_aplica: false,
  ultimo_consumo_auto_em: null,
  criado_em: "2026-12-20T10:00:00Z",
  atualizado_em: "2026-12-20T10:00:00Z",
  pack_label: null,
  pack_size: null,
  product_id: null,
  archived_at: null,
  ...overrides,
});

describe("useStockStore (Archive & Restore)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useStockStore.getState().clearStock();
    vi.spyOn(webData, "getStockLotsByStockItems").mockResolvedValue([]);
    vi.spyOn(webData, "getStockLotsByStockItem").mockResolvedValue([]);
  });

  it("fetchItems excludes archived by default and splits active/archived when includeArchived is true", async () => {
    const activeItem = makeStockItem({ id: "i-active", nome: "Feijão" });
    const archivedItem = makeStockItem({
      id: "i-arch",
      nome: "Panetone",
      archived_at: "2026-12-28T10:00:00Z",
    });

    const getStockSpy = vi
      .spyOn(webData, "getStockItems")
      .mockResolvedValueOnce([activeItem])
      .mockResolvedValueOnce([activeItem, archivedItem]);

    await useStockStore.getState().fetchItems("group-1");
    expect(getStockSpy).toHaveBeenNthCalledWith(1, "group-1", undefined);
    expect(useStockStore.getState().items).toEqual([activeItem]);
    expect(useStockStore.getState().archivedItems).toEqual([]);

    await useStockStore.getState().fetchItems("group-1", { includeArchived: true });
    expect(getStockSpy).toHaveBeenNthCalledWith(2, "group-1", { includeArchived: true });
    expect(useStockStore.getState().items).toEqual([activeItem]);
    expect(useStockStore.getState().archivedItems).toEqual([archivedItem]);
  });

  it("fetchArchivedItems populates archivedItems without touching active items", async () => {
    const activeItem = makeStockItem({ id: "i-active", nome: "Arroz" });
    const archivedItem = makeStockItem({
      id: "i-arch",
      nome: "Bacalhau",
      archived_at: "2026-12-29T10:00:00Z",
    });
    useStockStore.setState({ items: [activeItem], archivedItems: [] });

    vi.spyOn(webData, "getArchivedStockItems").mockResolvedValueOnce([archivedItem]);

    await useStockStore.getState().fetchArchivedItems("group-1");
    expect(useStockStore.getState().items).toEqual([activeItem]);
    expect(useStockStore.getState().archivedItems).toEqual([archivedItem]);
  });

  it("archiveStockItem and unarchiveStockItem move item cleanly between items and archivedItems", async () => {
    const item = makeStockItem({ id: "i-1", nome: "Azeite" });
    const archivedRecord = { ...item, archived_at: "2026-12-30T12:00:00Z" };
    const restoredRecord = { ...item, archived_at: null };

    useStockStore.setState({ items: [item], archivedItems: [] });

    vi.spyOn(webData, "archiveStockItem").mockResolvedValueOnce(archivedRecord);
    vi.spyOn(webData, "unarchiveStockItem").mockResolvedValueOnce(restoredRecord);

    const archResult = await useStockStore.getState().archiveStockItem("i-1");
    expect(archResult.archived_at).toBe("2026-12-30T12:00:00Z");
    expect(useStockStore.getState().items).toEqual([]);
    expect(useStockStore.getState().archivedItems).toEqual([archivedRecord]);

    const unarchResult = await useStockStore.getState().unarchiveStockItem("i-1");
    expect(unarchResult.archived_at).toBeNull();
    expect(useStockStore.getState().items).toEqual([restoredRecord]);
    expect(useStockStore.getState().archivedItems).toEqual([]);
  });

  it("archiveStockItemsBulk and unarchiveStockItemsBulk update store lists in bulk", async () => {
    const itemA = makeStockItem({ id: "a", nome: "Item A" });
    const itemB = makeStockItem({ id: "b", nome: "Item B" });
    const itemC = makeStockItem({ id: "c", nome: "Item C" });
    useStockStore.setState({ items: [itemA, itemB, itemC], archivedItems: [] });

    const bulkArchiveSpy = vi.spyOn(webData, "archiveStockItemsBulk").mockResolvedValueOnce();
    const bulkUnarchiveSpy = vi.spyOn(webData, "unarchiveStockItemsBulk").mockResolvedValueOnce();

    await useStockStore.getState().archiveStockItemsBulk(["a", "c"]);
    expect(bulkArchiveSpy).toHaveBeenCalledWith(["a", "c"]);
    expect(useStockStore.getState().items.map((i) => i.id)).toEqual(["b"]);
    expect(useStockStore.getState().archivedItems.map((i) => i.id)).toEqual(["a", "c"]);
    expect(useStockStore.getState().archivedItems.every((i) => Boolean(i.archived_at))).toBe(true);

    await useStockStore.getState().unarchiveStockItemsBulk(["a"]);
    expect(bulkUnarchiveSpy).toHaveBeenCalledWith(["a"]);
    expect(useStockStore.getState().items.map((i) => i.id)).toEqual(["a", "b"]);
    expect(useStockStore.getState().archivedItems.map((i) => i.id)).toEqual(["c"]);
  });

  it("removeItem and removeItemsBulk also remove deleted items from archivedItems", async () => {
    const arch1 = makeStockItem({ id: "arch-1", nome: "Arch 1", archived_at: "2026-12-30T10:00:00Z" });
    const arch2 = makeStockItem({ id: "arch-2", nome: "Arch 2", archived_at: "2026-12-30T10:00:00Z" });
    useStockStore.setState({ items: [], archivedItems: [arch1, arch2] });

    vi.spyOn(webData, "deleteStockItemById").mockResolvedValueOnce();
    vi.spyOn(webData, "deleteStockItemsBulk").mockResolvedValueOnce();

    await useStockStore.getState().removeItem("arch-1");
    expect(useStockStore.getState().archivedItems.map((i) => i.id)).toEqual(["arch-2"]);

    await useStockStore.getState().removeItemsBulk(["arch-2"]);
    expect(useStockStore.getState().archivedItems).toEqual([]);
  });

  it("consumeLot envia lotId para recordStockMovement e atualiza saldo e lotes na store", async () => {
    const arroz = makeStockItem({ id: "arroz-1", nome: "Arroz Tipo 1", quantidade: 10, quantidade_minima: 2 });
    const lotCamil = {
      id: "lot-camil",
      stock_item_id: "arroz-1",
      source_list_item_id: null,
      quantidade_inicial: 5,
      quantidade_restante: 5,
      unidade: "Kg",
      custo_total: 29.9,
      custo_unitario: 5.98,
      fator_consumo: null,
      data_compra: "2027-01-01",
      data_validade: null,
      created_by: null,
      created_at: "2027-01-01T10:00:00Z",
      marca: "Camil",
    };
    const lotNamorado = {
      id: "lot-namorado",
      stock_item_id: "arroz-1",
      source_list_item_id: null,
      quantidade_inicial: 5,
      quantidade_restante: 5,
      unidade: "Kg",
      custo_total: 28,
      custo_unitario: 5.6,
      fator_consumo: null,
      data_compra: "2027-01-01",
      data_validade: null,
      created_by: null,
      created_at: "2027-01-01T11:00:00Z",
      marca: "Namorado",
    };

    useStockStore.setState({
      items: [arroz],
      lotsByItemId: { "arroz-1": [lotCamil, lotNamorado] },
    });

    const movementSpy = vi
      .spyOn(webData, "recordStockMovement")
      .mockResolvedValueOnce({ autoAddedToList: false });
    vi.spyOn(webData, "getStockItems").mockResolvedValueOnce([
      { ...arroz, quantidade: 9 },
    ]);
    vi.spyOn(webData, "getStockLotsByStockItem").mockResolvedValueOnce([
      lotCamil,
      { ...lotNamorado, quantidade_restante: 4 },
    ]);

    await useStockStore.getState().consumeLot("arroz-1", "lot-namorado", 1, "user-1");

    expect(movementSpy).toHaveBeenCalledWith({
      itemId: "arroz-1",
      lotId: "lot-namorado",
      tipo: "saida",
      quantidade: 1,
      origem: "quick_consume",
      createdBy: "user-1",
    });
    expect(useStockStore.getState().items[0].quantidade).toBe(9);
    expect(useStockStore.getState().lotsByItemId["arroz-1"][1].quantidade_restante).toBe(4);
  });

  it("mergeItems chama RPC mergeStockItems e recarrega itens e lotes", async () => {
    const mergeSpy = vi.spyOn(webData, "mergeStockItems").mockResolvedValueOnce({
      target_item_id: "id-1",
      target_nome: "Arroz Tipo 1",
      merged_source_ids: ["id-2"],
      transferred_lots_count: 2,
      final_quantity: 10,
      final_min_quantity: 2,
    });
    const fetchSpy = vi.spyOn(useStockStore.getState(), "fetchItems").mockResolvedValueOnce();

    const result = await useStockStore.getState().mergeItems("group-1", {
      targetItemId: "id-1",
      sourceItemIds: ["id-2"],
      sumQuantities: true,
      targetName: "Arroz Tipo 1",
    });

    expect(mergeSpy).toHaveBeenCalledWith({
      targetItemId: "id-1",
      sourceItemIds: ["id-2"],
      sumQuantities: true,
      targetName: "Arroz Tipo 1",
    });
    expect(fetchSpy).toHaveBeenCalledWith("group-1", { includeArchived: true });
    expect(result.target_nome).toBe("Arroz Tipo 1");
  });
});
