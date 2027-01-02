import { expect, test, type Page } from "@playwright/test";
import { registerAppUpdatesModalHandler } from "../screens/auth.screen";

declare const process: {
  env: Record<string, string | undefined>;
};

const getCredentials = (): { email: string; password: string } => {
  const email = process.env.E2E_EMAIL ?? process.env.E2E_REMOTE_EMAIL ?? "";
  const password = process.env.E2E_PASSWORD ?? process.env.E2E_REMOTE_PASSWORD ?? "";

  return { email, password };
};

const submitLogin = async (page: Page, email: string, password: string): Promise<void> => {
  await page.goto("/login");
  await page.waitForLoadState("domcontentloaded");

  if (/\/(group|list)(?:[?#].*)?$/.test(page.url())) {
    return;
  }

  await expect(page).toHaveURL(/\/login(?:[?#].*)?$/);

  const loginForm = page.locator("form").first();
  await loginForm.locator('input[type="email"]').first().fill(email);
  await loginForm.locator('input[type="password"]').first().fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
};

const ensureInListPage = async (page: Page): Promise<void> => {
  await expect(page).toHaveURL(/\/(group|list)(?:[?#].*)?$/);

  // Login passes through /group while the active group is restored; wait for it to settle.
  const reachedList = await page
    .waitForURL(/\/list(?:[?#].*)?$/, { timeout: 10000 })
    .then(() => true)
    .catch(() => false);

  if (!reachedList) {
    const goToListButton = page.getByRole("button", { name: "Ir para a lista" });

    if (await goToListButton.isVisible()) {
      await goToListButton.click();
    } else {
      await page.getByLabel("Nome do grupo").fill(`e2e-grupo-${Date.now()}`);
      await page.getByRole("button", { name: "Criar" }).click();
      await page.getByRole("button", { name: /Ir para a lista|Continuar/ }).first().click();
    }
  }

  await expect(page).toHaveURL(/\/list(?:[?#].*)?$/);
  await expect(page.getByRole("heading", { name: "Lista de Compras" })).toBeVisible();
};

const dismissAppUpdatesModalIfVisible = async (page: Page): Promise<void> => {
  const modal = page.getByTestId("app-updates-modal");
  const isVisible = await modal
    .waitFor({ state: "visible", timeout: 3000 })
    .then(() => true)
    .catch(() => false);

  if (isVisible) {
    await modal.getByTestId("app-updates-close-button").click();
    await expect(modal).toBeHidden();
  }
};

test.describe("Desktop E2E - login e fluxo principal", () => {
  test("deve autenticar e validar fluxo de lista e estoque", async ({ page }) => {
    test.setTimeout(120000);

    const { email, password } = getCredentials();
    test.skip(
      !email || !password,
      "Defina E2E_EMAIL/E2E_PASSWORD (ou E2E_REMOTE_EMAIL/E2E_REMOTE_PASSWORD) para rodar este fluxo autenticado.",
    );

    const uniqueId = Date.now();
    const listItemName = `e2e-item-lista-${uniqueId}`;
    const stockItemName = `e2e-item-estoque-${uniqueId}`;

    await registerAppUpdatesModalHandler(page);

    await submitLogin(page, email, password);

    await ensureInListPage(page);
    await dismissAppUpdatesModalIfVisible(page);

    await page.getByTestId("smart-shopping-input").fill(`${listItemName}, 2, 9.90`);
    await page.getByRole("button", { name: "Adicionar" }).click();

    const listItemCard = page
      .locator("div")
      .filter({ has: page.getByText(listItemName, { exact: true }) })
      .filter({ has: page.getByTestId("remove-item-button") })
      .last();
    await expect(listItemCard).toBeVisible();
    await listItemCard.getByTestId("remove-item-button").click();
    await expect(page.getByText(listItemName)).toHaveCount(0);

    await page.getByTestId("nav-stock").click();
    await expect(page).toHaveURL(/\/stock(?:[?#].*)?$/);
    await expect(page.getByRole("button", { name: "Novo produto" })).toBeVisible();

    await page.getByRole("button", { name: "Novo produto" }).click();
    await page.getByLabel("Nome base do produto").fill(stockItemName);
    await page.getByLabel("Qtd comprada").fill("3");
    await page.getByLabel("Mínimo").fill("1");
    await page.getByTestId("product-save-button").click();

    const stockCard = page
      .locator('[data-testid^="product-card-"]')
      .filter({ hasText: stockItemName })
      .first();
    await expect(stockCard).toBeVisible();
    await expect(stockCard.getByText("Validade?")).toBeVisible();

    // Click the name: the card center holds the add-to-list action on compact cards.
    await stockCard.getByText(stockItemName, { exact: true }).click();
    await expect(page.getByRole("heading", { name: "Data de validade" })).toBeVisible();

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowIso = tomorrow.toISOString().slice(0, 10);

    await page.getByRole("textbox", { name: "Data de validade" }).fill(tomorrowIso);
    await page.getByRole("button", { name: "Salvar validade" }).click();
    await expect(page.getByRole("heading", { name: "Data de validade" })).toHaveCount(0);
    await expect(stockCard.getByText("Validade?")).toHaveCount(0);

    const removeButton = stockCard.getByRole("button", { name: `Remover ${stockItemName}` });
    await expect(removeButton).toBeVisible();
    await removeButton.click();
    await page.getByRole("button", { name: "Remover", exact: true }).click();

    await expect(page.getByText(stockItemName)).toHaveCount(0);
  });
});
