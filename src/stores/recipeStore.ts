import { create } from "zustand";
import type { FreezerItem } from "../domain/freezerRules";
import { autoAddToShoppingList, type StockItemRecord } from "../lib/webData";
import { extractProductParts } from "../services/brandDictionaryService";
import {
  listFavoriteRecipes,
  removeFavoriteRecipe,
  saveFavoriteRecipe,
  type FavoriteRecipeRecord,
} from "../services/favoriteRecipesService";
import {
  buildStockIngredientInputs,
  type RecipeDetails,
  type RecipeMatchMode,
  type RecipeProvider,
  type RecipeSummary,
  type StockIngredientSourceItem,
} from "../services/recipeProvider";
import { SuperCookRecipeProvider } from "../services/supercookRecipeProvider";
import type { ExpiryAlertWindow } from "../utils/stockStatus";

export interface RecipeUiFilters {
  mode: RecipeMatchMode;
  prioritizeExpiring: boolean;
  favoritesOnly: boolean;
  meal: string | null;
  diet: string | null;
  maxTimeMinutes: number | null;
  videoOnly: boolean;
}

export interface FetchRecipesParams {
  stockItems: readonly StockItemRecord[];
  freezerItems: readonly FreezerItem[];
  alertWindow?: Partial<ExpiryAlertWindow>;
}

export interface AddMissingToShoppingListResult {
  addedCount: number;
  alreadyInListCount: number;
  addedNames: string[];
}

export const DEFAULT_RECIPE_FILTERS: RecipeUiFilters = {
  mode: "all",
  prioritizeExpiring: true,
  favoritesOnly: false,
  meal: null,
  diet: null,
  maxTimeMinutes: null,
  videoOnly: false,
};

const createDefaultProvider = (): RecipeProvider => new SuperCookRecipeProvider();

let activeProvider: RecipeProvider = createDefaultProvider();
let fetchRequestSeq = 0;
let detailRequestSeq = 0;

const normalizeKey = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const mapStockAndFreezerToSourceItems = (
  stockItems: readonly StockItemRecord[],
  freezerItems: readonly FreezerItem[],
): StockIngredientSourceItem[] => {
  const mappedStock: StockIngredientSourceItem[] = stockItems.map((item) => ({
    id: item.id,
    nome: item.nome,
    produto_base: extractProductParts(item.nome).baseProduct || null,
    categoria: item.categoria ?? null,
    quantidade: item.quantidade,
    archived_at: item.archived_at ?? null,
    data_validade: item.data_validade ?? null,
    data_validade_alerta: item.data_validade_alerta ?? null,
    validade_nao_aplica: item.validade_nao_aplica ?? false,
    source: "stock",
  }));

  const mappedFreezer: StockIngredientSourceItem[] = freezerItems.map((item) => ({
    id: item.id,
    nome: item.nome,
    produto_base: extractProductParts(item.nome).baseProduct || null,
    quantidade: item.quantidade,
    status: item.status,
    validade_congelado: item.validade_congelado ?? null,
    limite_consumo_descongelado: item.limite_consumo_descongelado ?? null,
    source: "freezer",
  }));

  return [...mappedStock, ...mappedFreezer];
};

const buildFavoriteKey = (provider: string, externalId: string): string =>
  `${provider.trim()}::${externalId.trim()}`;

const resolveFavoriteRecipeUrl = (
  recipe: RecipeSummary,
  details?: RecipeDetails | null,
): string => {
  const detailUrl = details?.id === recipe.id ? details.recipeUrl?.trim() : "";
  if (detailUrl) return detailUrl;
  const summaryUrl = recipe.recipeUrl?.trim();
  if (summaryUrl) return summaryUrl;
  if (recipe.domain.trim()) {
    return `https://${recipe.domain.trim()}`;
  }
  return `https://www.supercook.com/#/recipe/${encodeURIComponent(recipe.id)}`;
};

/**
 * Converte um registro persistido de `favorite_recipes` em {@link RecipeSummary}
 * para exibição consistente no filtro "Favoritas" mesmo fora da página atual da busca.
 */
