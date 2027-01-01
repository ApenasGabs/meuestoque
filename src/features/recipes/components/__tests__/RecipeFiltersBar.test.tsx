import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_RECIPE_FILTERS } from "../../../../stores/recipeStore";
import { RecipeFiltersBar } from "../RecipeFiltersBar";

describe("RecipeFiltersBar", () => {
  it("alterna chips principais e aplica filtros pelo bottom-sheet mobile", () => {
    const onChangeFilters = vi.fn();
    const onResetFilters = vi.fn();
    const onOpenMobileSheet = vi.fn();
    const onCloseMobileSheet = vi.fn();

    const { rerender } = render(
      <RecipeFiltersBar
        filters={DEFAULT_RECIPE_FILTERS}
        mobileSheetOpen={false}
        onOpenMobileSheet={onOpenMobileSheet}
        onCloseMobileSheet={onCloseMobileSheet}
        onChangeFilters={onChangeFilters}
        onResetFilters={onResetFilters}
      />,
    );

    fireEvent.click(screen.getByTestId("recipes-filter-ready"));
    expect(onChangeFilters).toHaveBeenCalledWith({ mode: "ready" });

    fireEvent.click(screen.getByTestId("recipes-filter-missing-one"));
    expect(onChangeFilters).toHaveBeenCalledWith({ mode: "missing_one" });

    fireEvent.click(screen.getByTestId("recipes-filter-favorites"));
    expect(onChangeFilters).toHaveBeenCalledWith({ favoritesOnly: true });

    fireEvent.click(screen.getByTestId("recipes-filter-more"));
    expect(onOpenMobileSheet).toHaveBeenCalledTimes(1);

    rerender(
      <RecipeFiltersBar
        filters={DEFAULT_RECIPE_FILTERS}
        mobileSheetOpen
        onOpenMobileSheet={onOpenMobileSheet}
        onCloseMobileSheet={onCloseMobileSheet}
        onChangeFilters={onChangeFilters}
        onResetFilters={onResetFilters}
      />,
    );

    expect(screen.getByTestId("recipes-filters-sheet")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("recipes-sheet-meal-Jantar"));
    fireEvent.click(screen.getByTestId("recipes-sheet-time-30"));
    fireEvent.click(screen.getByTestId("recipes-sheet-video-toggle"));
    fireEvent.click(screen.getByTestId("recipes-filters-apply"));

    expect(onChangeFilters).toHaveBeenCalledWith({
      meal: "Jantar",
      diet: null,
      maxTimeMinutes: 30,
      videoOnly: true,
    });
    expect(onCloseMobileSheet).toHaveBeenCalledTimes(1);
  });

  it("permite selecionar filtros nos dropdowns desktop", () => {
    const onChangeFilters = vi.fn();

    render(
      <RecipeFiltersBar
        filters={DEFAULT_RECIPE_FILTERS}
        mobileSheetOpen={false}
        onOpenMobileSheet={vi.fn()}
        onCloseMobileSheet={vi.fn()}
        onChangeFilters={onChangeFilters}
        onResetFilters={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("recipes-filter-meal"));
    expect(screen.getByTestId("recipes-filter-meal-all")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("recipes-filter-meal-Almoço"));
    expect(onChangeFilters).toHaveBeenCalledWith({ meal: "Almoço" });

    fireEvent.click(screen.getByTestId("recipes-filter-diet"));
    expect(screen.getByTestId("recipes-filter-diet-all")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("recipes-filter-diet-Sem glúten"));
    expect(onChangeFilters).toHaveBeenCalledWith({ diet: "Sem glúten" });

    fireEvent.click(screen.getByTestId("recipes-filter-time"));
    expect(screen.getByTestId("recipes-filter-time-all")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("recipes-filter-time-15"));
    expect(onChangeFilters).toHaveBeenCalledWith({ maxTimeMinutes: 15 });

    fireEvent.click(screen.getByTestId("recipes-filter-video"));
    expect(onChangeFilters).toHaveBeenCalledWith({ videoOnly: true });
  });
});
