import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FreezerItem } from "../domain/freezerRules";
import * as webData from "../lib/webData";
import * as favoriteRecipesService from "../services/favoriteRecipesService";
import type { RecipeProvider, StockIngredientInput } from "../services/recipeProvider";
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

const createStockRecord = (
  id: string,
  nome: string,
  expiryDate: string,
  groupId = "group-1",
) => ({
  id,
  group_id: groupId,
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

const createFreezerRecord = (
  id: string,
  nome: string,
  groupId = "group-1",
): FreezerItem => ({
  id,
  group_id: groupId,
  created_by: "user-1",
  nome,
  origem: "industrializado",
  categoria_freezer: "carnes_aves_peixes",
  tags: [],
  data_congelamento: "2026-12-20",
  validade_congelado: "2099-01-01",
  dias_validade_descongelado: 2,
  sugestao_automatica_validade: true,
  quantidade: 1,
  unidade: "pct",
  porcoes_por_recipiente: 1,
  peso_estimado: 500,
  tipo_embalagem: "embalagem_vacuo",
  compartimento: "gaveta_meio_1",
  status: "congelado",
  data_inicio_descongelamento: null,
  limite_consumo_descongelado: null,
  metodo_descongelamento: "geladeira_lento",
  observacoes: null,
  created_at: "2026-12-20T00:00:00Z",
  updated_at: "2026-12-20T00:00:00Z",
});

const originalFetchStockItems = useStockStore.getState().fetchItems;
const originalFetchFreezerItems = useFreezerStore.getState().fetchItems;

describe("RecipesPage", () => {
  let fetchStockItemsMock: ReturnType<typeof vi.fn>;
  let fetchFreezerItemsMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchStockItemsMock = vi.fn().mockResolvedValue(undefined);
    fetchFreezerItemsMock = vi.fn().mockResolvedValue(undefined);
    useAuthStore.getState().setUser("user-1", "Gabriel");
    useGroupStore.getState().setGroup("group-1", "Casa", "ABC123");
    useExpiryAlertStore.getState().clearPreferences();
    useRecipeStore.getState().clearRecipes();
    useFreezerStore.setState({
      items: [],
      loading: false,
      fetchItems: fetchFreezerItemsMock as unknown as typeof originalFetchFreezerItems,
    });
    useStockStore.setState({
      items: [
        createStockRecord("s1", "Frango", "2020-01-02"),
        createStockRecord("s2", "Arroz", "2099-01-01"),
      ],
      archivedItems: [],
      loading: false,
      fetchItems: fetchStockItemsMock as unknown as typeof originalFetchStockItems,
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

  afterEach(() => {
    useStockStore.setState({ fetchItems: originalFetchStockItems });
    useFreezerStore.setState({ fetchItems: originalFetchFreezerItems });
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
    const summaryBanner = screen.getByTestId("recipes-summary-banner");
    const prioritizeCard = screen.getByTestId("recipes-prioritize-expiring-card");
    expect(summaryBanner.parentElement).toBe(prioritizeCard.parentElement);
    expect(summaryBanner.parentElement).toHaveClass("md:flex-row");
    expect(prioritizeCard).toHaveClass("md:min-w-[300px]", "lg:min-w-[360px]");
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

  it("carrega estoque e freezer apenas 1x por groupId quando ambos estão vazios (sem loop infinito)", async () => {
    fetchStockItemsMock.mockImplementation(async () => {
      useStockStore.setState({ loading: true });
      await Promise.resolve();
      useStockStore.setState({ items: [], loading: false });
    });
    fetchFreezerItemsMock.mockImplementation(async () => {
      useFreezerStore.setState({ loading: true });
      await Promise.resolve();
      useFreezerStore.setState({ items: [], loading: false });
    });

    useStockStore.setState({ items: [], archivedItems: [], loading: false });
    useFreezerStore.setState({ items: [], loading: false });

    const searchRecipes = vi.fn();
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

    expect(await screen.findByTestId("recipes-empty-state")).toBeInTheDocument();

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchStockItemsMock).toHaveBeenCalledTimes(1);
    expect(fetchStockItemsMock).toHaveBeenCalledWith("group-1", { includeArchived: true });
    expect(fetchFreezerItemsMock).toHaveBeenCalledTimes(1);
    expect(fetchFreezerItemsMock).toHaveBeenCalledWith("group-1");
    expect(favoriteRecipesService.listFavoriteRecipes).toHaveBeenCalledTimes(1);
    expect(searchRecipes).not.toHaveBeenCalled();

    // Troca de grupo dispara exatamente 1 novo carregamento para o novo groupId
    act(() => {
      useGroupStore.getState().setGroup("group-2", "Praia", "XYZ789");
    });

    await waitFor(() => {
      expect(fetchStockItemsMock).toHaveBeenCalledTimes(2);
      expect(fetchFreezerItemsMock).toHaveBeenCalledTimes(2);
    });
    expect(fetchStockItemsMock).toHaveBeenLastCalledWith("group-2", { includeArchived: true });
    expect(fetchFreezerItemsMock).toHaveBeenLastCalledWith("group-2");
  });

  it("filtra itens de estoque e freezer pelo groupId ativo evitando vazamento entre grupos", async () => {
    useStockStore.setState({
      items: [
        createStockRecord("s1", "Frango", "2099-01-01", "group-1"),
        createStockRecord("s2", "Picanha", "2099-01-01", "group-2"),
      ],
      archivedItems: [],
      loading: false,
    });
    useFreezerStore.setState({
      items: [
        createFreezerRecord("f1", "Tilápia", "group-1"),
        createFreezerRecord("f2", "Sorvete", "group-2"),
      ],
      loading: false,
    });

    const searchRecipes = vi.fn().mockResolvedValue({
      provider: "supercook",
      recipes: [],
      totalAvailableNow: 0,
      totalPossibilities: 0,
      normalizedIngredients: ["frango", "tilápia"],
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

    await waitFor(() => {
      expect(searchRecipes).toHaveBeenCalledTimes(1);
    });

    const ingredientsSent = searchRecipes.mock.calls[0][0].map(
      (item: StockIngredientInput) => item.rawName,
    );
    expect(ingredientsSent).toContain("Frango");
    expect(ingredientsSent).toContain("Tilápia");
    expect(ingredientsSent).not.toContain("Picanha");
    expect(ingredientsSent).not.toContain("Sorvete");
  });

  it("mantém o toggle visível no estado vazio e orienta desligar Priorizar itens vencendo", async () => {
    const soonIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    useStockStore.setState({
      items: [createStockRecord("s1", "Peito de Frango Sadia 1kg", soonIso, "group-1")],
      archivedItems: [],
      loading: false,
    });
    useFreezerStore.setState({ items: [], loading: false });

    const searchRecipes = vi.fn().mockResolvedValue({
      provider: "supercook",
      recipes: [],
      totalAvailableNow: 0,
      totalPossibilities: 0,
      normalizedIngredients: ["frango"],
      expiringIngredients: ["frango"],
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

    const emptyState = await screen.findByTestId("recipes-empty-state");
    expect(emptyState).toHaveTextContent('Priorizar itens vencendo');
    expect(screen.getByTestId("recipes-prioritize-expiring-toggle")).toBeVisible();
    const prioritizeCard = screen.getByTestId("recipes-prioritize-expiring-card");
    expect(prioritizeCard).toHaveClass("w-full");
    expect(prioritizeCard).not.toHaveClass("md:min-w-[300px]");
  });
});