export const mapFavoriteRecordToSummary = (record: FavoriteRecipeRecord): RecipeSummary => {
  const meta = (record.metadata ?? {}) as Record<string, unknown>;
  const usedIngredients = Array.isArray(meta.usedIngredients)
    ? meta.usedIngredients.filter((v): v is string => typeof v === "string")
    : [];
  const missingIngredients = Array.isArray(meta.missingIngredients)
    ? meta.missingIngredients.filter((v): v is string => typeof v === "string")
    : [];
  const tags = Array.isArray(meta.tags)
    ? meta.tags.filter((v): v is string => typeof v === "string")
    : [];

  return {
    id: record.external_recipe_id,
    provider: record.provider,
    title: record.title,
    domain: record.domain ?? "",
    imageUrl: record.image_url,
    recipeUrl: record.recipe_url,
    usedIngredients,
    missingIngredients,
    missingCount: missingIngredients.length,
    usesExpiringIngredient: Boolean(meta.usesExpiringIngredient),
    hasVideo: Boolean(meta.hasVideo),
    tags,
    rating: typeof meta.rating === "number" ? meta.rating : null,
    timeInMinutes: typeof meta.timeInMinutes === "number" ? meta.timeInMinutes : null,
  };
};

interface RecipeState {
  recipes: RecipeSummary[];
  totalAvailableNow: number;
  totalPossibilities: number;
  normalizedIngredients: string[];
  expiringIngredients: string[];
  eligibleIngredientsCount: number;
  expiringItemsCount: number;
  loading: boolean;
  error: string | null;
  filters: RecipeUiFilters;
  selectedRecipe: RecipeSummary | null;
  recipeDetails: RecipeDetails | null;
  detailsLoading: boolean;
  detailsError: string | null;
  favorites: FavoriteRecipeRecord[];
  favoritesLoading: boolean;
  favoritePendingKeys: Record<string, boolean>;
  addedShoppingItems: Record<string, boolean>;
  addingToList: boolean;
  setProvider: (provider: RecipeProvider) => void;
  setFilters: (partial: Partial<RecipeUiFilters>) => void;
  resetFilters: () => void;
  fetchRecipes: (params: FetchRecipesParams) => Promise<void>;
  loadFavorites: (groupId: string) => Promise<void>;
  toggleFavorite: (
    groupId: string,
    userId: string | null,
    recipe: RecipeSummary,
    details?: RecipeDetails | null,
  ) => Promise<boolean>;
  openRecipeDetail: (recipe: RecipeSummary) => Promise<void>;
  closeRecipeDetail: () => void;
  addMissingIngredientsToList: (
    groupId: string,
    ingredientNames: readonly string[],
  ) => Promise<AddMissingToShoppingListResult>;
  clearRecipes: () => void;
}

