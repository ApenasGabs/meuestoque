import { test, expect } from "@playwright/test";
import { seedFullContext } from "../state/group.state";
import { seedStockWithProducts } from "../state/stock.state";
import { cleanupAll, resetGroupData } from "../state/cleanup.state";
import {
  buildRealPtBrRecipesStockProducts,
  testEmail,
  testGroupName,
} from "../fixtures/testData";
import * as AuthScreen from "../screens/auth.screen";
import * as RecipesScreen from "../screens/recipes.screen";

/**
 * REC-01..02: "O que cozinhar" (/recipes) E2E tests using real PT-BR & NFC-e products.
 *
 * Validates that 2+ expiring items do not zero out recipe results, non-culinary items
 * and brands are excluded/sanitized before querying SuperCook, and real recipe cards
 * plus details render with "Priorizar itens vencendo" enabled by default.
 */
test.describe("Recipes - O que cozinhar (produtos reais PT-BR)", () => {
  const password = "e2e-senha-segura-123";
  const email = testEmail("recipes");
  const groupName = testGroupName();
  let userId: string;
  let groupId: string;

  test.beforeAll(async () => {
    const ctx = await seedFullContext(email, password, "Recipes User", groupName);
    userId = ctx.userId;
    groupId = ctx.groupId;
  });

  test.afterAll(async () => {
    await cleanupAll(userId, groupId);
  });

  test.beforeEach(async () => {
    await resetGroupData(groupId);
    const { supabaseAdmin } = await import("../config/supabaseAdmin");
    await supabaseAdmin
      .from("shopping_lists")
      .insert({ group_id: groupId, ativa: true, status: "active" });
  });

  test("REC-01: deve exibir cards de receitas reais com 2+ itens vencendo, filtrar limpeza/marcas NFC-e e abrir detalhe", async ({
    page,
  }) => {
    test.setTimeout(90000);

    await seedStockWithProducts(groupId, buildRealPtBrRecipesStockProducts());

    const supercookVoiceQueries: string[] = [];
    const supercookFocusValues: string[] = [];

    page.on("request", (request) => {
      const url = request.url();
      if (url.includes("/api/supercook/dyn/voice_input")) {
        const parsed = new URL(url);
        supercookVoiceQueries.push((parsed.searchParams.get("q") ?? "").toLowerCase());
      }
      if (url.includes("/api/supercook/dyn/results")) {
        const body = request.postData() ?? "";
        const params = new URLSearchParams(body);
        supercookFocusValues.push(params.get("focus") ?? "");
      }
    });

    await AuthScreen.performLogin(page, email, password);
    await RecipesScreen.navigateToRecipes(page);

    const prioritizeToggle = page.getByTestId("recipes-prioritize-expiring-toggle");
    await expect(prioritizeToggle).toBeChecked();

    // Deve exibir cards reais de receitas (>= 1) com "Priorizar itens vencendo" ligado
    await RecipesScreen.verifyRecipeCardsVisible(page, 1);

    // Garante que nenhuma query usou múltiplos itens separados por vírgula em focus= (AND estrito)
    expect(supercookFocusValues.some((focus) => focus.includes(","))).toBe(false);
    expect(supercookFocusValues).toContain("");

    // Garante que termos de limpeza/higiene e marcas NFC-e não vazaram para o provedor
    const allSentIngredients = supercookVoiceQueries.join(",");
    expect(allSentIngredients).not.toContain("detergente");
    expect(allSentIngredients).not.toContain("papel toalha");
    expect(allSentIngredients).not.toContain("lebre");
    expect(allSentIngredients).not.toContain("namorado");
    expect(allSentIngredients).not.toContain("rosalito");
    expect(allSentIngredients).not.toContain("*k*");

    // Abre o detalhe de uma receita real e valida ingredientes reais disponíveis/faltantes
    await RecipesScreen.openFirstRecipeDetailAndVerify(page);
    await RecipesScreen.closeRecipeDetail(page);

    // Desligar e religar o toggle mantém sugestões reais funcionando
    await prioritizeToggle.click();
    await expect(prioritizeToggle).not.toBeChecked();
    await RecipesScreen.verifyRecipeCardsVisible(page, 1);
  });
});
