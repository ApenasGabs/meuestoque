import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_BEVERAGE_DOSE_ML, type BeverageItem, type BeverageItemInput } from "../domain/beverageRules";
import * as beverageService from "../services/beverageService";
import { useBeverageStore } from "./beverageStore";

vi.mock("../services/beverageService", async () => {
  const actual = await vi.importActual<typeof import("../services/beverageService")>(
    "../services/beverageService",
  );
  return {
    ...actual,
    loadBeverageItemsFromSupabase: vi.fn(),
    upsertBeverageItemInSupabase: vi.fn(),
    deleteBeverageItemInSupabase: vi.fn(),
    sendBeverageToShoppingList: vi.fn(),
  };
});

const baseInput: BeverageItemInput = {
  nome: "Whisky Bourbon N7",
  marca: "Jack Daniel's",
  classificacao: "alcoolica",
  tipo_bebida: "whisky",
  teor_alcoolico: 40,
  quantidade: 2,
  volume_ml: 1000,
  dose_padrao_ml: DEFAULT_BEVERAGE_DOSE_ML,
  tipo_embalagem: "garrafa_vidro",
  local_armazenamento: "bar_armario",
  estado_termico: "ambiente",
  data_validade: null,
  validade_nao_aplica: true,
  dias_validade_aberta: null,
  tags: ["bourbon"],
  observacoes: null,
};

describe("useBeverageStore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useBeverageStore.getState().clearBeverages();
    vi.mocked(beverageService.upsertBeverageItemInSupabase).mockResolvedValue(true);
    vi.mocked(beverageService.deleteBeverageItemInSupabase).mockResolvedValue(true);
  });

  it("cria bebida com validação e persiste no Supabase", async () => {
    const created = await useBeverageStore.getState().saveItem(baseInput, "group-1", "user-1");

    expect(created.nome).toBe("Whisky Bourbon N7");
    expect(created.status).toBe("fechada");
    expect(created.volume_restante_ml).toBe(1000);
    expect(useBeverageStore.getState().items).toHaveLength(1);
    expect(useBeverageStore.getState().lastSaveSynced).toBe(true);
    expect(beverageService.upsertBeverageItemInSupabase).toHaveBeenCalledWith(created);
  });

  it("rejeita bebida sem nome, quantidade negativa ou ABV inválido", async () => {
    await expect(
      useBeverageStore.getState().saveItem({ ...baseInput, nome: "   " }, "group-1"),
    ).rejects.toThrow("Informe o nome da bebida.");

    await expect(
      useBeverageStore.getState().saveItem({ ...baseInput, quantidade: -1 }, "group-1"),
    ).rejects.toThrow("Informe uma quantidade válida");

    await expect(
      useBeverageStore.getState().saveItem({ ...baseInput, teor_alcoolico: 105 }, "group-1"),
    ).rejects.toThrow("O teor alcoólico (% ABV) deve estar entre 0 e 100.");
  });

  it("abre bebida, consome dose padrão de 50 ml com abertura automática e vira de garrafa", async () => {
    const created = await useBeverageStore.getState().saveItem(
      {
        ...baseInput,
        nome: "Espumante Brut",
        tipo_bebida: "espumante",
        teor_alcoolico: 11.8,
        quantidade: 2,
        volume_ml: 750,
        dias_validade_aberta: 2,
      },
      "group-1",
    );

    const firstDose = await useBeverageStore.getState().consumeBeverage(created.id);
    expect(firstDose?.plan.openedAutomatically).toBe(true);
    expect(firstDose?.item.status).toBe("aberta");
    expect(firstDose?.item.volume_restante_ml).toBe(700);
    expect(firstDose?.item.limite_consumo_aberta).toBeTruthy();

    const finishBottle = await useBeverageStore.getState().consumeBeverage(created.id, 700);
    expect(finishBottle?.item.quantidade).toBe(1);
    expect(finishBottle?.item.volume_restante_ml).toBe(750);
    expect(finishBottle?.item.status).toBe("fechada");

    const opened = await useBeverageStore.getState().openBeverage(created.id);
    expect(opened?.status).toBe("aberta");

    const consumedUnit = await useBeverageStore.getState().consumeUnit(created.id, 1);
    expect(consumedUnit?.item.quantidade).toBe(0);
    expect(consumedUnit?.item.status).toBe("consumida");
  });

  it("atualiza estado térmico, descarta e exclui bebida", async () => {
    const created = await useBeverageStore.getState().saveItem(baseInput, "group-1");

    const chilling = await useBeverageStore.getState().setThermalState(created.id, "gelando");
    expect(chilling?.estado_termico).toBe("gelando");

    const chilled = await useBeverageStore.getState().setThermalState(created.id, "gelada");
    expect(chilled?.estado_termico).toBe("gelada");

    const discarded = await useBeverageStore.getState().discardItem(created.id, "Rolha estragada");
    expect(discarded?.status).toBe("descartada");
    expect(discarded?.observacoes).toBe("Rolha estragada");

    await useBeverageStore.getState().deleteItem(created.id);
    expect(useBeverageStore.getState().items).toHaveLength(0);
    expect(beverageService.deleteBeverageItemInSupabase).toHaveBeenCalledWith(created.id);
  });

  it("reconcilia itens pendentes offline e registra erro de carregamento", async () => {
    vi.mocked(beverageService.upsertBeverageItemInSupabase).mockResolvedValueOnce(false);
    const localItem = await useBeverageStore.getState().saveItem(baseInput, "group-1");

    expect(useBeverageStore.getState().lastSaveSynced).toBe(false);
    expect(useBeverageStore.getState().pendingUpsertIds).toContain(localItem.id);

    vi.mocked(beverageService.loadBeverageItemsFromSupabase).mockRejectedValueOnce(
      new Error("Falha de rede"),
    );
    await useBeverageStore.getState().fetchItems("group-1");
    expect(useBeverageStore.getState().error).toBe("Falha de rede");

    vi.mocked(beverageService.upsertBeverageItemInSupabase).mockResolvedValueOnce(true);
    vi.mocked(beverageService.loadBeverageItemsFromSupabase).mockResolvedValueOnce([localItem]);
    await useBeverageStore.getState().fetchItems("group-1");

    expect(useBeverageStore.getState().error).toBeNull();
    expect(useBeverageStore.getState().pendingUpsertIds).toHaveLength(0);
    expect(useBeverageStore.getState().items).toHaveLength(1);
    expect((useBeverageStore.getState().items[0] as BeverageItem).id).toBe(localItem.id);
  });
});