export const useRecipeStore = create<RecipeState>((set, get) => ({
  recipes: [],
  totalAvailableNow: 0,
  totalPossibilities: 0,
  normalizedIngredients: [],
  expiringIngredients: [],
  eligibleIngredientsCount: 0,
  expiringItemsCount: 0,
  loading: false,
  error: null,
  filters: { ...DEFAULT_RECIPE_FILTERS },
  selectedRecipe: null,
  recipeDetails: null,
  detailsLoading: false,
  detailsError: null,
  favorites: [],
  favoritesLoading: false,
  favoritePendingKeys: {},
  addedShoppingItems: {},
  addingToList: false,

  setProvider: (provider: RecipeProvider): void => {
    activeProvider = provider;
  },

  setFilters: (partial: Partial<RecipeUiFilters>): void => {
    set((state) => ({
      filters: {
        ...state.filters,
        ...partial,
      },
    }));
  },

  resetFilters: (): void => {
    set((state) => ({
      filters: {
        ...DEFAULT_RECIPE_FILTERS,
        prioritizeExpiring: state.filters.prioritizeExpiring,
      },
    }));
  },

  fetchRecipes: async ({
    stockItems,
    freezerItems,
    alertWindow,
  }: FetchRecipesParams): Promise<void> => {
    const seq = ++fetchRequestSeq;
    const sourceItems = mapStockAndFreezerToSourceItems(stockItems, freezerItems);
    const ingredientInputs = buildStockIngredientInputs(sourceItems, { alertWindow });
    const expiringItemsCount = ingredientInputs.filter((item) => item.isExpiringSoon).length;

    set({
      eligibleIngredientsCount: ingredientInputs.length,
      expiringItemsCount,
      error: null,
    });

    if (ingredientInputs.length === 0) {
      set({
        recipes: [],
        totalAvailableNow: 0,
        totalPossibilities: 0,
        normalizedIngredients: [],
        expiringIngredients: [],
        loading: false,
        error: null,
      });
      return;
    }

    set({ loading: true, error: null });

    const { filters } = get();
    try {
      const result = await activeProvider.searchRecipes(ingredientInputs, {
        mode: filters.mode,
        prioritizeExpiring: filters.prioritizeExpiring,
        meal: filters.meal ?? undefined,
        diet: filters.diet ?? undefined,
        maxTimeMinutes: filters.maxTimeMinutes ?? undefined,
        videoOnly: filters.videoOnly,
      });

      if (seq !== fetchRequestSeq) {
        return;
      }

      set({
        recipes: result.recipes,
        totalAvailableNow: result.totalAvailableNow,
        totalPossibilities: result.totalPossibilities,
        normalizedIngredients: result.normalizedIngredients,
        expiringIngredients: result.expiringIngredients,
        loading: false,
        error: null,
      });
    } catch (err: unknown) {
      if (seq !== fetchRequestSeq) {
        return;
      }
      const message =
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : "Não foi possível carregar sugestões de receitas no momento.";
      set({
        loading: false,
        error: message,
      });
    }
  },

  loadFavorites: async (groupId: string): Promise<void> => {
    if (!groupId) {
      set({ favorites: [], favoritesLoading: false });
      return;
    }
    set({ favoritesLoading: true });
    try {
      const favorites = await listFavoriteRecipes(groupId);
      set({ favorites, favoritesLoading: false });
    } catch {
      set({ favoritesLoading: false });
    }
  },

  toggleFavorite: async (
    groupId: string,
    userId: string | null,
    recipe: RecipeSummary,
    details?: RecipeDetails | null,
  ): Promise<boolean> => {
    if (!groupId) {
      throw new Error("Selecione um grupo para favoritar receitas.");
    }

    const key = buildFavoriteKey(recipe.provider, recipe.id);
    const previousFavorites = get().favorites;
    const existing = previousFavorites.find(
      (fav) => fav.provider === recipe.provider && fav.external_recipe_id === recipe.id,
    );

    set((state) => ({
      favoritePendingKeys: { ...state.favoritePendingKeys, [key]: true },
    }));

    if (existing) {
      set((state) => ({
        favorites: state.favorites.filter(
          (fav) => !(fav.provider === recipe.provider && fav.external_recipe_id === recipe.id),
        ),
      }));

      try {
        await removeFavoriteRecipe(groupId, recipe.provider, recipe.id);
        set((state) => {
          const nextPending = { ...state.favoritePendingKeys };
          delete nextPending[key];
          return { favoritePendingKeys: nextPending };
        });
        return false;
      } catch (err) {
        set((state) => {
          const nextPending = { ...state.favoritePendingKeys };
          delete nextPending[key];
          return {
            favorites: previousFavorites,
            favoritePendingKeys: nextPending,
          };
        });
        throw err;
      }
    }

    const optimisticUrl = resolveFavoriteRecipeUrl(recipe, details ?? get().recipeDetails);
    const optimisticRecord: FavoriteRecipeRecord = {
      id: `optimistic-${recipe.provider}-${recipe.id}`,
      group_id: groupId,
      provider: recipe.provider,
      external_recipe_id: recipe.id,
      title: recipe.title,
      domain: recipe.domain || null,
      recipe_url: optimisticUrl,
      image_url: recipe.imageUrl,
      metadata: {
        usedIngredients: recipe.usedIngredients,
        missingIngredients: recipe.missingIngredients,
        usesExpiringIngredient: recipe.usesExpiringIngredient,
        hasVideo: recipe.hasVideo,
        tags: recipe.tags,
        rating: details?.rating ?? recipe.rating ?? null,
        timeInMinutes: details?.timeInMinutes ?? recipe.timeInMinutes ?? null,
      },
      created_by: userId,
      created_at: new Date().toISOString(),
    };

    set((state) => ({
      favorites: [optimisticRecord, ...state.favorites],
    }));

    try {
      let resolvedDetails = details ?? (get().recipeDetails?.id === recipe.id ? get().recipeDetails : null);
      if (!resolvedDetails && !recipe.recipeUrl) {
        try {
          resolvedDetails = await activeProvider.getRecipeDetails(recipe.id);
        } catch {
          // Mantém fallback seguro quando detalhes externos falham
        }
      }

      const saved = await saveFavoriteRecipe({
        groupId,
        provider: recipe.provider,
        externalRecipeId: recipe.id,
        title: recipe.title,
        domain: recipe.domain || null,
        recipeUrl: resolveFavoriteRecipeUrl(recipe, resolvedDetails),
        imageUrl: resolvedDetails?.imageUrl ?? recipe.imageUrl,
        metadata: {
          usedIngredients: recipe.usedIngredients,
          missingIngredients: recipe.missingIngredients,
          usesExpiringIngredient: recipe.usesExpiringIngredient,
          hasVideo: recipe.hasVideo,
          tags: resolvedDetails?.tags?.length ? resolvedDetails.tags : recipe.tags,
          rating: resolvedDetails?.rating ?? recipe.rating ?? null,
          timeInMinutes: resolvedDetails?.timeInMinutes ?? recipe.timeInMinutes ?? null,
        },
        createdBy: userId,
      });

      set((state) => {
        const nextPending = { ...state.favoritePendingKeys };
        delete nextPending[key];
        return {
          favorites: [
            saved,
            ...state.favorites.filter(
              (fav) => !(fav.provider === recipe.provider && fav.external_recipe_id === recipe.id),
            ),
          ],
          favoritePendingKeys: nextPending,
        };
      });
      return true;
    } catch (err) {
      set((state) => {
        const nextPending = { ...state.favoritePendingKeys };
        delete nextPending[key];
        return {
          favorites: previousFavorites,
          favoritePendingKeys: nextPending,
        };
      });
      throw err;
    }
  },

  openRecipeDetail: async (recipe: RecipeSummary): Promise<void> => {
    const seq = ++detailRequestSeq;
    set({
      selectedRecipe: recipe,
      recipeDetails: null,
      detailsLoading: true,
      detailsError: null,
    });

    try {
      const details = await activeProvider.getRecipeDetails(recipe.id);
      if (seq !== detailRequestSeq) {
        return;
      }
      set({
        recipeDetails: details,
        detailsLoading: false,
        detailsError: null,
      });
    } catch (err: unknown) {
      if (seq !== detailRequestSeq) {
        return;
      }
      const message =
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : "Não foi possível carregar os detalhes completos da receita.";
      set({
        detailsLoading: false,
        detailsError: message,
      });
    }
  },

  closeRecipeDetail: (): void => {
    detailRequestSeq++;
    set({
      selectedRecipe: null,
      recipeDetails: null,
      detailsLoading: false,
      detailsError: null,
    });
  },

  addMissingIngredientsToList: async (
    groupId: string,
    ingredientNames: readonly string[],
  ): Promise<AddMissingToShoppingListResult> => {
    if (!groupId) {
      throw new Error("Selecione um grupo para adicionar itens à lista.");
    }

    const seen = new Set<string>();
    const uniqueNames: string[] = [];
    for (const raw of ingredientNames) {
      const trimmed = raw.trim();
      const key = normalizeKey(trimmed);
      if (!trimmed || !key || seen.has(key)) continue;
      seen.add(key);
      uniqueNames.push(trimmed);
    }

    if (uniqueNames.length === 0) {
      return { addedCount: 0, alreadyInListCount: 0, addedNames: [] };
    }

    set({ addingToList: true });
    let addedCount = 0;
    let alreadyInListCount = 0;
    const addedNames: string[] = [];
    const addedKeys: Record<string, boolean> = {};

    try {
      for (const name of uniqueNames) {
        const inserted = await autoAddToShoppingList(groupId, name, "Outros");
        addedKeys[normalizeKey(name)] = true;
        if (inserted) {
          addedCount += 1;
          addedNames.push(name);
        } else {
          alreadyInListCount += 1;
        }
      }

      set((state) => ({
        addingToList: false,
        addedShoppingItems: {
          ...state.addedShoppingItems,
          ...addedKeys,
        },
      }));

      return { addedCount, alreadyInListCount, addedNames };
    } catch (err) {
      set({ addingToList: false });
      throw err;
    }
  },

  clearRecipes: (): void => {
    fetchRequestSeq++;
    detailRequestSeq++;
    activeProvider = createDefaultProvider();
    set({
      recipes: [],
      totalAvailableNow: 0,
      totalPossibilities: 0,
      normalizedIngredients: [],
      expiringIngredients: [],
      eligibleIngredientsCount: 0,
      expiringItemsCount: 0,
      loading: false,
      error: null,
      filters: { ...DEFAULT_RECIPE_FILTERS },
      selectedRecipe: null,
      recipeDetails: null,
      detailsLoading: false,
      detailsError: null,
      favorites: [],
      favoritesLoading: false,
      favoritePendingKeys: {},
      addedShoppingItems: {},
      addingToList: false,
    });
  },
}));
