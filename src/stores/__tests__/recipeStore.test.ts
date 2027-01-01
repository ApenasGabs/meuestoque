import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FreezerItem } from "../../domain/freezerRules";
import * as webData from "../../lib/webData";
import type { StockItemRecord } from "../../lib/webData";
import * as favoriteRecipesService from "../../services/favoriteRecipesService";
import type { RecipeProvider } from "../../services/recipeProvider";
import { useRecipeStore } from "../recipeStore";

vi.mock("../../services/favoriteRecipesService", () => ({
  listFavoriteRecipes: vi.fn(),
  saveFavoriteRecipe: vi.fn(),
  removeFavoriteRecipe: vi.fn(),
}));

const makeStockItem = (overrides: Partial<StockItemRecord> = {}): StockItemRecord => ({
  id: "s1",
  group_id: "g1",
  nome: "Leite Integral Italac 1L",
  categoria: "Laticínios",
  unidade: "L",
  quantidade: 2,
  quantidade_minima: 1,
  tamanho_porcao: 1,
  na_lista: false,
  auto_adicionar_lista: true,
  consumo_frequencia: "weekly",
  consumo_valor: 1,
  data_compra: "2026-12-28",
  data_validade: "2027-01-03",
  data_validade_alerta: "2027-01-03",
  validade_nao_aplica: false,
  ultimo_consumo_auto_em: null,
  criado_em: "2026-12-28T00:00:00Z",
  atualizado_em: "2026-12-28T00:00:00Z",
  pack_label: null,
  pack_size: null,
  product_id: null,
  archived_at: null,
  ...overrides,
});

const makeFreezerItem = (overrides: Partial<FreezerItem> = {}): FreezerItem => ({
  id: "f1",
  group_id: "g1",
  created_by: "u1",
  nome: "Filé de Frango 500g",
  origem: "industrializado",
  categoria_freezer: "carnes_aves_peixes",
  tags: [],
  data_congelamento: "2026-12-20",
  validade_congelado: "2027-03-01",
  dias_validade_descongelado: 2,
  sugestao_automatica_validade: true,
  quantidade: 2,
  unidade: "pct",
  porcoes_por_recipiente: 2,
  peso_estimado: 500,
  tipo_embalagem: "saco_ziploc",
  compartimento: "gaveta_1",
  status: "congelado",
  data_inicio_descongelamento: null,
  limite_consumo_descongelado: null,
  metodo_descongelamento: "geladeira_lento",
  observacoes: null,
  created_at: "2026-12-20T00:00:00Z",
  updated_at: "2026-12-20T00:00:00Z",
  ...overrides,
});

