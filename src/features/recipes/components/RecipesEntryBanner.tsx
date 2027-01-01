import type { ReactElement } from "react";
import { ChefHatIcon, RecipeBowlIcon } from "../../../components/Icons/RecipeIcons";

interface RecipesEntryBannerProps {
  source: "stock" | "freezer";
  title: string;
  mobileTitle?: string;
  subtitle: string;
  onOpenRecipes: () => void;
  testId: string;
  buttonTestId: string;
}

/**
 * Cartão de entrada para o módulo "O que Cozinhar" exibido nas páginas /stock e /freezer,
 * mantendo as 5 abas principais intactas.
 */
export const RecipesEntryBanner = ({
  source,
  title,
  mobileTitle,
  subtitle,
  onOpenRecipes,
  testId,
  buttonTestId,
}: RecipesEntryBannerProps): ReactElement => {
  return (
    <section
      className="rounded-2xl border archive-surface px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
      data-testid={testId}
      aria-label={title}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div
          className="w-11 h-11 rounded-full bg-primary text-primary-content flex items-center justify-center shrink-0 shadow-xs"
          aria-hidden="true"
        >
          {source === "stock" ? (
            <ChefHatIcon className="w-6 h-6" />
          ) : (
            <RecipeBowlIcon className="w-6 h-6" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-nowrap sm:flex-wrap">
            <h2 className="text-sm sm:text-base font-bold leading-snug">
              {mobileTitle ? (
                <>
                  <span className="sm:hidden">{mobileTitle}</span>
                  <span className="hidden sm:inline">{title}</span>
                </>
              ) : (
                title
              )}
            </h2>
            <span
              className="badge badge-sm shrink-0 font-semibold border"
              style={{
                backgroundColor: "var(--archive-surface-hover)",
                color: "var(--archive-text)",
                borderColor: "var(--archive-border)",
              }}
            >
              Novo
            </span>
          </div>
          <p className="text-xs sm:text-sm mt-0.5 leading-snug opacity-95">
            {subtitle}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onOpenRecipes}
        data-testid={buttonTestId}
        className="btn btn-primary btn-sm sm:btn-md min-h-11 sm:min-h-10 w-full sm:w-auto shrink-0 gap-2 rounded-xl font-semibold"
      >
        <RecipeBowlIcon className="w-4 h-4 shrink-0" />
        <span>Ver receitas</span>
      </button>
    </section>
  );
};
