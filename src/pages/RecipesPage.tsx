import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import {
  ExclamationCircleOutlined,
  LeftOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { Alert } from "../components/Alert/Alert";
import { ChefHatIcon } from "../components/Icons/RecipeIcons";
import { Skeleton } from "../components/Skeleton/Skeleton";
import { Toast } from "../components/Toast/Toast";
import { RecipeCard } from "../features/recipes/components/RecipeCard";
import { RecipeDetailDrawer } from "../features/recipes/components/RecipeDetailDrawer";
import { RecipeFiltersBar } from "../features/recipes/components/RecipeFiltersBar";
import { useIsDesktop } from "../hooks/useIsDesktop";
import type { RecipeDetails, RecipeSummary } from "../services/recipeProvider";
import { useAuthStore } from "../stores/authStore";
import { useExpiryAlertStore } from "../stores/expiryAlertStore";
import { useFreezerStore } from "../stores/freezerStore";
import { useGroupStore } from "../stores/groupStore";
import { mapFavoriteRecordToSummary, useRecipeStore } from "../stores/recipeStore";
import { useStockStore } from "../stores/stockStore";

const normalizeComparable = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const hasAnyActiveFilter = (filters: {
  mode: string;
  favoritesOnly: boolean;
  meal: string | null;
  diet: string | null;
  maxTimeMinutes: number | null;
  videoOnly: boolean;
}): boolean =>
  filters.mode !== "all" ||
  filters.favoritesOnly ||
  Boolean(filters.meal) ||
  Boolean(filters.diet) ||
  Boolean(filters.maxTimeMinutes) ||
  filters.videoOnly;

/**
 * Página principal do módulo "O que Cozinhar" (/recipes).
 * Combina itens ativos de estoque + freezer, prioriza vencimentos via toggle `focus`,
 * permite favoritar receitas (Supabase), abrir detalhes e enviar faltantes à lista de compras.
 */
export const RecipesPage = (): ReactElement => {
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const groupId = useGroupStore((state) => state.groupId);
  const userId = useAuthStore((state) => state.userId);

  const stockItems = useStockStore((state) => state.items);
  const fetchStockItems = useStockStore((state) => state.fetchItems);

  const freezerItems = useFreezerStore((state) => state.items);
  const fetchFreezerItems = useFreezerStore((state) => state.fetchItems);

  const expiryAlertDays = useExpiryAlertStore((state) => state.expiryAlertDays);
  const expiryAlertHours = useExpiryAlertStore((state) => state.expiryAlertHours);

  const recipes = useRecipeStore((state) => state.recipes);
  const eligibleIngredientsCount = useRecipeStore((state) => state.eligibleIngredientsCount);
  const expiringItemsCount = useRecipeStore((state) => state.expiringItemsCount);
  const expiringIngredients = useRecipeStore((state) => state.expiringIngredients);
  const loading = useRecipeStore((state) => state.loading);
  const error = useRecipeStore((state) => state.error);
  const filters = useRecipeStore((state) => state.filters);
  const favorites = useRecipeStore((state) => state.favorites);
  const favoritePendingKeys = useRecipeStore((state) => state.favoritePendingKeys);
  const selectedRecipe = useRecipeStore((state) => state.selectedRecipe);
  const recipeDetails = useRecipeStore((state) => state.recipeDetails);
  const detailsLoading = useRecipeStore((state) => state.detailsLoading);
  const detailsError = useRecipeStore((state) => state.detailsError);
  const addedShoppingItems = useRecipeStore((state) => state.addedShoppingItems);
  const addingToList = useRecipeStore((state) => state.addingToList);

  const setFilters = useRecipeStore((state) => state.setFilters);
  const resetFilters = useRecipeStore((state) => state.resetFilters);
  const fetchRecipes = useRecipeStore((state) => state.fetchRecipes);
  const loadFavorites = useRecipeStore((state) => state.loadFavorites);
  const toggleFavorite = useRecipeStore((state) => state.toggleFavorite);
  const openRecipeDetail = useRecipeStore((state) => state.openRecipeDetail);
  const closeRecipeDetail = useRecipeStore((state) => state.closeRecipeDetail);
  const addMissingIngredientsToList = useRecipeStore(
    (state) => state.addMissingIngredientsToList,
  );

  const loadedGroupIdRef = useRef<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error" | "info" | "warning";
  } | null>(null);

  useEffect(() => {
    if (!groupId) {
      loadedGroupIdRef.current = null;
      navigate("/group");
      return;
    }
    if (loadedGroupIdRef.current === groupId) {
      return;
    }
    loadedGroupIdRef.current = groupId;
    void fetchStockItems(groupId, { includeArchived: true });
    void fetchFreezerItems(groupId);
    void loadFavorites(groupId);
  }, [groupId, navigate, fetchStockItems, fetchFreezerItems, loadFavorites]);

  const groupStockItems = useMemo(
    () => (groupId ? stockItems.filter((item) => item.group_id === groupId) : []),
    [stockItems, groupId],
  );

  const groupFreezerItems = useMemo(
    () => (groupId ? freezerItems.filter((item) => item.group_id === groupId) : []),
    [freezerItems, groupId],
  );

  useEffect(() => {
    if (!groupId) return;
    void fetchRecipes({
      stockItems: groupStockItems,
      freezerItems: groupFreezerItems,
      alertWindow: { days: expiryAlertDays, hours: expiryAlertHours },
    });
  }, [
    groupId,
    groupStockItems,
    groupFreezerItems,
    expiryAlertDays,
    expiryAlertHours,
    filters.mode,
    filters.prioritizeExpiring,
    filters.meal,
    filters.diet,
    filters.maxTimeMinutes,
    filters.videoOnly,
    fetchRecipes,
  ]);

  const favoriteKeys = useMemo(() => {
    return new Set(
      favorites.map((fav) => `${fav.provider.trim()}::${fav.external_recipe_id.trim()}`),
    );
  }, [favorites]);

  const expiringNormalizedSet = useMemo(() => {
    return new Set(expiringIngredients.map(normalizeComparable));
  }, [expiringIngredients]);

  const displayedRecipes = useMemo<RecipeSummary[]>(() => {
    if (!filters.favoritesOnly) {
      return recipes;
    }

    const fromSearch = recipes.filter((recipe) =>
      favoriteKeys.has(`${recipe.provider}::${recipe.id}`),
    );
    const seenIds = new Set(fromSearch.map((recipe) => `${recipe.provider}::${recipe.id}`));

    const extraFavorites = favorites
      .filter((fav) => !seenIds.has(`${fav.provider}::${fav.external_recipe_id}`))
      .map(mapFavoriteRecordToSummary)
      .filter((recipe) => {
        if (filters.mode === "ready" && recipe.missingCount !== 0) return false;
        if (filters.mode === "missing_one" && recipe.missingCount !== 1) return false;
        if (filters.videoOnly && !recipe.hasVideo) return false;
        if (
          filters.maxTimeMinutes &&
          recipe.timeInMinutes != null &&
          recipe.timeInMinutes > filters.maxTimeMinutes
        ) {
          return false;
        }
        return true;
      });

    return [...fromSearch, ...extraFavorites];
  }, [recipes, favorites, favoriteKeys, filters]);

  const handleRetry = useCallback(() => {
    void fetchRecipes({
      stockItems: groupStockItems,
      freezerItems: groupFreezerItems,
      alertWindow: { days: expiryAlertDays, hours: expiryAlertHours },
    });
  }, [fetchRecipes, groupStockItems, groupFreezerItems, expiryAlertDays, expiryAlertHours]);

  const handleToggleFavorite = useCallback(
    (recipe: RecipeSummary, details?: RecipeDetails | null) => {
      if (!groupId) return;
      void toggleFavorite(groupId, userId, recipe, details)
        .then((isNowFavorite) => {
          setToast({
            message: isNowFavorite
              ? `${recipe.title} salva nos favoritos!`
              : `${recipe.title} removida dos favoritos.`,
            type: isNowFavorite ? "success" : "info",
          });
        })
        .catch((err) => {
          setToast({
            message:
              err instanceof Error ? err.message : "Não foi possível atualizar favoritos.",
            type: "error",
          });
        });
    },
    [groupId, userId, toggleFavorite],
  );

  const handleAddIngredientsToList = useCallback(
    (names: readonly string[]) => {
      if (!groupId) return;
      void addMissingIngredientsToList(groupId, names)
        .then(({ addedCount, alreadyInListCount }) => {
          if (addedCount > 0) {
            setToast({
              message: `${addedCount} ${
                addedCount === 1 ? "item adicionado" : "itens adicionados"
              } à lista de compras!`,
              type: "success",
            });
          } else if (alreadyInListCount > 0) {
            setToast({
              message:
                alreadyInListCount === 1
                  ? "Ingrediente já está na lista de compras."
                  : "Ingredientes já estão na lista de compras.",
              type: "info",
            });
          }
        })
        .catch((err) => {
          setToast({
            message:
              err instanceof Error
                ? err.message
                : "Erro ao adicionar ingredientes à lista de compras.",
            type: "error",
          });
        });
    },
    [groupId, addMissingIngredientsToList],
  );

  const handleBack = (): void => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      navigate(-1);
    } else {
      navigate("/stock");
    }
  };

  if (!groupId) {
    return <Alert type="warning">Selecione um grupo para acessar as receitas.</Alert>;
  }

  const activeFiltersExist = hasAnyActiveFilter(filters);
  const isInitialLoading = loading && recipes.length === 0;
  const showEmptyState = !loading && !error && displayedRecipes.length === 0;

  return (
    <div className="bg-base-200 flex flex-col min-h-full">
      {/* Subheader mobile (< 1024px) */}
      {!isDesktop && (
        <div className="bg-base-100 border-b border-base-300 px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Voltar"
              data-testid="recipes-back-button"
              className="btn btn-ghost btn-circle btn-sm min-h-11 min-w-11 text-base-content"
            >
              <LeftOutlined />
            </button>
            <h1
              className="text-base sm:text-lg font-bold text-base-content truncate"
              data-testid="recipes-heading"
            >
              O que cozinhar
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            aria-label="Mais filtros"
            data-testid="recipes-mobile-filters-button"
            className="btn btn-ghost btn-circle btn-sm min-h-11 min-w-11 md:hidden text-base-content"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              className="w-5 h-5"
              aria-hidden="true"
            >
              <path d="M4 6h16" />
              <path d="M7 12h10" />
              <path d="M10 18h4" />
            </svg>
          </button>
        </div>
      )}

      <div className="flex-1 max-w-6xl mx-auto w-full p-3 sm:p-4 lg:p-6 space-y-4 pb-28">
        {isInitialLoading ? (
          <div className="space-y-4" data-testid="recipes-loading-state">
            <Skeleton variant="rect" height="5.5rem" className="rounded-2xl" />
            <div className="flex gap-2">
              <Skeleton variant="rect" width="8.5rem" height="2.25rem" className="rounded-full" />
              <Skeleton variant="rect" width="5.5rem" height="2.25rem" className="rounded-full" />
              <Skeleton variant="rect" width="6.5rem" height="2.25rem" className="rounded-full" />
            </div>
            <p className="text-center text-xs sm:text-sm text-base-content/70 py-1">
              Buscando receitas com o seu estoque...
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {Array.from({ length: 3 }, (_, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-base-300 bg-base-100 p-4 space-y-3"
                >
                  <Skeleton variant="rect" height="7.5rem" className="rounded-xl" />
                  <Skeleton variant="text" lines={2} />
                </div>
              ))}
            </div>
          </div>
        ) : error ? (
          <div className="py-6 sm:py-10" data-testid="recipes-error-state">
            <div className="rounded-2xl border border-error/50 bg-base-100 p-6 sm:p-8 max-w-md mx-auto text-center space-y-4 shadow-xs">
              <div className="w-14 h-14 rounded-full bg-error/15 text-error flex items-center justify-center mx-auto">
                <ExclamationCircleOutlined className="text-2xl" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base sm:text-lg font-bold text-base-content">
                  Receitas indisponíveis no momento
                </h2>
                <p className="text-xs sm:text-sm text-base-content/75">
                  Não conseguimos falar com o serviço de receitas. Seu estoque continua funcionando
                  normalmente.
                </p>
              </div>
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleRetry}
                  data-testid="recipes-error-retry"
                  className="btn btn-primary w-full min-h-11 rounded-xl gap-2 font-semibold"
                >
                  <ReloadOutlined aria-hidden="true" />
                  <span>Tentar novamente</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/stock")}
                  data-testid="recipes-error-go-stock"
                  className="btn btn-outline btn-primary recipe-outline-primary w-full min-h-11 rounded-xl font-semibold"
                >
                  Ir para o estoque
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Hero Summary + Toggle Priorizar itens vencendo */}
            {(!showEmptyState || eligibleIngredientsCount > 0) && (
              <div className="flex flex-col md:flex-row md:items-stretch gap-3">
                {!showEmptyState && (
                  <div
                    className="flex-1 rounded-2xl bg-primary text-primary-content p-4 flex items-center gap-3.5 shadow-xs"
                    data-testid="recipes-summary-banner"
                  >
                    <div
                      className="w-12 h-12 rounded-full bg-white text-primary flex items-center justify-center shrink-0 shadow-xs"
                      aria-hidden="true"
                    >
                      <ChefHatIcon className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <p
                        className="text-xl sm:text-2xl font-bold leading-tight tabular-nums"
                        data-testid="recipes-summary-count"
                      >
                        {displayedRecipes.length}{" "}
                        {displayedRecipes.length === 1 ? "receita" : "receitas"}
                      </p>
                      <p className="text-xs sm:text-sm mt-0.5">
                        Você pode fazer com {eligibleIngredientsCount}{" "}
                        {eligibleIngredientsCount === 1 ? "item" : "itens"} do estoque
                      </p>
                    </div>
                  </div>
                )}

                {/* Toggle Priorizar itens vencendo — visible whenever there are eligible ingredients */}
                {eligibleIngredientsCount > 0 && (
                  <label
                    className={`rounded-2xl border border-base-300 bg-base-100 p-4 flex items-center justify-between gap-3 cursor-pointer ${
                      showEmptyState ? "w-full" : "md:min-w-[300px] lg:min-w-[360px]"
                    }`}
                    data-testid="recipes-prioritize-expiring-card"
                  >
                    <div className="min-w-0">
                      <span className="text-sm font-semibold text-base-content block">
                        Priorizar itens vencendo
                      </span>
                      <span className="text-xs text-base-content/70 block mt-0.5">
                        {expiringItemsCount > 0
                          ? `${expiringItemsCount} ${
                              expiringItemsCount === 1 ? "item vence" : "itens vencem"
                            } em até ${expiryAlertDays} dias`
                          : "Nenhum item próximo do vencimento"}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      className="toggle toggle-primary shrink-0"
                      checked={filters.prioritizeExpiring}
                      onChange={(event) =>
                        setFilters({ prioritizeExpiring: event.target.checked })
                      }
                      aria-label="Priorizar itens vencendo"
                      data-testid="recipes-prioritize-expiring-toggle"
                    />
                  </label>
                )}
              </div>
            )}

            {/* Barra de Filtros */}
            {(eligibleIngredientsCount > 0 || activeFiltersExist || favorites.length > 0) && (
              <RecipeFiltersBar
                filters={filters}
                mobileSheetOpen={mobileFiltersOpen}
                onOpenMobileSheet={() => setMobileFiltersOpen(true)}
                onCloseMobileSheet={() => setMobileFiltersOpen(false)}
                onChangeFilters={setFilters}
                onResetFilters={resetFilters}
              />
            )}

            {loading && recipes.length > 0 && (
              <div className="flex items-center gap-2 text-xs text-base-content/70">
                <span className="loading loading-spinner loading-xs text-primary" />
                <span>Atualizando sugestões...</span>
              </div>
            )}

            {showEmptyState ? (
              <div className="py-4 sm:py-8" data-testid="recipes-empty-state">
                <div className="rounded-2xl border border-base-300 bg-base-100 p-6 sm:p-8 max-w-md mx-auto text-center space-y-4 shadow-xs">
                  <div className="w-14 h-14 rounded-full archive-surface border flex items-center justify-center mx-auto">
                    <ChefHatIcon className="w-7 h-7" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-base sm:text-lg font-bold text-base-content">
                      Nenhuma receita encontrada
                    </h2>
                    <p className="text-xs sm:text-sm text-base-content/75">
                      {eligibleIngredientsCount === 0
                        ? "Seu estoque e freezer ainda não têm itens ativos com quantidade maior que zero para sugerir receitas."
                        : filters.prioritizeExpiring && expiringItemsCount > 0
                          ? 'Nenhuma receita combina com os filtros atuais. Experimente desligar o toggle "Priorizar itens vencendo" logo acima, limpar os filtros ou adicionar mais ingredientes.'
                          : "Nenhuma receita combina com os filtros e os itens do seu estoque. Tente remover filtros ou adicionar mais ingredientes."}
                    </p>
                  </div>
                  <div className="space-y-2.5 pt-1">
                    {activeFiltersExist && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        data-testid="recipes-empty-clear-filters"
                        className="btn btn-primary w-full min-h-11 rounded-xl font-semibold"
                      >
                        Limpar filtros
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate("/stock")}
                      data-testid="recipes-empty-go-stock"
                      className={`btn w-full min-h-11 rounded-xl font-semibold ${
                        activeFiltersExist
                          ? "btn-outline btn-primary recipe-outline-primary"
                          : "btn-primary"
                      }`}
                    >
                      Adicionar itens ao estoque
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4"
                data-testid="recipes-grid"
              >
                {displayedRecipes.map((recipe) => {
                  const key = `${recipe.provider}::${recipe.id}`;
                  const isFavorite = favoriteKeys.has(key);
                  const favoritePending = Boolean(favoritePendingKeys[key]);
                  const expiringMatchCount = recipe.usedIngredients.filter((used) =>
                    expiringNormalizedSet.has(normalizeComparable(used)),
                  ).length;
                  const allMissingAdded =
                    recipe.missingIngredients.length > 0 &&
                    recipe.missingIngredients.every((item) =>
                      Boolean(addedShoppingItems[normalizeComparable(item)]),
                    );

                  return (
                    <RecipeCard
                      key={key}
                      recipe={recipe}
                      isFavorite={isFavorite}
                      favoritePending={favoritePending}
                      expiringMatchCount={expiringMatchCount}
                      allMissingAdded={allMissingAdded}
                      onOpenDetail={(target) => void openRecipeDetail(target)}
                      onToggleFavorite={(target) => handleToggleFavorite(target)}
                      onAddMissingToList={(target) =>
                        handleAddIngredientsToList(target.missingIngredients)
                      }
                    />
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      <RecipeDetailDrawer
        open={Boolean(selectedRecipe)}
        recipe={selectedRecipe}
        details={recipeDetails}
        loading={detailsLoading}
        error={detailsError}
        isFavorite={
          selectedRecipe
            ? favoriteKeys.has(`${selectedRecipe.provider}::${selectedRecipe.id}`)
            : false
        }
        favoritePending={
          selectedRecipe
            ? Boolean(favoritePendingKeys[`${selectedRecipe.provider}::${selectedRecipe.id}`])
            : false
        }
        addedShoppingItems={addedShoppingItems}
        addingToList={addingToList}
        onClose={closeRecipeDetail}
        onToggleFavorite={handleToggleFavorite}
        onAddSingleIngredient={(ingredientName) =>
          handleAddIngredientsToList([ingredientName])
        }
        onAddAllMissing={(missingList) => handleAddIngredientsToList(missingList)}
      />

      {toast && (
        <Toast
          visible={Boolean(toast)}
          type={toast.type}
          onDismiss={() => setToast(null)}
          testId="recipes-toast"
        >
          {toast.message}
        </Toast>
      )}
    </div>
  );
};