describe("recipeStore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRecipeStore.getState().clearRecipes();
  });

  it("envia apenas itens ativos com quantidade > 0 e respeita prioritizeExpiring", async () => {
    const searchRecipes = vi.fn().mockResolvedValue({
      provider: "supercook",
      recipes: [
        {
          id: "r1",
          provider: "supercook",
          title: "Frango com Leite",
          domain: "panelinha.com.br",
          imageUrl: null,
          recipeUrl: null,
          usedIngredients: ["frango", "leite"],
          missingIngredients: ["alho"],
          missingCount: 1,
          usesExpiringIngredient: true,
          hasVideo: false,
          tags: [],
        },
      ],
      totalAvailableNow: 0,
      totalPossibilities: 1,
      normalizedIngredients: ["leite", "frango"],
      expiringIngredients: ["leite"],
    });

    const mockProvider: RecipeProvider = {
      providerName: "supercook",
      normalizeIngredients: vi.fn().mockResolvedValue(["leite", "frango"]),
      searchRecipes,
      getRecipeDetails: vi.fn(),
    };
    useRecipeStore.getState().setProvider(mockProvider);

    const farFutureStock = makeStockItem({
      id: "s-ok",
      nome: "Arroz Camil 5kg",
      data_validade: "2099-01-01",
      data_validade_alerta: "2099-01-01",
    });
    const zeroStock = makeStockItem({ id: "s-zero", nome: "Feijão Zero", quantidade: 0 });
    const archivedStock = makeStockItem({
      id: "s-arch",
      nome: "Panetone",
      archived_at: "2026-12-30T00:00:00Z",
    });
    const soonStock = makeStockItem({
      id: "s-soon",
      nome: "Leite Integral Italac 1L",
      data_validade: "2020-01-02",
      data_validade_alerta: "2020-01-02",
    });
    const consumedFreezer = makeFreezerItem({
      id: "f-cons",
      nome: "Carne Consumida",
      status: "consumido",
    });
    const activeFreezer = makeFreezerItem();

    await useRecipeStore.getState().fetchRecipes({
      stockItems: [farFutureStock, zeroStock, archivedStock, soonStock],
      freezerItems: [consumedFreezer, activeFreezer],
      alertWindow: { days: 7, hours: 24 },
    });

    expect(searchRecipes).toHaveBeenCalledTimes(1);
    const [inputs, filters] = searchRecipes.mock.calls[0];
    expect(inputs).toHaveLength(3);
    expect(inputs.some((i: { rawName: string }) => i.rawName === "Feijão Zero")).toBe(false);
    expect(inputs.some((i: { rawName: string }) => i.rawName === "Panetone")).toBe(false);
    expect(inputs.some((i: { rawName: string }) => i.rawName === "Carne Consumida")).toBe(false);
    expect(
      inputs.find((i: { rawName: string }) => i.rawName === "Leite Integral Italac 1L")
        ?.isExpiringSoon,
    ).toBe(true);
    expect(filters.prioritizeExpiring).toBe(true);

    const state = useRecipeStore.getState();
    expect(state.eligibleIngredientsCount).toBe(3);
    expect(state.expiringItemsCount).toBe(1);
    expect(state.recipes).toHaveLength(1);
  });

  it("não chama o provider quando não há ingredientes elegíveis", async () => {
    const searchRecipes = vi.fn();
    useRecipeStore.getState().setProvider({
      providerName: "supercook",
      normalizeIngredients: vi.fn(),
      searchRecipes,
      getRecipeDetails: vi.fn(),
    });

    await useRecipeStore.getState().fetchRecipes({
      stockItems: [makeStockItem({ quantidade: 0 })],
      freezerItems: [],
    });

    expect(searchRecipes).not.toHaveBeenCalled();
    expect(useRecipeStore.getState().recipes).toEqual([]);
    expect(useRecipeStore.getState().eligibleIngredientsCount).toBe(0);
  });

  it("persiste e remove favoritos via Supabase com rollback em erro", async () => {
    vi.mocked(favoriteRecipesService.saveFavoriteRecipe).mockResolvedValue({
      id: "fav-1",
      group_id: "g1",
      provider: "supercook",
      external_recipe_id: "r1",
      title: "Risoto",
      domain: "guiadacozinha.com.br",
      recipe_url: "https://guiadacozinha.com.br/risoto",
      image_url: null,
      metadata: {},
      created_by: "u1",
      created_at: "2027-01-01T00:00:00Z",
    });
    vi.mocked(favoriteRecipesService.removeFavoriteRecipe).mockRejectedValueOnce(
      new Error("Erro de permissão"),
    );

    const summary = {
      id: "r1",
      provider: "supercook",
      title: "Risoto",
      domain: "guiadacozinha.com.br",
      imageUrl: null,
      recipeUrl: "https://guiadacozinha.com.br/risoto",
      usedIngredients: ["arroz"],
      missingIngredients: ["vinho branco"],
      missingCount: 1,
      usesExpiringIngredient: false,
      hasVideo: false,
      tags: [],
    };

    const added = await useRecipeStore.getState().toggleFavorite("g1", "u1", summary);
    expect(added).toBe(true);
    expect(useRecipeStore.getState().favorites).toHaveLength(1);

    await expect(useRecipeStore.getState().toggleFavorite("g1", "u1", summary)).rejects.toThrow(
      "Erro de permissão",
    );
    // Rollback restaurou favorito
    expect(useRecipeStore.getState().favorites).toHaveLength(1);
  });

  it("adiciona ingredientes faltantes deduplicados na lista de compras", async () => {
    const addSpy = vi
      .spyOn(webData, "autoAddToShoppingList")
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    const result = await useRecipeStore
      .getState()
      .addMissingIngredientsToList("g1", ["Creme de leite", "creme de leite", "Cogumelos"]);

    expect(addSpy).toHaveBeenCalledTimes(2);
    expect(addSpy).toHaveBeenNthCalledWith(1, "g1", "Creme de leite", "Outros");
    expect(addSpy).toHaveBeenNthCalledWith(2, "g1", "Cogumelos", "Outros");
    expect(result).toEqual({
      addedCount: 1,
      alreadyInListCount: 1,
      addedNames: ["Creme de leite"],
    });
    expect(useRecipeStore.getState().addedShoppingItems["creme de leite"]).toBe(true);
    expect(useRecipeStore.getState().addedShoppingItems["cogumelos"]).toBe(true);
  });
});
