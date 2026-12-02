import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTotalAvailablePortions, type FreezerItem, type FreezerItemInput } from "../domain/freezerRules";
import * as freezerService from "../services/freezerService";
import { useFreezerStore } from "./freezerStore";

vi.mock("../services/freezerService", () => ({
  loadFreezerItemsFromSupabase: vi.fn(),
  upsertFreezerItemInSupabase: vi.fn(),
  deleteFreezerItemInSupabase: vi.fn(),
  sendFreezerItemToShoppingList: vi.fn(),
}));

const baseInput: FreezerItemInput = {
  nome: "Polpa de Manga",
  origem: "caseiro",
  categoria_freezer: "frutas_polpas",
  tags: ["suco", "fruta"],
  data_congelamento: "2026-12-01",
  validade_congelado: "2027-07-29",
  dias_validade_descongelado: 3,
  sugestao_automatica_validade: true,
  quantidade: 2,
  unidade: "pct",
  porcoes_por_recipiente: 4,
  peso_estimado: 400,
  tipo_embalagem: "saco_ziploc",
  compartimento: "porta",
  metodo_descongelamento: "geladeira_lento",
  observacoes: "Bater com 200ml de água",
};

describe("useFreezerStore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useFreezerStore.getState().clearFreezer();
    vi.mocked(freezerService.upsertFreezerItemInSupabase).mockResolvedValue(true);
    vi.mocked(freezerService.deleteFreezerItemInSupabase).mockResolvedValue(true);
  });

  it("cria item congelado com validação e persiste no Supabase", async () => {
    const created = await useFreezerStore.getState().saveItem(baseInput, "group-1", "user-1");

    expect(created.nome).toBe("Polpa de Manga");
    expect(created.status).toBe("congelado");
    expect(useFreezerStore.getState().items).toHaveLength(1);
    expect(useFreezerStore.getState().lastSaveSynced).toBe(true);
    expect(freezerService.upsertFreezerItemInSupabase).toHaveBeenCalledWith(created);
  });

  it("rejeita item sem nome ou quantidade negativa", async () => {
    await expect(
      useFreezerStore.getState().saveItem({ ...baseInput, nome: "   " }, "group-1"),
    ).rejects.toThrow("Informe o nome do item congelado.");

    await expect(
      useFreezerStore.getState().saveItem({ ...baseInput, quantidade: -1 }, "group-1"),
    ).rejects.toThrow("Informe uma quantidade válida");
  });

  it("transiciona ciclo de vida congelado -> descongelando -> pronto -> consumido por porção", async () => {
    const created = await useFreezerStore.getState().saveItem(
      { ...baseInput, quantidade: 1, porcoes_por_recipiente: 4 },
      "group-1",
    );

    const defrosting = await useFreezerStore.getState().startDefrost(created.id);
    expect(defrosting?.status).toBe("descongelando");
    expect(defrosting?.data_inicio_descongelamento).toBeTruthy();
    expect(defrosting?.limite_consumo_descongelado).toBeTruthy();

    const ready = await useFreezerStore.getState().markReady(created.id);
    expect(ready?.status).toBe("pronto");

    const afterFirstPortion = await useFreezerStore.getState().consumePortion(created.id, 1);
    expect(afterFirstPortion?.quantidade).toBe(0.75);
    expect(getTotalAvailablePortions(afterFirstPortion as FreezerItem)).toBe(3);
    expect(afterFirstPortion?.status).toBe("pronto");

    const afterExhausted = await useFreezerStore.getState().consumePortion(created.id, 3);
    expect(afterExhausted?.quantidade).toBe(0);
    expect(afterExhausted?.status).toBe("consumido");
  });

  it("esgota recipiente com 3 porções sem deixar resíduo fracionário", async () => {
    const created = await useFreezerStore.getState().saveItem(
      { ...baseInput, quantidade: 1, porcoes_por_recipiente: 3 },
      "group-1",
    );

    const step1 = await useFreezerStore.getState().consumePortion(created.id, 1);
    expect(getTotalAvailablePortions(step1 as FreezerItem)).toBe(2);
    expect(step1?.status).toBe("congelado");

    const step2 = await useFreezerStore.getState().consumePortion(created.id, 1);
    expect(getTotalAvailablePortions(step2 as FreezerItem)).toBe(1);
    expect(step2?.status).toBe("congelado");

    const step3 = await useFreezerStore.getState().consumePortion(created.id, 1);
    expect(step3?.quantidade).toBe(0);
    expect(step3?.status).toBe("consumido");
  });

  it("permite descartar e excluir item do freezer", async () => {
    const created = await useFreezerStore.getState().saveItem(baseInput, "group-1");

    const discarded = await useFreezerStore.getState().discardItem(created.id);
    expect(discarded?.status).toBe("descartado");

    await useFreezerStore.getState().deleteItem(created.id);
    expect(useFreezerStore.getState().items).toHaveLength(0);
    expect(freezerService.deleteFreezerItemInSupabase).toHaveBeenCalledWith(created.id);
  });

  it("reconcilia itens pendentes criados offline/fallback quando o Supabase volta a responder", async () => {
    vi.mocked(freezerService.upsertFreezerItemInSupabase).mockResolvedValueOnce(false);
    const localItem = await useFreezerStore.getState().saveItem(baseInput, "group-1");

    expect(useFreezerStore.getState().lastSaveSynced).toBe(false);
    expect(useFreezerStore.getState().pendingUpsertIds).toContain(localItem.id);

    vi.mocked(freezerService.loadFreezerItemsFromSupabase).mockResolvedValueOnce(null);
    await useFreezerStore.getState().fetchItems("group-1");
    expect(useFreezerStore.getState().items).toHaveLength(1);

    // Tabela passou a existir e retorna [] inicialmente; fetchItems deve subir o pendente primeiro
    vi.mocked(freezerService.upsertFreezerItemInSupabase).mockResolvedValueOnce(true);
    vi.mocked(freezerService.loadFreezerItemsFromSupabase).mockResolvedValueOnce([localItem]);

    await useFreezerStore.getState().fetchItems("group-1");
    expect(freezerService.upsertFreezerItemInSupabase).toHaveBeenLastCalledWith(localItem);
    expect(useFreezerStore.getState().pendingUpsertIds).toHaveLength(0);
    expect(useFreezerStore.getState().items).toHaveLength(1);
    expect(useFreezerStore.getState().items[0].id).toBe(localItem.id);
  });

  it("sincroniza itens remotos quando não há pendências locais", async () => {
    const localItem = await useFreezerStore.getState().saveItem(baseInput, "group-1");
    const remoteItem: FreezerItem = {
      ...localItem,
      id: "remote-1",
      nome: "Caldo de Legumes",
    };
    vi.mocked(freezerService.loadFreezerItemsFromSupabase).mockResolvedValueOnce([remoteItem]);

    await useFreezerStore.getState().fetchItems("group-1");
    expect(useFreezerStore.getState().items).toHaveLength(1);
    expect(useFreezerStore.getState().items[0].nome).toBe("Caldo de Legumes");
  });
});
