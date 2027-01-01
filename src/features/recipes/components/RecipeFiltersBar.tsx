import { useEffect, useRef, useState, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { DownOutlined } from "@ant-design/icons";
import type { RecipeUiFilters } from "../../../stores/recipeStore";
import { acquireBodyScrollLock, releaseBodyScrollLock } from "../../../utils/bodyScrollLock";

const RECIPE_MEAL_OPTIONS = [
  "Café da manhã",
  "Almoço",
  "Jantar",
  "Lanche",
] as const;

const RECIPE_DIET_OPTIONS = [
  "Vegano",
  "Sem glúten",
  "Low carb",
] as const;

const RECIPE_TIME_OPTIONS: ReadonlyArray<{ label: string; value: number }> = [
  { label: "até 15 min", value: 15 },
  { label: "até 30 min", value: 30 },
  { label: "até 60 min", value: 60 },
];

interface RecipeFiltersBarProps {
  filters: RecipeUiFilters;
  mobileSheetOpen: boolean;
  onOpenMobileSheet: () => void;
  onCloseMobileSheet: () => void;
  onChangeFilters: (partial: Partial<RecipeUiFilters>) => void;
  onResetFilters: () => void;
}

type OpenDropdownKey = "meal" | "diet" | "time" | null;

const getChipClass = (active: boolean): string =>
  `btn btn-sm rounded-full min-h-11 md:min-h-9 px-3.5 font-medium shrink-0 ${
    active
      ? "btn-primary text-primary-content"
      : "bg-base-100 text-base-content border border-base-300 hover:bg-base-200"
  }`;

interface MobileFiltersSheetProps {
  initialFilters: RecipeUiFilters;
  onClose: () => void;
  onApply: (partial: Partial<RecipeUiFilters>) => void;
  onReset: () => void;
}

const MobileFiltersSheet = ({
  initialFilters,
  onClose,
  onApply,
  onReset,
}: MobileFiltersSheetProps): ReactElement => {
  const [draftFilters, setDraftFilters] = useState<RecipeUiFilters>(initialFilters);

  useEffect(() => {
    acquireBodyScrollLock();
    const handleEsc = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => {
      window.removeEventListener("keydown", handleEsc);
      releaseBodyScrollLock();
    };
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center"
      data-testid="recipes-filters-sheet"
    >
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Filtros de receitas"
        className="relative w-full max-w-lg bg-base-100 rounded-t-2xl border-t border-base-300 shadow-lg p-5 pb-[calc(1.25rem_+_env(safe-area-inset-bottom))] max-h-[88dvh] overflow-y-auto space-y-5"
      >
        <div className="flex justify-center">
          <span className="w-10 h-1 rounded-full bg-base-300" aria-hidden="true" />
        </div>

        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-base-content">Filtros</h2>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm btn-circle min-h-11 min-w-11"
            aria-label="Fechar filtros"
            data-testid="recipes-filters-sheet-close"
          >
            ✕
          </button>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-base-content">Refeição</h3>
          <div className="flex flex-wrap gap-2">
            {RECIPE_MEAL_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                className={getChipClass(draftFilters.meal === option)}
                onClick={() =>
                  setDraftFilters((prev) => ({
                    ...prev,
                    meal: prev.meal === option ? null : option,
                  }))
                }
                aria-pressed={draftFilters.meal === option}
                data-testid={`recipes-sheet-meal-${option}`}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-base-content">Dieta</h3>
          <div className="flex flex-wrap gap-2">
            {RECIPE_DIET_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                className={getChipClass(draftFilters.diet === option)}
                onClick={() =>
                  setDraftFilters((prev) => ({
                    ...prev,
                    diet: prev.diet === option ? null : option,
                  }))
                }
                aria-pressed={draftFilters.diet === option}
                data-testid={`recipes-sheet-diet-${option}`}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-base-content">Tempo</h3>
          <div className="flex flex-wrap gap-2">
            {RECIPE_TIME_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={getChipClass(draftFilters.maxTimeMinutes === option.value)}
                onClick={() =>
                  setDraftFilters((prev) => ({
                    ...prev,
                    maxTimeMinutes:
                      prev.maxTimeMinutes === option.value ? null : option.value,
                  }))
                }
                aria-pressed={draftFilters.maxTimeMinutes === option.value}
                data-testid={`recipes-sheet-time-${option.value}`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
          <span className="text-sm font-medium text-base-content">Apenas com vídeo</span>
          <input
            type="checkbox"
            className="toggle toggle-primary"
            checked={draftFilters.videoOnly}
            onChange={(event) =>
              setDraftFilters((prev) => ({
                ...prev,
                videoOnly: event.target.checked,
              }))
            }
            data-testid="recipes-sheet-video-toggle"
          />
        </label>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            className="btn btn-outline btn-primary recipe-outline-primary min-h-11 rounded-xl font-semibold"
            onClick={() => {
              onReset();
              onClose();
            }}
            data-testid="recipes-filters-clear"
          >
            Limpar filtros
          </button>
          <button
            type="button"
            className="btn btn-primary min-h-11 rounded-xl font-semibold"
            onClick={() => {
              onApply({
                meal: draftFilters.meal,
                diet: draftFilters.diet,
                maxTimeMinutes: draftFilters.maxTimeMinutes,
                videoOnly: draftFilters.videoOnly,
              });
              onClose();
            }}
            data-testid="recipes-filters-apply"
          >
            Aplicar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

/**
 * Barra de chips de filtro da página /recipes com suporte a dropdowns no tablet/desktop
 * e bottom-sheet dedicado ("Filtros") no mobile.
 */
export const RecipeFiltersBar = ({
  filters,
  mobileSheetOpen,
  onOpenMobileSheet,
  onCloseMobileSheet,
  onChangeFilters,
  onResetFilters,
}: RecipeFiltersBarProps): ReactElement => {
  const [openDropdown, setOpenDropdown] = useState<OpenDropdownKey>(null);
  const desktopContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openDropdown) return;
    const handleOutsideClick = (event: MouseEvent): void => {
      if (
        desktopContainerRef.current &&
        !desktopContainerRef.current.contains(event.target as Node)
      ) {
        setOpenDropdown(null);
      }
    };
    const handleEsc = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setOpenDropdown(null);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [openDropdown]);

  const activeAdvancedCount =
    (filters.meal ? 1 : 0) +
    (filters.diet ? 1 : 0) +
    (filters.maxTimeMinutes ? 1 : 0) +
    (filters.videoOnly ? 1 : 0);

  const handleToggleMode = (targetMode: "ready" | "missing_one"): void => {
    onChangeFilters({
      mode: filters.mode === targetMode ? "all" : targetMode,
    });
  };

  const selectedTimeLabel =
    RECIPE_TIME_OPTIONS.find((opt) => opt.value === filters.maxTimeMinutes)?.label ?? "Tempo";

  return (
    <div className="space-y-2">
      {/* Mobile: 3 chips principais + Mais filtros (wrap sem corte em 360px) */}
      <div className="flex flex-wrap gap-2 md:hidden" data-testid="recipes-filters-mobile">
        <button
          type="button"
          className={getChipClass(filters.mode === "ready")}
          onClick={() => handleToggleMode("ready")}
          aria-pressed={filters.mode === "ready"}
          data-testid="recipes-filter-ready"
        >
          Posso fazer agora
        </button>

        <button
          type="button"
          className={getChipClass(filters.mode === "missing_one")}
          onClick={() => handleToggleMode("missing_one")}
          aria-pressed={filters.mode === "missing_one"}
          data-testid="recipes-filter-missing-one"
        >
          Falta 1
        </button>

        <button
          type="button"
          className={getChipClass(filters.favoritesOnly)}
          onClick={() => onChangeFilters({ favoritesOnly: !filters.favoritesOnly })}
          aria-pressed={filters.favoritesOnly}
          data-testid="recipes-filter-favorites"
        >
          Favoritas
        </button>

        <button
          type="button"
          className={getChipClass(activeAdvancedCount > 0)}
          onClick={onOpenMobileSheet}
          aria-expanded={mobileSheetOpen}
          data-testid="recipes-filter-more"
        >
          <span>
            Mais filtros{activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ""}
          </span>
          <DownOutlined className="text-xs" />
        </button>
      </div>

      {/* Tablet / Desktop: todos os chips em linha com dropdowns acessíveis */}
      <div
        ref={desktopContainerRef}
        className="hidden md:flex flex-wrap items-center gap-2"
        data-testid="recipes-filters-desktop"
      >
        <button
          type="button"
          className={getChipClass(filters.mode === "ready")}
          onClick={() => handleToggleMode("ready")}
          aria-pressed={filters.mode === "ready"}
          data-testid="recipes-desktop-filter-ready"
        >
          Posso fazer agora
        </button>

        <button
          type="button"
          className={getChipClass(filters.mode === "missing_one")}
          onClick={() => handleToggleMode("missing_one")}
          aria-pressed={filters.mode === "missing_one"}
          data-testid="recipes-desktop-filter-missing-one"
        >
          Falta 1
        </button>

        <button
          type="button"
          className={getChipClass(filters.favoritesOnly)}
          onClick={() => onChangeFilters({ favoritesOnly: !filters.favoritesOnly })}
          aria-pressed={filters.favoritesOnly}
          data-testid="recipes-desktop-filter-favorites"
        >
          Favoritas
        </button>

        {/* Refeição */}
        <div className="relative">
          <button
            type="button"
            className={getChipClass(Boolean(filters.meal))}
            onClick={() => setOpenDropdown(openDropdown === "meal" ? null : "meal")}
            aria-expanded={openDropdown === "meal"}
            data-testid="recipes-filter-meal"
          >
            <span>{filters.meal ?? "Refeição"}</span>
            <DownOutlined className="text-xs" />
          </button>
          {openDropdown === "meal" && (
            <div
              className="absolute left-0 mt-1.5 w-44 rounded-xl border border-base-300 bg-base-100 shadow-lg p-1.5 z-30 flex flex-col gap-0.5"
              role="menu"
            >
              <button
                type="button"
                role="menuitem"
                data-testid="recipes-filter-meal-all"
                className={`btn btn-ghost btn-sm justify-start text-xs ${
                  !filters.meal ? "archive-surface font-semibold" : ""
                }`}
                onClick={() => {
                  onChangeFilters({ meal: null });
                  setOpenDropdown(null);
                }}
              >
                Todas as refeições
              </button>
              {RECIPE_MEAL_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="menuitem"
                  data-testid={`recipes-filter-meal-${option}`}
                  className={`btn btn-ghost btn-sm justify-start text-xs ${
                    filters.meal === option ? "archive-surface font-semibold" : ""
                  }`}
                  onClick={() => {
                    onChangeFilters({ meal: filters.meal === option ? null : option });
                    setOpenDropdown(null);
                  }}
                >
                  {option}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Dieta */}
        <div className="relative">
          <button
            type="button"
            className={getChipClass(Boolean(filters.diet))}
            onClick={() => setOpenDropdown(openDropdown === "diet" ? null : "diet")}
            aria-expanded={openDropdown === "diet"}
            data-testid="recipes-filter-diet"
          >
            <span>{filters.diet ?? "Dieta"}</span>
            <DownOutlined className="text-xs" />
          </button>
          {openDropdown === "diet" && (
            <div
              className="absolute left-0 mt-1.5 w-44 rounded-xl border border-base-300 bg-base-100 shadow-lg p-1.5 z-30 flex flex-col gap-0.5"
              role="menu"
            >
              <button
                type="button"
                role="menuitem"
                data-testid="recipes-filter-diet-all"
                className={`btn btn-ghost btn-sm justify-start text-xs ${
                  !filters.diet ? "archive-surface font-semibold" : ""
                }`}
                onClick={() => {
                  onChangeFilters({ diet: null });
                  setOpenDropdown(null);
                }}
              >
                Todas as dietas
              </button>
              {RECIPE_DIET_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="menuitem"
                  data-testid={`recipes-filter-diet-${option}`}
                  className={`btn btn-ghost btn-sm justify-start text-xs ${
                    filters.diet === option ? "archive-surface font-semibold" : ""
                  }`}
                  onClick={() => {
                    onChangeFilters({ diet: filters.diet === option ? null : option });
                    setOpenDropdown(null);
                  }}
                >
                  {option}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Tempo */}
        <div className="relative">
          <button
            type="button"
            className={getChipClass(Boolean(filters.maxTimeMinutes))}
            onClick={() => setOpenDropdown(openDropdown === "time" ? null : "time")}
            aria-expanded={openDropdown === "time"}
            data-testid="recipes-filter-time"
          >
            <span>{selectedTimeLabel}</span>
            <DownOutlined className="text-xs" />
          </button>
          {openDropdown === "time" && (
            <div
              className="absolute left-0 mt-1.5 w-40 rounded-xl border border-base-300 bg-base-100 shadow-lg p-1.5 z-30 flex flex-col gap-0.5"
              role="menu"
            >
              <button
                type="button"
                role="menuitem"
                data-testid="recipes-filter-time-all"
                className={`btn btn-ghost btn-sm justify-start text-xs ${
                  !filters.maxTimeMinutes ? "archive-surface font-semibold" : ""
                }`}
                onClick={() => {
                  onChangeFilters({ maxTimeMinutes: null });
                  setOpenDropdown(null);
                }}
              >
                Qualquer tempo
              </button>
              {RECIPE_TIME_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="menuitem"
                  data-testid={`recipes-filter-time-${option.value}`}
                  className={`btn btn-ghost btn-sm justify-start text-xs ${
                    filters.maxTimeMinutes === option.value
                      ? "archive-surface font-semibold"
                      : ""
                  }`}
                  onClick={() => {
                    onChangeFilters({
                      maxTimeMinutes:
                        filters.maxTimeMinutes === option.value ? null : option.value,
                    });
                    setOpenDropdown(null);
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          className={getChipClass(filters.videoOnly)}
          onClick={() => onChangeFilters({ videoOnly: !filters.videoOnly })}
          aria-pressed={filters.videoOnly}
          data-testid="recipes-filter-video"
        >
          Vídeo
        </button>
      </div>

      {mobileSheetOpen && (
        <MobileFiltersSheet
          initialFilters={filters}
          onClose={onCloseMobileSheet}
          onApply={onChangeFilters}
          onReset={onResetFilters}
        />
      )}
    </div>
  );
};
