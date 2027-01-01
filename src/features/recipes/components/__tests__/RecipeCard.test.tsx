import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { RecipeSummary } from "../../../../services/recipeProvider";
import { RecipeCard } from "../RecipeCard";

const baseRecipe: RecipeSummary = {
  id: "r-1",
  provider: "supercook",
  title: "Strogonoff de carne",
  domain: "panelinha.com.br",
  imageUrl: null,
  recipeUrl: null,
  usedIngredients: ["carne", "cebola", "arroz"],
  missingIngredients: ["creme de leite", "cogumelos"],
  missingCount: 2,
  usesExpiringIngredient: true,
  hasVideo: true,
  tags: ["Jantar"],
  rating: 4.7,
  timeInMinutes: 40,
};

describe("RecipeCard", () => {
  it("renderiza selo de vencendo, faltantes, metadados e aciona ações sem propagação indevida", () => {
    const onOpenDetail = vi.fn();
    const onToggleFavorite = vi.fn();
    const onAddMissingToList = vi.fn();

    render(
      <RecipeCard
        recipe={baseRecipe}
        isFavorite={false}
        expiringMatchCount={1}
        onOpenDetail={onOpenDetail}
        onToggleFavorite={onToggleFavorite}
        onAddMissingToList={onAddMissingToList}
      />,
    );

    expect(screen.getByTestId("recipe-card-r-1")).toHaveTextContent("Strogonoff de carne");
    expect(screen.getByTestId("recipe-card-expiring-r-1")).toHaveTextContent("Usa 1 item vencendo");
    expect(screen.getByTestId("recipe-card-missing-text-r-1")).toHaveTextContent(
      "Faltam 2: creme de leite, cogumelos",
    );
    expect(screen.getByTestId("recipe-card-r-1")).toHaveTextContent("4,7");
    expect(screen.getByTestId("recipe-card-r-1")).toHaveTextContent("40 min");
    expect(screen.getByTestId("recipe-card-r-1")).toHaveTextContent("Vídeo");

    fireEvent.click(screen.getByTestId("recipe-card-favorite-r-1"));
    expect(onToggleFavorite).toHaveBeenCalledWith(baseRecipe);
    expect(onOpenDetail).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("recipe-card-add-missing-r-1"));
    expect(onAddMissingToList).toHaveBeenCalledWith(baseRecipe);
    expect(onOpenDetail).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("recipe-card-open-r-1"));
    expect(onOpenDetail).toHaveBeenCalledWith(baseRecipe);

    fireEvent.click(screen.getByTestId("recipe-card-title-r-1"));
    expect(onOpenDetail).toHaveBeenCalledTimes(2);
    expect(onOpenDetail).toHaveBeenLastCalledWith(baseRecipe);
  });

  it("omite o botão + quando missingCount é 0 e exibe quantidade de ingredientes disponíveis", () => {
    render(
      <RecipeCard
        recipe={{
          ...baseRecipe,
          id: "r-ready",
          missingIngredients: [],
          missingCount: 0,
          usedIngredients: ["frango", "arroz", "creme", "milho", "alho", "cebola", "sal"],
        }}
        isFavorite
        onOpenDetail={vi.fn()}
        onToggleFavorite={vi.fn()}
        onAddMissingToList={vi.fn()}
      />,
    );

    expect(screen.getByTestId("recipe-card-r-ready")).toHaveTextContent("Tem os 7 ingredientes");
    expect(screen.queryByTestId("recipe-card-add-missing-r-ready")).not.toBeInTheDocument();
  });
});
