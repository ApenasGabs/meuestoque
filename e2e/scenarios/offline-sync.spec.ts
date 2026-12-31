import { expect, test, type Page } from "@playwright/test";
import { testEmail, testGroupName } from "../fixtures/testData";
import * as AuthScreen from "../screens/auth.screen";
import * as ListScreen from "../screens/list.screen";
import { cleanupAll, resetGroupData } from "../state/cleanup.state";
import { seedFullContext } from "../state/group.state";
import { seedActiveList } from "../state/list.state";

declare const process: {
  env: Record<string, string | undefined>;
};

const hasServiceRoleSeed = Boolean(
  (process.env.E2E_SUPABASE_URL || process.env.VITE_SUPABASE_URL) &&
    process.env.E2E_SUPABASE_SERVICE_ROLE_KEY,
);

const getFallbackCredentials = (): { email: string; password: string } => ({
  email: process.env.E2E_EMAIL ?? process.env.E2E_REMOTE_EMAIL ?? "",
  password: process.env.E2E_PASSWORD ?? process.env.E2E_REMOTE_PASSWORD ?? "",
});

const removeItemIfPresent = async (page: Page, itemName: string): Promise<void> => {
  const itemRow = page
    .locator("div")
    .filter({ has: page.getByText(itemName, { exact: true }) })
    .filter({ has: page.getByTestId("remove-item-button") })
    .last();

  if ((await itemRow.count()) > 0 && (await itemRow.isVisible().catch(() => false))) {
    await itemRow.getByTestId("remove-item-button").click();
    await expect(page.getByText(itemName, { exact: true })).toHaveCount(0);
  }
};

/**
 * OFF-01..02: Fluxo E2E completo de PWA offline, persistência em IndexedDB pós-reload,
 * indicador de sincronização (4 estados), banner offline e retentativa manual em erro.
 */
test.describe("PWA Offline & Sync Indicator", () => {
  const generatedPassword = "e2e-senha-segura-123";
  const generatedEmail = testEmail("offline-sync");
  const groupName = testGroupName();
  let email = generatedEmail;
  let password = generatedPassword;
  let userId: string | null = null;
  let groupId: string | null = null;

  test.beforeAll(async () => {
    if (hasServiceRoleSeed) {
      const ctx = await seedFullContext(
        generatedEmail,
        generatedPassword,
        "Offline Sync User",
        groupName,
      );
      userId = ctx.userId;
      groupId = ctx.groupId;
      return;
    }

    const fallback = getFallbackCredentials();
    email = fallback.email;
    password = fallback.password;
  });

  test.afterAll(async () => {
    if (userId || groupId) {
      await cleanupAll(userId ?? "", groupId ?? "");
    }
  });

  test.beforeEach(async () => {
    if (hasServiceRoleSeed && groupId) {
      await resetGroupData(groupId);
      await seedActiveList(groupId);
    } else {
      const fallback = getFallbackCredentials();
      test.skip(
        !fallback.email || !fallback.password,
        "Defina E2E_SUPABASE_SERVICE_ROLE_KEY ou E2E_EMAIL/E2E_PASSWORD para rodar os testes E2E offline.",
      );
    }
  });

  test("OFF-01: setOffline(true) -> mutação -> reload -> setOffline(false) -> sync automático", async ({
    context,
    page,
  }) => {
    test.setTimeout(90000);
    const offlineItemName = `Café Offline ${Date.now()}`;

    await AuthScreen.performLogin(page, email, password);
    await ListScreen.navigateToList(page);

    const syncChip = page.getByTestId("sync-indicator-chip");
    await expect(syncChip).toBeVisible();
    await expect(syncChip).toHaveAttribute("data-sync-status", "synced");

    // Garante que o Service Worker assumiu controle antes do reload offline (build preview/prod)
    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            const nav = navigator as {
              serviceWorker?: {
                ready: Promise<unknown>;
                controller: unknown;
              };
            };
            if (!nav.serviceWorker) return false;
            await nav.serviceWorker.ready;
            return Boolean(nav.serviceWorker.controller);
          }),
        { timeout: 15000, message: "Service Worker não assumiu controle antes do teste offline" },
      )
      .toBe(true);

    await context.setOffline(true);
    await expect(syncChip).toHaveAttribute("data-sync-status", "offline");

    await ListScreen.addItemViaSmartInput(page, `${offlineItemName}, 2, 14.50`);
    await expect(page.getByText(offlineItemName, { exact: true })).toBeVisible();

    const offlineBanner = page.getByTestId("offline-banner");
    await expect(offlineBanner).toBeVisible();
    await expect(offlineBanner).toContainText("Offline · 1 ação pendente");

    // Reload da página ainda offline: PWA + IndexedDB mantêm shell, pendência e estado
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("shopping-list-heading")).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(offlineItemName, { exact: true })).toBeVisible();
    await expect(syncChip).toHaveAttribute("data-sync-status", "offline");
    await expect(offlineBanner).toBeVisible();
    await expect(offlineBanner).toContainText("Offline · 1 ação pendente");

    // Dismiss não bloqueante do banner offline
    await page.getByTestId("offline-banner-dismiss").click();
    await expect(offlineBanner).toBeHidden();

    // Reconexão dispara replay automático da fila IndexedDB
    await context.setOffline(false);
    await expect(syncChip).toHaveAttribute("data-sync-status", "synced", { timeout: 20000 });
    await expect(offlineBanner).toBeHidden();

    // Reload online confirma persistência real no Supabase após sync
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("shopping-list-heading")).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(offlineItemName, { exact: true })).toBeVisible();
    await expect(syncChip).toHaveAttribute("data-sync-status", "synced");

    await removeItemIfPresent(page, offlineItemName);
  });

  test("OFF-02: erro de sincronização exibe estado error e permite retentativa manual", async ({
    context,
    page,
  }) => {
    test.setTimeout(90000);
    const retryItemName = `Arroz Retry ${Date.now()}`;

    await AuthScreen.performLogin(page, email, password);
    await ListScreen.navigateToList(page);

    const syncChip = page.getByTestId("sync-indicator-chip");
    await expect(syncChip).toHaveAttribute("data-sync-status", "synced");

    await context.setOffline(true);
    await ListScreen.addItemViaSmartInput(page, `${retryItemName}, 1, 9.90`);
    await expect(page.getByText(retryItemName, { exact: true })).toBeVisible();

    // Simula falha HTTP 500 do servidor durante o replay automático ao voltar online
    await page.route("**/rest/v1/items*", async (route) => {
      if (route.request().method() === "POST") {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "Erro simulado no servidor" }),
        });
        return;
      }
      await route.continue();
    });

    await context.setOffline(false);
    await expect(syncChip).toHaveAttribute("data-sync-status", "error", { timeout: 20000 });

    // Libera endpoint e aciona retentativa manual no botão Erro de Sync
    await page.unroute("**/rest/v1/items*");
    await syncChip.click();
    await expect(syncChip).toHaveAttribute("data-sync-status", "synced", { timeout: 20000 });

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("shopping-list-heading")).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(retryItemName, { exact: true })).toBeVisible();

    await removeItemIfPresent(page, retryItemName);
  });
});
