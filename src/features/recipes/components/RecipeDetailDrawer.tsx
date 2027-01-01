import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { createPortal } from "react-dom";
import {
  CheckCircleFilled,
  CheckOutlined,
  ClockCircleOutlined,
  CloseCircleFilled,
  ExportOutlined,
  PlayCircleFilled,
  PlusOutlined,
  ShoppingOutlined,
  StarFilled,
} from "@ant-design/icons";
import { HeartIcon, RecipeBowlIcon } from "../../../components/Icons/RecipeIcons";
import type { RecipeDetails, RecipeSummary } from "../../../services/recipeProvider";
import { acquireBodyScrollLock, releaseBodyScrollLock } from "../../../utils/bodyScrollLock";

interface RecipeDetailDrawerProps {
  open: boolean;
  recipe: RecipeSummary | null;
  details: RecipeDetails | null;
  loading: boolean;
  error: string | null;
  isFavorite: boolean;
  favoritePending?: boolean;
  addedShoppingItems: Record<string, boolean>;
  addingToList?: boolean;
  onClose: () => void;
  onToggleFavorite: (recipe: RecipeSummary, details: RecipeDetails | null) => void;
  onAddSingleIngredient: (ingredientName: string) => void;
  onAddAllMissing: (missingIngredients: readonly string[]) => void;
}

interface ResolvedIngredientRow {
  text: string;
  shoppingName: string;
  isAvailable: boolean;
}

const normalizeComparable = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const isSafeHttpUrl = (url: string | null | undefined): url is string => {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
};

const matchShoppingNameForLine = (
  lineText: string,
  matchedIngredients: readonly string[],
  summaryMissing: readonly string[],
): string => {
  const normalizedLine = normalizeComparable(lineText);
  const directMissingMatch = summaryMissing.find((item) =>
    normalizedLine.includes(normalizeComparable(item)),
  );
  if (directMissingMatch) {
    return directMissingMatch;
  }
  if (matchedIngredients.length > 0) {
    return matchedIngredients[0];
  }
  return lineText;
};

/**
 * Painel de detalhe da receita: bottom-sheet no mobile e drawer lateral no tablet/desktop.
 * Exibe ingredientes disponíveis vs faltantes, ação individual (+), CTA "+ Adicionar faltantes à lista"
 * (exibido apenas quando faltantes > 0) e link externo seguro "Ver receita completa".
 */
