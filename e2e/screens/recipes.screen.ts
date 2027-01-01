import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

/**
 * Navigates directly to the /recipes ("O que cozinhar") page and waits for initial load.
 *
 * @param page - Playwright page instance
 */
export const navigateToRecipes = async (page: Page): Promise<void> => {
  await page.goto("/recipes");
  await expect(page).toHaveURL(/\/recipes(?:[?#].*)?$/);
  await expect(page.getByTestId("recipes-prioritize-expiring-toggle")).toBeVisible({
    timeout: 30000,
  });
};

/**
 * Waits for recipe search results to finish loading and asserts at least `minCount` real recipe cards.
 * Fails explicitly if the empty state is rendered instead of real recipes.
 *
 * @param page - Playwright page instance
 * @param minCount - Minimum expected recipe cards (default: 1)
 */
export const verifyRecipeCardsVisible = async (
  page: Page,
  minCount = 1,
): Promise<number> => {
  const cards = page.locator('[data-testid^="recipe-card-title-"]');
  await expect(cards.first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("recipes-empty-state")).toHaveCount(0);

  const count = await cards.count();
  expect(count).toBeGreaterThanOrEqual(minCount);
  await expect(page.getByTestId("recipes-summary-count")).toContainText(
    /\d+\s+receitas?/i,
  );
  return count;
};

/**
 * Opens the first visible recipe card's detail drawer and verifies real ingredient availability.
 *
 * @param page - Playwright page instance
 */
export const openFirstRecipeDetailAndVerify = async (page: Page): Promise<void> => {
  const firstOpenButton = page.locator('[data-testid^="recipe-card-open-"]').first();
  await firstOpenButton.click();

  const drawer = page.getByTestId("recipe-detail-drawer");
  await expect(drawer).toBeVisible({ timeout: 10000 });
  await expect(drawer.getByTestId("recipe-detail-title")).not.toBeEmpty();
  await expect(drawer.getByTestId("recipe-detail-ingredients-list")).toBeVisible({
    timeout: 15000,
  });
  await expect(drawer.getByTestId("recipe-detail-availability-count")).toContainText(
    /\d+\s+de\s+\d+\s+disponíveis/i,
  );
};

/**
 * Closes the recipe detail drawer.
 *
 * @param page - Playwright page instance
 */
export const closeRecipeDetail = async (page: Page): Promise<void> => {
  await page.getByTestId("recipe-detail-close").click();
  await expect(page.getByTestId("recipe-detail-drawer")).toHaveCount(0);
};
