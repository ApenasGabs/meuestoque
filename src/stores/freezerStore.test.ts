import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FreezerItem, FreezerItemInput } from "../domain/freezerRules";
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
    vi.mocked(freezerService.upsertFreezerItemInSupabase).mockResolvedValue();
    vi.mocked(freezerService.deleteFreezerItemInSupabase).mockResolvedValue();
  });

  it("cria item congelado com validação e persiste no Supabase", async () => {
    const created = await useFreezerStore.getState().saveItem(baseInput, "group-1", "user-1");

    expect(created.nome).toBe("Polpa de Manga");
    expect(created.status).toBe("congelado");
    expect(useFreezerStore.getState().items).toHaveLength(1);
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

  it("transiciona ciclo de vida congelado -> descongelando -> pronto -> consumido", async () => {
    const created = await useFreezerStore.getState().saveItem(baseInput, "group-1");

    const defrosting = await useFreezerStore.getState().startDefrost(created.id);
    expect(defrosting?.status).toBe("descongelando");
    expect(defrosting?.data_inicio_descongelamento).toBeTruthy();
    expect(defrosting?.limite_consumo_descongelado).toBeTruthy();

    const ready = await useFreezerStore.getState().markReady(created.id);
    expect(ready?.status).toBe("pronto");

    const afterFirstConsume = await useFreezerStore.getState().consumePortion(created.id, 1);
    expect(afterFirstConsume?.quantidade).toBe(1);
    expect(afterFirstConsume?.status).toBe("pronto");

    const afterSecondConsume = await useFreezerStore.getState().consumePortion(created.id, 1);
    expect(afterSecondConsume?.quantidade).toBe(0);
    expect(afterSecondConsume?.status).toBe("consumido");
  });

  it("permite descartar e excluir item do freezer", async () => {
    const created = await useFreezerStore.getState().saveItem(baseInput, "group-1");

    const discarded = await useFreezerStore.getState().discardItem(created.id);
    expect(discarded?.status).toBe("descartado");

    await useFreezerStore.getState().deleteItem(created.id);
    expect(useFreezerStore.getState().items).toHaveLength(0);
    expect(freezerService.deleteFreezerItemInSupabase).toHaveBeenCalledWith(created.id);
  });

  it("preserva estado local quando tabela no Supabase ainda não existe e sincroniza quando disponível", async () => {
    const localItem = await useFreezerStore.getState().saveItem(baseInput, "group-1");
    vi.mocked(freezerService.loadFreezerItemsFromSupabase).mockResolvedValueOnce(null);

    await useFreezerStore.getState().fetchItems("group-1");
    expect(useFreezerStore.getState().items).toHaveLength(1);
    expect(useFreezerStore.getState().items[0].id).toBe(localItem.id);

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
