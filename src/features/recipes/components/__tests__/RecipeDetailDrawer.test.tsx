import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { RecipeDetails, RecipeSummary } from "../../../../services/recipeProvider";
import { RecipeDetailDrawer } from "../RecipeDetailDrawer";

const summaryWithMissing: RecipeSummary = {
  id: "r-strogo",
  provider: "supercook",
  title: "Strogonoff de frango",
  domain: "panelinha.com.br",
  imageUrl: null,
  recipeUrl: null,
  usedIngredients: ["Peito de frango", "Arroz", "Cebola"],
  missingIngredients: ["Alho"],
  missingCount: 1,
  usesExpiringIngredient: false,
  hasVideo: true,
  tags: ["Jantar"],
};

const detailsWithMissing: RecipeDetails = {
  id: "r-strogo",
  provider: "supercook",
  title: "Strogonoff de frango",
  domain: "panelinha.com.br",
  recipeUrl: "https://panelinha.com.br/receita/strogonoff",
  imageUrl: null,
  rating: 4.7,
  timeInMinutes: 40,
  ingredients: [
    { text: "Peito de frango 500 g", matchedIngredients: ["Peito de frango"], isAvailable: true },
    { text: "Arroz 2 xícaras", matchedIngredients: ["Arroz"], isAvailable: true },
    { text: "Cebola 1 un", matchedIngredients: ["Cebola"], isAvailable: true },
    { text: "Alho 3 dentes", matchedIngredients: [], isAvailable: false },
  ],
  usedIngredients: ["Peito de frango", "Arroz", "Cebola"],
  missingIngredients: ["Alho"],
  tags: ["Jantar"],
  videoUrl: "https://youtu.be/123",
};

describe("RecipeDetailDrawer", () => {
  it("exibe ingredientes disponíveis vs faltantes, ação individual +, CTA bulk e link externo seguro", () => {
    const onAddSingle = vi.fn();
    const onAddAll = vi.fn();
    const onToggleFavorite = vi.fn();

    render(
      <RecipeDetailDrawer
        open
        recipe={summaryWithMissing}
        details={detailsWithMissing}
        loading={false}
        error={null}
        isFavorite={false}
        addedShoppingItems={{}}
        onClose={vi.fn()}
        onToggleFavorite={onToggleFavorite}
        onAddSingleIngredient={onAddSingle}
        onAddAllMissing={onAddAll}
      />,
    );

    expect(screen.getByTestId("recipe-detail-title")).toHaveTextContent("Strogonoff de frango");
    expect(screen.getByTestId("recipe-detail-availability-count")).toHaveTextContent(
      "3 de 4 disponíveis",
    );

    fireEvent.click(screen.getByTestId("recipe-detail-add-ingredient-3"));
    expect(onAddSingle).toHaveBeenCalledWith("Alho");

    const addAllBtn = screen.getByTestId("recipe-detail-add-all-missing");
    expect(addAllBtn).toBeEnabled();
    fireEvent.click(addAllBtn);
    expect(onAddAll).toHaveBeenCalledWith(["Alho"]);

    const link = screen.getByTestId("recipe-detail-external-link");
    expect(link).toHaveAttribute("href", "https://panelinha.com.br/receita/strogonoff");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");

    fireEvent.click(screen.getByTestId("recipe-detail-favorite"));
    expect(onToggleFavorite).toHaveBeenCalledWith(summaryWithMissing, detailsWithMissing);
  });

  it("oculta o CTA '+ Adicionar faltantes à lista' quando faltantes === 0 (REC-08)", () => {
    render(
      <RecipeDetailDrawer
        open
        recipe={{
          ...summaryWithMissing,
          missingIngredients: [],
          missingCount: 0,
        }}
        details={{
          ...detailsWithMissing,
          ingredients: detailsWithMissing.ingredients.slice(0, 3),
          missingIngredients: [],
        }}
        loading={false}
        error={null}
        isFavorite
        addedShoppingItems={{}}
        onClose={vi.fn()}
        onToggleFavorite={vi.fn()}
        onAddSingleIngredient={vi.fn()}
        onAddAllMissing={vi.fn()}
      />,
    );

    expect(screen.getByTestId("recipe-detail-availability-count")).toHaveTextContent(
      "3 de 3 disponíveis",
    );
    expect(screen.queryByTestId("recipe-detail-add-all-missing")).not.toBeInTheDocument();
  });

  it("bloqueia URLs inseguras (javascript:) no link externo", () => {
    render(
      <RecipeDetailDrawer
        open
        recipe={summaryWithMissing}
        details={{
          ...detailsWithMissing,
          recipeUrl: "javascript:alert(1)",
        }}
        loading={false}
        error={null}
        isFavorite={false}
        addedShoppingItems={{}}
        onClose={vi.fn()}
        onToggleFavorite={vi.fn()}
        onAddSingleIngredient={vi.fn()}
        onAddAllMissing={vi.fn()}
      />,
    );

    expect(screen.queryByTestId("recipe-detail-external-link")).not.toBeInTheDocument();
    expect(screen.getByTestId("recipe-detail-external-link-disabled")).toBeDisabled();
  });
});