export const RecipeDetailDrawer = ({
  open,
  recipe,
  details,
  loading,
  error,
  isFavorite,
  favoritePending = false,
  addedShoppingItems,
  addingToList = false,
  onClose,
  onToggleFavorite,
  onAddSingleIngredient,
  onAddAllMissing,
}: RecipeDetailDrawerProps): ReactElement | null => {
  const [failedImageKey, setFailedImageKey] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    acquireBodyScrollLock();
    panelRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      releaseBodyScrollLock();
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [open, onClose]);

  const ingredientRows = useMemo<ResolvedIngredientRow[]>(() => {
    if (!recipe) return [];
    const missingSet = new Set(recipe.missingIngredients.map(normalizeComparable));

    if (details && details.ingredients.length > 0) {
      return details.ingredients.map((line) => {
        const lineNormalized = normalizeComparable(line.text);
        const matchesMissingList =
          recipe.missingIngredients.some((missing) =>
            lineNormalized.includes(normalizeComparable(missing)),
          ) ||
          line.matchedIngredients.some((matched) => missingSet.has(normalizeComparable(matched)));

        const isAvailable = line.isAvailable && !matchesMissingList;
        return {
          text: line.text,
          shoppingName: matchShoppingNameForLine(
            line.text,
            line.matchedIngredients,
            recipe.missingIngredients,
          ),
          isAvailable,
        };
      });
    }

    const usedRows: ResolvedIngredientRow[] = recipe.usedIngredients.map((item) => ({
      text: item,
      shoppingName: item,
      isAvailable: true,
    }));
    const missingRows: ResolvedIngredientRow[] = recipe.missingIngredients.map((item) => ({
      text: item,
      shoppingName: item,
      isAvailable: false,
    }));
    return [...usedRows, ...missingRows];
  }, [recipe, details]);

  const effectiveMissingIngredients = useMemo<string[]>(() => {
    if (!recipe) return [];
    if (recipe.missingIngredients.length > 0) {
      return recipe.missingIngredients;
    }
    return ingredientRows
      .filter((row) => !row.isAvailable)
      .map((row) => row.shoppingName);
  }, [recipe, ingredientRows]);

  if (!open || !recipe) return null;

  const title = details?.title || recipe.title;
  const domain = details?.domain || recipe.domain;
  const imageUrl = details?.imageUrl ?? recipe.imageUrl;
  const imageKey = `${recipe.id}:${imageUrl ?? ""}`;
  const imageFailed = failedImageKey === imageKey;
  const showImage = Boolean(imageUrl) && !imageFailed;
  const rating = details?.rating ?? recipe.rating ?? null;
  const timeInMinutes = details?.timeInMinutes ?? recipe.timeInMinutes ?? null;
  const tags = details?.tags?.length ? details.tags : recipe.tags;
  const hasVideo = Boolean(details?.videoUrl) || recipe.hasVideo;
  const externalRecipeUrl = details?.recipeUrl || recipe.recipeUrl;
  const safeExternalUrl = isSafeHttpUrl(externalRecipeUrl) ? externalRecipeUrl : null;

  const availableCount = ingredientRows.filter((row) => row.isAvailable).length;
  const totalCount = ingredientRows.length;
  const missingCount = effectiveMissingIngredients.length;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end md:items-stretch md:justify-end"
      data-testid="recipe-detail-drawer"
    >
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="relative w-full md:w-[28rem] md:max-w-[92vw] h-[90dvh] md:h-dvh bg-base-100 rounded-t-2xl md:rounded-none md:border-l border-base-300 shadow-lg flex flex-col overflow-hidden outline-none"
      >
        {/* Banner superior com imagem/ilustração + botão fechar */}
        <div className="relative h-40 sm:h-48 shrink-0 bg-warning/15 flex items-center justify-center overflow-hidden">
          <div className="md:hidden absolute top-2 left-1/2 -translate-x-1/2 w-10 h-1 rounded-full bg-base-content/25 z-10" />

          {showImage ? (
            <img
              src={imageUrl ?? undefined}
              alt={title}
              onError={() => setFailedImageKey(imageKey)}
              className="w-full h-full object-cover"
            />
          ) : (
            <RecipeBowlIcon className="w-12 h-12 text-base-content/70" />
          )}

          {hasVideo && (
            <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-base-100/95 text-base-content text-xs font-semibold shadow-xs">
              <PlayCircleFilled aria-hidden="true" />
              <span>Vídeo</span>
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar detalhes da receita"
            data-testid="recipe-detail-close"
            className="absolute top-3 right-3 btn btn-circle btn-sm min-h-11 min-w-11 bg-base-100/90 hover:bg-base-100 text-base-content border border-base-300 shadow-sm"
          >
            ✕
          </button>
        </div>

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2
                className="text-lg sm:text-xl font-bold text-base-content leading-snug"
                data-testid="recipe-detail-title"
              >
                {title}
              </h2>
              {domain && (
                <p className="text-xs sm:text-sm text-base-content/65 mt-0.5">{domain}</p>
              )}
            </div>

            <button
              type="button"
              onClick={() => onToggleFavorite(recipe, details)}
              disabled={favoritePending}
              aria-label={isFavorite ? `Remover ${title} dos favoritos` : `Favoritar ${title}`}
              aria-pressed={isFavorite}
              data-testid="recipe-detail-favorite"
              className={`btn btn-ghost btn-circle btn-sm min-h-11 min-w-11 shrink-0 ${
                isFavorite ? "text-error" : "text-base-content/70 hover:text-error"
              }`}
            >
              <HeartIcon filled={isFavorite} className="w-6 h-6" />
            </button>
          </div>

          {(rating != null || timeInMinutes != null || tags.length > 0) && (
            <div className="flex items-center flex-wrap gap-2.5 text-xs sm:text-sm text-base-content/80">
              {rating != null && (
                <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
                  <span className="text-warning inline-flex" aria-hidden="true">
                    <StarFilled />
                  </span>
                  <span>{rating.toFixed(1).replace(".", ",")}</span>
                </span>
              )}
              {timeInMinutes != null && (
                <span className="inline-flex items-center gap-1 font-medium tabular-nums">
                  <ClockCircleOutlined aria-hidden="true" />
                  <span>{timeInMinutes} min</span>
                </span>
              )}
              {tags.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className="badge badge-sm archive-surface border font-medium"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          {loading && (
            <div
              className="flex items-center gap-2 text-xs text-base-content/70 py-1"
              data-testid="recipe-detail-loading"
            >
              <span className="loading loading-spinner loading-xs text-primary" />
              <span>Carregando quantidades e link da receita...</span>
            </div>
          )}

          {error && !loading && (
            <div
              className="rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-base-content"
              data-testid="recipe-detail-warning"
            >
              Exibindo resumo do estoque: não foi possível carregar a ficha completa no momento.
            </div>
          )}

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-bold text-base-content">Ingredientes</h3>
              {totalCount > 0 && (
                <span
                  className={`text-xs sm:text-sm font-semibold tabular-nums ${
                    missingCount > 0 ? "text-error" : "recipe-success-text"
                  }`}
                  data-testid="recipe-detail-availability-count"
                >
                  {availableCount} de {totalCount} disponíveis
                </span>
              )}
            </div>

            <ul className="space-y-2.5" data-testid="recipe-detail-ingredients-list">
              {ingredientRows.map((row, index) => {
                const isAdded = Boolean(addedShoppingItems[normalizeComparable(row.shoppingName)]);
                return (
                  <li
                    key={`${row.text}-${index}`}
                    className="flex items-center justify-between gap-3 py-1"
                    data-testid={`recipe-detail-ingredient-${index}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {row.isAvailable ? (
                        <span
                          className="recipe-success-text text-lg shrink-0 inline-flex"
                          aria-label="Disponível"
                        >
                          <CheckCircleFilled />
                        </span>
                      ) : (
                        <span
                          className="text-error text-lg shrink-0 inline-flex"
                          aria-label="Faltante"
                        >
                          <CloseCircleFilled />
                        </span>
                      )}
                      <span className="text-sm text-base-content leading-snug">{row.text}</span>
                    </div>

                    {!row.isAvailable && (
                      <button
                        type="button"
                        onClick={() => onAddSingleIngredient(row.shoppingName)}
                        aria-label={`Adicionar ${row.shoppingName} à lista de compras`}
                        data-testid={`recipe-detail-add-ingredient-${index}`}
                        className={`btn btn-circle btn-sm min-h-11 min-w-11 shrink-0 ${
                          isAdded
                            ? "btn-success text-success-content"
                            : "btn-outline btn-primary recipe-outline-primary"
                        }`}
                      >
                        {isAdded ? <CheckOutlined /> : <PlusOutlined />}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* Rodapé fixo com CTAs */}
        <div className="p-4 border-t border-base-300 bg-base-100 space-y-2.5 pb-[calc(1rem_+_env(safe-area-inset-bottom))]">
          {missingCount > 0 && (
            <button
              type="button"
              disabled={addingToList}
              onClick={() => onAddAllMissing(effectiveMissingIngredients)}
              data-testid="recipe-detail-add-all-missing"
              className="btn btn-primary w-full min-h-11 rounded-xl gap-2 font-semibold"
            >
              {addingToList ? (
                <span className="loading loading-spinner loading-sm" />
              ) : (
                <ShoppingOutlined aria-hidden="true" />
              )}
              <span>+ Adicionar faltantes à lista</span>
            </button>
          )}

          {safeExternalUrl ? (
            <a
              href={safeExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="recipe-detail-external-link"
              className="btn btn-outline btn-primary recipe-outline-primary w-full min-h-11 rounded-xl gap-2 font-semibold"
            >
              <ExportOutlined aria-hidden="true" />
              <span>Ver receita completa</span>
            </a>
          ) : (
            <button
              type="button"
              disabled
              data-testid="recipe-detail-external-link-disabled"
              className="btn btn-outline w-full min-h-11 rounded-xl gap-2 font-semibold opacity-60"
            >
              <ExportOutlined aria-hidden="true" />
              <span>Ver receita completa</span>
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
