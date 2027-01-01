import { describe, expect, it, vi } from "vitest";
import type { RecipeProvider } from "../../services/recipeProvider";
import { registerRecipeTools } from "./recipes";

const setupRecipeTools = (recipeProvider?: RecipeProvider) => {
  const tools: Record<
    string,
    (
      args: Record<string, unknown>,
      extra: unknown,
    ) => Promise<{ isError?: boolean; content: { type: string; text: string }[] }>
  > = {};
  const mockServer = {
    registerTool: vi.fn((name: string, _config: unknown, handler: unknown) => {
      tools[name] = handler as (
        args: Record<string, unknown>,
        extra: unknown,
      ) => Promise<{ isError?: boolean; content: { type: string; text: string }[] }>;
    }),
  };
  registerRecipeTools(mockServer, { recipeProvider });
  return { tools };
};

describe("MCP Recipe Tools (suggest_recipes_from_stock)", () => {
  it("combines active stock_items and freezer_items, prioritizes expiring items, and delegates to RecipeProvider", async () => {
    const searchRecipesMock = vi.fn().mockResolvedValue({
      provider: "supercook",
      recipes: [
        {
          id: "rec-1",
          provider: "supercook",
          title: "Frango Grelhado com Leite",
          domain: "tudogostoso.com.br",
          imageUrl: "https://i2.supercook.com/rec-1.jpg",
          recipeUrl: null,
          usedIngredients: ["frango", "leite"],
          missingIngredients: ["alho"],
          missingCount: 1,
          usesExpiringIngredient: true,
          hasVideo: false,
          tags: ["almoço"],
        },
      ],
      totalAvailableNow: 0,
      totalPossibilities: 12,
      normalizedIngredients: ["frango", "leite"],
      expiringIngredients: ["frango"],
    });

    const mockProvider: RecipeProvider = {
      providerName: "supercook",
      normalizeIngredients: vi.fn().mockResolvedValue(["frango", "leite"]),
      searchRecipes: searchRecipesMock,
      getRecipeDetails: vi.fn(),
    };

    const { tools } = setupRecipeTools(mockProvider);

    const tomorrowIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn().mockResolvedValue({
                data: [{ expiry_alert_days: 7, expiry_alert_hours: 24 }],
                error: null,
              }),
            })),
          };
        }
        if (table === "stock_items") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                gt: vi.fn(() => ({
                  is: vi.fn().mockResolvedValue({
                    data: [
                      {
                        id: "s1",
                        nome: "Leite Integral 1L",
                        quantidade: 2,
                        data_validade_alerta: "2027-12-30",
                        validade_nao_aplica: false,
                        archived_at: null,
                        product_catalog: { produto_base: "Leite" },
                      },
                    ],
                    error: null,
                  }),
                })),
              })),
            })),
          };
        }
        if (table === "freezer_items") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                gt: vi.fn(() => ({
                  in: vi.fn().mockResolvedValue({
                    data: [
                      {
                        id: "f1",
                        nome: "Peito de Frango 1kg",
                        quantidade: 1,
                        status: "congelado",
                        validade_congelado: tomorrowIso,
                        limite_consumo_descongelado: null,
                      },
                    ],
                    error: null,
                  }),
                })),
              })),
            })),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      }),
    };

    const res = await tools["suggest_recipes_from_stock"](
      { mode: "missing_one", prioritize_expiring: true, limit: 5 },
      {
        authInfo: {
          userId: "u1",
          groups: [{ id: "g1", nome: "Casa" }],
          scopes: ["read"],
          supabase: fakeSupabase,
        },
      },
    );

    expect(res.isError).toBeUndefined();
    expect(searchRecipesMock).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ term: "Leite", source: "stock", isExpiringSoon: false }),
        expect.objectContaining({ term: "Peito de Frango", source: "freezer", isExpiringSoon: true }),
      ]),
      expect.objectContaining({
        mode: "missing_one",
        prioritizeExpiring: true,
        limit: 5,
      }),
    );

    const parsed = JSON.parse(res.content[0].text) as {
      total_ingredients: number;
      returned: number;
      recipes: Array<{ id: string; uses_expiring_ingredient: boolean; missing_count: number }>;
    };
    expect(parsed.total_ingredients).toBe(2);
    expect(parsed.returned).toBe(1);
    expect(parsed.recipes[0]).toMatchObject({
      id: "rec-1",
      uses_expiring_ingredient: true,
      missing_count: 1,
    });
  });

  it("returns empty recipes gracefully when no active stock or freezer items exist", async () => {
    const mockProvider: RecipeProvider = {
      providerName: "supercook",
      normalizeIngredients: vi.fn(),
      searchRecipes: vi.fn(),
      getRecipeDetails: vi.fn(),
    };
    const { tools } = setupRecipeTools(mockProvider);

    const fakeSupabase = {
      from: vi.fn(() => {
        const empty = Promise.resolve({ data: [], error: null });
        const builder = {
          select: () => builder,
          eq: () => builder,
          gt: () => builder,
          is: () => empty,
          in: () => empty,
          then: empty.then.bind(empty),
        };
        return builder;
      }),
    };

    const res = await tools["suggest_recipes_from_stock"](
      {},
      {
        authInfo: {
          userId: "u1",
          groups: [{ id: "g1", nome: "Casa" }],
          scopes: ["read"],
          supabase: fakeSupabase,
        },
      },
    );

    expect(res.isError).toBeUndefined();
    expect(mockProvider.searchRecipes).not.toHaveBeenCalled();
    const parsed = JSON.parse(res.content[0].text) as { total_ingredients: number; recipes: unknown[] };
    expect(parsed.total_ingredients).toBe(0);
    expect(parsed.recipes).toEqual([]);
  });

  it("returns friendly RECIPES_UNAVAILABLE error when provider fails", async () => {
    const mockProvider: RecipeProvider = {
      providerName: "supercook",
      normalizeIngredients: vi.fn(),
      searchRecipes: vi.fn().mockRejectedValue(new Error("Serviço de receitas temporariamente indisponível.")),
      getRecipeDetails: vi.fn(),
    };
    const { tools } = setupRecipeTools(mockProvider);

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "stock_items") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                gt: vi.fn(() => ({
                  is: vi.fn().mockResolvedValue({
                    data: [{ id: "s1", nome: "Arroz", quantidade: 1 }],
                    error: null,
                  }),
                })),
              })),
            })),
          };
        }
        const empty = Promise.resolve({ data: [], error: null });
        const builder = {
          select: () => builder,
          eq: () => builder,
          gt: () => builder,
          is: () => empty,
          in: () => empty,
          then: empty.then.bind(empty),
        };
        return builder;
      }),
    };

    const res = await tools["suggest_recipes_from_stock"](
      {},
      {
        authInfo: {
          userId: "u1",
          groups: [{ id: "g1", nome: "Casa" }],
          scopes: ["read"],
          supabase: fakeSupabase,
        },
      },
    );

    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[INTERNAL_ERROR]");
  });

  it("sanitizes NFC-e noise/brands and excludes non-culinary items when product_catalog.produto_base is null", async () => {
    const searchRecipesMock = vi.fn().mockResolvedValue({
      provider: "supercook",
      recipes: [],
      totalAvailableNow: 0,
      totalPossibilities: 0,
      normalizedIngredients: [],
      expiringIngredients: [],
    });

    const mockProvider: RecipeProvider = {
      providerName: "supercook",
      normalizeIngredients: vi.fn().mockResolvedValue([]),
      searchRecipes: searchRecipesMock,
      getRecipeDetails: vi.fn(),
    };
    const { tools } = setupRecipeTools(mockProvider);

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "stock_items") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                gt: vi.fn(() => ({
                  is: vi.fn().mockResolvedValue({
                    data: [
                      {
                        id: "s1",
                        nome: "*K* FEIJAO PRETO TIPO 1 ROSALITO 1Kg",
                        categoria: "Mercearia",
                        quantidade: 1,
                        product_catalog: { produto_base: null },
                      },
                      {
                        id: "s2",
                        nome: "Sal Refinado Lebre 1kg",
                        categoria: "Mercearia",
                        quantidade: 1,
                        product_catalog: null,
                      },
                      {
                        id: "s3",
                        nome: "Arroz Tipo 1 Namorado 5kg",
                        categoria: "Mercearia",
                        quantidade: 1,
                        product_catalog: { produto_base: null },
                      },
                      {
                        id: "s4",
                        nome: "Detergente Neutro Ypê 500ml",
                        categoria: "Limpeza",
                        quantidade: 2,
                        product_catalog: { produto_base: "Detergente" },
                      },
                      {
                        id: "s5",
                        nome: "Papel Toalha",
                        categoria: null,
                        quantidade: 1,
                        product_catalog: null,
                      },
                    ],
                    error: null,
                  }),
                })),
              })),
            })),
          };
        }
        const empty = Promise.resolve({ data: [], error: null });
        const builder = {
          select: () => builder,
          eq: () => builder,
          gt: () => builder,
          is: () => empty,
          in: () => empty,
          then: empty.then.bind(empty),
        };
        return builder;
      }),
    };

    const res = await tools["suggest_recipes_from_stock"](
      {},
      {
        authInfo: {
          userId: "u1",
          groups: [{ id: "g1", nome: "Casa" }],
          scopes: ["read"],
          supabase: fakeSupabase,
        },
      },
    );

    expect(res.isError).toBeUndefined();
    expect(searchRecipesMock).toHaveBeenCalledTimes(1);
    const terms = searchRecipesMock.mock.calls[0][0].map((i: { term: string }) =>
      i.term.toLowerCase(),
    );
    expect(terms).toEqual(["feijao preto", "sal refinado", "arroz"]);
  });
});
