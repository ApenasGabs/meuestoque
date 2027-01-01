import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listFavoriteRecipes,
  removeFavoriteRecipe,
  saveFavoriteRecipe,
} from "./favoriteRecipesService";

const { fromMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
}));

vi.mock("../lib/supabase", () => ({
  supabase: {
    from: fromMock,
  },
}));

describe("favoriteRecipesService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists favorite recipes ordered by created_at desc", async () => {
    const orderMock = vi.fn().mockResolvedValue({
      data: [
        {
          id: "fav-1",
          group_id: "g-1",
          provider: "supercook",
          external_recipe_id: "r-1",
          title: "Omelete Rápido",
          domain: "tudogostoso.com.br",
          recipe_url: "https://tudogostoso.com.br/receita/1",
          image_url: null,
          metadata: {},
          created_by: "u-1",
          created_at: "2027-01-01T00:00:00Z",
        },
      ],
      error: null,
    });
    const eqMock = vi.fn(() => ({ order: orderMock }));
    const selectMock = vi.fn(() => ({ eq: eqMock }));
    fromMock.mockReturnValue({ select: selectMock });

    const items = await listFavoriteRecipes("g-1");
    expect(fromMock).toHaveBeenCalledWith("favorite_recipes");
    expect(eqMock).toHaveBeenCalledWith("group_id", "g-1");
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("Omelete Rápido");
  });

  it("upserts favorite recipe idempotently on (group_id, provider, external_recipe_id)", async () => {
    const singleMock = vi.fn().mockResolvedValue({
      data: {
        id: "fav-1",
        group_id: "g-1",
        provider: "supercook",
        external_recipe_id: "r-1",
        title: "Omelete",
        domain: "tudogostoso.com.br",
        recipe_url: "https://tudogostoso.com.br/receita/1",
        image_url: null,
        metadata: { timeInMinutes: 10 },
        created_by: "u-1",
        created_at: "2027-01-01T00:00:00Z",
      },
      error: null,
    });
    const selectMock = vi.fn(() => ({ single: singleMock }));
    const upsertMock = vi.fn(() => ({ select: selectMock }));
    fromMock.mockReturnValue({ upsert: upsertMock });

    const saved = await saveFavoriteRecipe({
      groupId: "g-1",
      provider: "supercook",
      externalRecipeId: "r-1",
      title: "Omelete",
      domain: "tudogostoso.com.br",
      recipeUrl: "https://tudogostoso.com.br/receita/1",
      metadata: { timeInMinutes: 10 },
    });

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        group_id: "g-1",
        provider: "supercook",
        external_recipe_id: "r-1",
        title: "Omelete",
      }),
      { onConflict: "group_id,provider,external_recipe_id" },
    );
    expect(saved.id).toBe("fav-1");
  });

  it("deletes favorite recipe by group_id, provider and external_recipe_id", async () => {
    const eqExtMock = vi.fn().mockResolvedValue({ error: null });
    const eqProvMock = vi.fn(() => ({ eq: eqExtMock }));
    const eqGroupMock = vi.fn(() => ({ eq: eqProvMock }));
    const deleteMock = vi.fn(() => ({ eq: eqGroupMock }));
    fromMock.mockReturnValue({ delete: deleteMock });

    await removeFavoriteRecipe("g-1", "supercook", "r-1");
    expect(fromMock).toHaveBeenCalledWith("favorite_recipes");
    expect(eqGroupMock).toHaveBeenCalledWith("group_id", "g-1");
    expect(eqProvMock).toHaveBeenCalledWith("provider", "supercook");
    expect(eqExtMock).toHaveBeenCalledWith("external_recipe_id", "r-1");
  });
});
