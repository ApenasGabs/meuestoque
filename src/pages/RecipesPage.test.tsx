import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as webData from "../lib/webData";
import * as favoriteRecipesService from "../services/favoriteRecipesService";
import type { RecipeProvider } from "../services/recipeProvider";
import { useAuthStore } from "../stores/authStore";
import { useExpiryAlertStore } from "../stores/expiryAlertStore";
import { useFreezerStore } from "../stores/freezerStore";
import { useGroupStore } from "../stores/groupStore";
import { useRecipeStore } from "../stores/recipeStore";
import { useStockStore } from "../stores/stockStore";
import { RecipesPage } from "./RecipesPage";

vi.mock("../services/favoriteRecipesService", () => ({
  listFavoriteRecipes: vi.fn(),
  saveFavoriteRecipe: vi.fn(),
  removeFavoriteRecipe: vi.fn(),
}));

const createStockRecord = (id: string, nome: string, expiryDate: string) => ({
  id,
  group_id: "group-1",
  nome,
  categoria: "Alimentos",
  unidade: "Un" as const,
  quantidade: 2,
  quantidade_minima: 1,
  tamanho_porcao: 1,
  na_lista: false,
  auto_adicionar_lista: true,
  consumo_frequencia: "weekly" as const,
  consumo_valor: 1,
  data_compra: "2026-12-30",
  data_validade: expiryDate,
  data_validade_alerta: expiryDate,
  validade_nao_aplica: false,
  ultimo_consumo_auto_em: null,
  criado_em: "2026-12-30T00:00:00Z",
  atualizado_em: "2026-12-30T00:00:00Z",
  pack_label: null,
  pack_size: null,
  product_id: null,
  archived_at: null,
});

describe("RecipesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setUser("user-1", "Gabriel");
    useGroupStore.getState().setGroup("group-1", "Casa", "ABC123");
    useExpiryAlertStore.getState().clearPreferences();
    useRecipeStore.getState().clearRecipes();
    useFreezerStore.setState({ items: [], loading: false });
    useStockStore.setState({
      items: [
        createStockRecord("s1", "Frango", "2020-01-02"),
        createStockRecord("s2", "Arroz", "2099-01-01"),
      ],
      archivedItems: [],
      loading: false,
    });
    vi.mocked(favoriteRecipesService.listFavoriteRecipes).mockResolvedValue([]);
    vi.mocked(favoriteRecipesService.saveFavoriteRecipe).mockResolvedValue({
      id: "fav-1",
      group_id: "group-1",
      provider: "supercook",
      external_recipe_id: "r1",
      title: "Frango cremoso com arroz",
      domain: "tudogostoso.com.br",
      recipe_url: "https://tudogostoso.com.br/frango",
      image_url: null,
      metadata: {},
      created_by: "user-1",
      created_at: "2027-01-01T00:00:00Z",
    });
  });

  it("carrega receitas, respeita toggle de vencendo, abre detalhe e adiciona faltantes à lista", async () => {
    const searchRecipes = vi.fn().mockResolvedValue({
      provider: "supercook",
      recipes: [
        {
          id: "r1",
          provider: "supercook",
          title: "Frango cremoso com arroz",
          domain: "tudogostoso.com.br",
          imageUrl: null,
          recipeUrl: null,
          usedIngredients: ["frango", "arroz"],
          missingIngredients: [],
          missingCount: 0,
          usesExpiringIngredient: true,
          hasVideo: true,
          tags: ["Jantar"],
          rating: 4.8,
          timeInMinutes: 35,
        },
        {
          id: "r2",
          provider: "supercook",
          title: "Risoto de abobrinha",
          domain: "guiadacozinha.com.br",
          imageUrl: null,
          recipeUrl: null,
          usedIngredients: ["arroz"],
          missingIngredients: ["vinho branco"],
          missingCount: 1,
          usesExpiringIngredient: false,
          hasVideo: false,
          tags: [],
        },
      ],
      totalAvailableNow: 1,
      totalPossibilities: 2,
      normalizedIngredients: ["frango", "arroz"],
      expiringIngredients: ["frango"],
    });

    const getRecipeDetails = vi.fn().mockResolvedValue({
      id: "r2",
      provider: "supercook",
      title: "Risoto de abobrinha",
      domain: "guiadacozinha.com.br",
      recipeUrl: "https://guiadacozinha.com.br/risoto",
      imageUrl: null,
      rating: 4.6,
      timeInMinutes: 45,
      ingredients: [
        { text: "Arroz arbóreo 1 xícara", matchedIngredients: ["arroz"], isAvailable: true },
        { text: "Vinho branco 1/2 xícara", matchedIngredients: [], isAvailable: false },
      ],
      usedIngredients: ["arroz"],
      missingIngredients: ["vinho branco"],
      tags: ["Jantar"],
      videoUrl: null,
    });

    const provider: RecipeProvider = {
      providerName: "supercook",
      normalizeIngredients: vi.fn().mockResolvedValue(["frango", "arroz"]),
      searchRecipes,
      getRecipeDetails,
    };
    useRecipeStore.getState().setProvider(provider);

    const addSpy = vi.spyOn(webData, "autoAddToShoppingList").mockResolvedValue(true);

    render(
      <MemoryRouter>
        <RecipesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("recipes-summary-count")).toHaveTextContent("2 receitas");
    expect(screen.getByTestId("recipe-card-r1")).toBeInTheDocument();
    expect(screen.getByTestId("recipe-card-r2")).toBeInTheDocument();

    // Toggle "Priorizar itens vencendo" dispara nova busca com prioritizeExpiring: false
    fireEvent.click(screen.getByTestId("recipes-prioritize-expiring-toggle"));
    await waitFor(() => {
      expect(searchRecipes).toHaveBeenCalledTimes(2);
    });
    expect(searchRecipes.mock.calls[1][1].prioritizeExpiring).toBe(false);

    // Favoritar receita r1 pelo card
    fireEvent.click(screen.getByTestId("recipe-card-favorite-r1"));
    await waitFor(() => {
      expect(favoriteRecipesService.saveFavoriteRecipe).toHaveBeenCalled();
    });

    // Abrir detalhe de r2 e enviar faltante à lista
    fireEvent.click(screen.getByTestId("recipe-card-open-r2"));
    expect(await screen.findByTestId("recipe-detail-drawer")).toBeInTheDocument();
    expect(await screen.findByTestId("recipe-detail-availability-count")).toHaveTextContent(
      "1 de 2 disponíveis",
    );

    fireEvent.click(screen.getByTestId("recipe-detail-add-all-missing"));
    await waitFor(() => {
      expect(addSpy).toHaveBeenCalledWith("group-1", "vinho branco", "Outros");
    });
  });

  it("exibe estado de erro amigável com botão de tentar novamente", async () => {
    const searchRecipes = vi
      .fn()
      .mockRejectedValueOnce(new Error("Serviço de receitas indisponível"))
      .mockResolvedValueOnce({
        provider: "supercook",
        recipes: [],
        totalAvailableNow: 0,
        totalPossibilities: 0,
        normalizedIngredients: ["frango", "arroz"],
        expiringIngredients: [],
      });

    useRecipeStore.getState().setProvider({
      providerName: "supercook",
      normalizeIngredients: vi.fn(),
      searchRecipes,
      getRecipeDetails: vi.fn(),
    });

    render(
      <MemoryRouter>
        <RecipesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("recipes-error-state")).toBeInTheDocument();
    expect(screen.getByText("Receitas indisponíveis no momento")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("recipes-error-retry"));
    expect(await screen.findByTestId("recipes-empty-state")).toBeInTheDocument();
  });
});
