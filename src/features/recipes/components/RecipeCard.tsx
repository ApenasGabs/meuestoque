import { useState, type ReactElement } from "react";
import {
  CheckOutlined,
  ClockCircleOutlined,
  PlayCircleFilled,
  PlusOutlined,
  StarFilled,
} from "@ant-design/icons";
import { HeartIcon, RecipeBowlIcon } from "../../../components/Icons/RecipeIcons";
import type { RecipeSummary } from "../../../services/recipeProvider";

interface RecipeCardProps {
  recipe: RecipeSummary;
  isFavorite: boolean;
  favoritePending?: boolean;
  expiringMatchCount?: number;
  allMissingAdded?: boolean;
  onOpenDetail: (recipe: RecipeSummary) => void;
  onToggleFavorite: (recipe: RecipeSummary) => void;
  onAddMissingToList: (recipe: RecipeSummary) => void;
}

const FALLBACK_TINTS = [
  "bg-warning/15",
  "bg-accent/15",
  "bg-error/10",
  "bg-primary/15",
] as const;

const pickTint = (id: string): string => {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return FALLBACK_TINTS[Math.abs(hash) % FALLBACK_TINTS.length];
};

const formatMissingSummary = (missing: readonly string[], missingCount: number): string => {
  if (missingCount === 1) {
    return `Falta 1: ${missing[0] ?? "1 ingrediente"}`;
  }
  const preview = missing.slice(0, 2).join(", ");
  const extra = missingCount > 2 ? ` (+${missingCount - 2})` : "";
  return `Faltam ${missingCount}: ${preview}${extra}`;
};

/**
 * Cartão responsivo de receita sugerida a partir do estoque.
 * No mobile (< 768px) exibe miniatura lateral; no tablet/desktop exibe banner superior.
 */
export const RecipeCard = ({
  recipe,
  isFavorite,
  favoritePending = false,
  expiringMatchCount = 0,
  allMissingAdded = false,
  onOpenDetail,
  onToggleFavorite,
  onAddMissingToList,
}: RecipeCardProps): ReactElement => {
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(recipe.imageUrl) && !imageFailed;
  const fallbackTint = pickTint(recipe.id);

  const expiringLabel =
    expiringMatchCount > 1
      ? `Usa ${expiringMatchCount} itens vencendo`
      : expiringMatchCount === 1
        ? "Usa 1 item vencendo"
        : "Usa item vencendo";

  return (
    <article
      className="rounded-2xl border border-base-300 bg-base-100 p-3 sm:p-4 flex flex-row md:flex-col gap-3 shadow-xs hover:border-primary/40 transition-colors"
      data-testid={`recipe-card-${recipe.id}`}
    >
      {/* Thumbnail / Banner */}
      <button
        type="button"
        onClick={() => onOpenDetail(recipe)}
        aria-label={`Ver detalhes de ${recipe.title}`}
        data-testid={`recipe-card-open-${recipe.id}`}
        className={`relative overflow-hidden rounded-xl shrink-0 w-24 h-24 md:w-full md:h-36 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-primary ${
          showImage ? "bg-base-200" : fallbackTint
        }`}
      >
        {showImage ? (
          <img
            src={recipe.imageUrl ?? undefined}
            alt={recipe.title}
            loading="lazy"
            onError={() => setImageFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <RecipeBowlIcon className="w-9 h-9 text-base-content/70" />
        )}
      </button>

      {/* Conteúdo */}
      <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => onOpenDetail(recipe)}
            data-testid={`recipe-card-title-${recipe.id}`}
            className="text-left min-w-0 flex-1 min-h-11 lg:min-h-0 flex flex-col justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-primary rounded"
          >
            <h3 className="font-semibold text-sm sm:text-base text-base-content leading-snug line-clamp-2 w-full">
              {recipe.title}
            </h3>
            {recipe.domain && (
              <p className="text-xs text-base-content/65 truncate mt-0.5 w-full">{recipe.domain}</p>
            )}
          </button>

          <button
            type="button"
            onClick={() => onToggleFavorite(recipe)}
            disabled={favoritePending}
            aria-label={
              isFavorite
                ? `Remover ${recipe.title} dos favoritos`
                : `Favoritar ${recipe.title}`
            }
            aria-pressed={isFavorite}
            data-testid={`recipe-card-favorite-${recipe.id}`}
            className={`btn btn-ghost btn-circle btn-sm min-h-11 min-w-11 md:min-h-9 md:min-w-9 shrink-0 -mr-1.5 -mt-1.5 ${
              isFavorite ? "text-error" : "text-base-content/65 hover:text-error"
            }`}
          >
            <HeartIcon filled={isFavorite} className="w-5 h-5" />
          </button>
        </div>

        {recipe.usesExpiringIngredient && (
          <div>
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold"
              style={{
                backgroundColor: "var(--sync-offline-bg)",
                color: "var(--sync-offline-text)",
              }}
              data-testid={`recipe-card-expiring-${recipe.id}`}
            >
              {expiringLabel}
            </span>
          </div>
        )}

        {/* Disponibilidade + ação rápida + */}
        <div className="flex items-center justify-between gap-2">
          {recipe.missingCount === 0 ? (
            <p className="text-xs sm:text-sm font-medium recipe-success-text flex items-center gap-1.5 min-w-0">
              <CheckOutlined className="shrink-0" aria-hidden="true" />
              <span className="truncate">
                {recipe.usedIngredients.length > 0
                  ? `Tem os ${recipe.usedIngredients.length} ingredientes`
                  : "Tem todos os ingredientes"}
              </span>
            </p>
          ) : (
            <>
              <p
                className="text-xs sm:text-sm font-medium text-error line-clamp-2 min-w-0"
                data-testid={`recipe-card-missing-text-${recipe.id}`}
              >
                {formatMissingSummary(recipe.missingIngredients, recipe.missingCount)}
              </p>
              <button
                type="button"
                onClick={() => onAddMissingToList(recipe)}
                aria-label={`Adicionar faltantes de ${recipe.title} à lista de compras`}
                data-testid={`recipe-card-add-missing-${recipe.id}`}
                className={`btn btn-circle btn-sm min-h-11 min-w-11 md:min-h-9 md:min-w-9 shrink-0 ${
                  allMissingAdded
                    ? "btn-success text-success-content"
                    : "btn-outline btn-primary recipe-outline-primary"
                }`}
              >
                {allMissingAdded ? <CheckOutlined /> : <PlusOutlined />}
              </button>
            </>
          )}
        </div>

        {/* Metadados */}
        {(recipe.rating != null || recipe.timeInMinutes != null || recipe.hasVideo) && (
          <div className="flex items-center flex-wrap gap-3 text-xs text-base-content/75">
            {recipe.rating != null && (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <span className="text-warning inline-flex" aria-hidden="true">
                  <StarFilled />
                </span>
                <span>{recipe.rating.toFixed(1).replace(".", ",")}</span>
              </span>
            )}
            {recipe.timeInMinutes != null && (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <ClockCircleOutlined aria-hidden="true" />
                <span>{recipe.timeInMinutes} min</span>
              </span>
            )}
            {recipe.hasVideo && (
              <span className="inline-flex items-center gap-1 font-medium">
                <PlayCircleFilled aria-hidden="true" />
                <span>Vídeo</span>
              </span>
            )}
          </div>
        )}
      </div>
    </article>
  );
};
