import { test, expect } from "@playwright/test";
import { seedFullContext } from "../state/group.state";
import { seedStockWithLots, seedStockWithProducts } from "../state/stock.state";
import { seedActiveList } from "../state/list.state";
import { cleanupAll, resetGroupData } from "../state/cleanup.state";
import { testEmail, testGroupName } from "../fixtures/testData";
import * as AuthScreen from "../screens/auth.screen";
import * as StockScreen from "../screens/stock.screen";
import * as ListScreen from "../screens/list.screen";

/**
 * GH #178 / APE-3232: Marca no lote + equivalência por pacote predominante,
 * consolidação de alertas, campo Marca em /list e assistente Unificar por marca.
 */
test.describe("Marca no lote, Equivalência por Moda e Consolidação (GH #178)", () => {
  const password = "e2e-senha-segura-123";
  const email = testEmail("marca-lote");
  const groupName = testGroupName();
  let userId: string;
  let groupId: string;

  test.beforeAll(async () => {
    const ctx = await seedFullContext(email, password, "Marca Lote User", groupName);
    userId = ctx.userId;
    groupId = ctx.groupId;
  });

  test.afterAll(async () => {
    await cleanupAll(userId, groupId);
  });

  test.beforeEach(async () => {
    await resetGroupData(groupId);
    await seedActiveList(groupId);
  });

  test("exibe 16 kg · ≈ 3,2 pct de 5 kg, chips de marcas ativas e permite baixar lote específico na gaveta", async ({
    page,
  }) => {
    const { stockItemId, lotIds } = await seedStockWithLots(
      groupId,
      {
        nome: "Arroz Tipo 1",
        categoria: "Grãos",
        unidade: "Kg",
        quantidade: 16,
        quantidade_minima: 2,
        tamanho_porcao: 1,
        data_validade: "2027-08-12",
      },
      [
        {
          quantidade_inicial: 10,
          quantidade_restante: 10,
          unidade: "Kg",
          data_compra: "2027-01-01",
          data_validade: "2027-08-12",
          custo_total: 59.8,
          custo_unitario: 5.98,
          marca: "Camil",
          nome_original: "Arroz Tipo 1 Camil 5kg",
          pack_size: 5,
          pack_unit: "Kg",
          pack_label: "pct",
        },
        {
          quantidade_inicial: 5,
          quantidade_restante: 5,
          unidade: "Kg",
          data_compra: "2027-01-01",
          data_validade: "2027-09-20",
          custo_total: 28,
          custo_unitario: 5.6,
          marca: "Namorado",
          nome_original: "Arroz Tipo 1 Namorado 5kg",
          pack_size: 5,
          pack_unit: "Kg",
          pack_label: "pct",
        },
        {
          quantidade_inicial: 1,
          quantidade_restante: 1,
          unidade: "Kg",
          data_compra: "2027-01-01",
          data_validade: "2027-06-05",
          custo_total: 6.9,
          custo_unitario: 6.9,
          marca: "Tio João",
          nome_original: "Arroz Tipo 1 Tio João 1kg",
          pack_size: 1,
          pack_unit: "Kg",
          pack_label: "pct",
        },
      ],
    );

    await AuthScreen.performLogin(page, email, password);
    await StockScreen.navigateToStock(page);

    const card = page.getByTestId(`product-card-${stockItemId}`);
    await expect(card).toBeVisible();
    await expect(page.getByTestId(`product-quantity-equivalence-${stockItemId}`)).toContainText(
      "16 kg · ≈ 3,2 pct de 5 kg",
    );

    const chips = page.getByTestId(`product-brand-chips-${stockItemId}`);
    await expect(chips).toContainText("Camil 10 kg");
    await expect(chips).toContainText("Namorado 5 kg");
    await expect(chips).toContainText("Tio João 1 kg");

    await page.getByTestId(`product-lots-toggle-${stockItemId}`).click();
    await expect(page.getByTestId(`product-lots-drawer-${stockItemId}`)).toBeVisible();

    await page.getByTestId(`lot-consume-button-${lotIds[1]}`).click();
    await expect(page.getByTestId(`product-quantity-equivalence-${stockItemId}`)).toContainText(
      "15 kg · ≈ 3 pct de 5 kg",
    );
  });

  test("consolida alertas (Camil=0 + Namorado=5 kg => sem alerta) e insere 1 único item sem marca na lista quando ambos zeram", async ({
    page,
  }) => {
    const { stockItemId } = await seedStockWithLots(
      groupId,
      {
        nome: "Arroz Tipo 1",
        categoria: "Grãos",
        unidade: "Kg",
        quantidade: 5,
        quantidade_minima: 2,
        tamanho_porcao: 1,
        data_validade: "2027-09-20",
      },
      [
        {
          quantidade_inicial: 5,
          quantidade_restante: 0,
          unidade: "Kg",
          data_compra: "2026-12-20",
          marca: "Camil",
          pack_size: 5,
          pack_unit: "Kg",
          pack_label: "pct",
        },
        {
          quantidade_inicial: 5,
          quantidade_restante: 5,
          unidade: "Kg",
          data_compra: "2027-01-01",
          data_validade: "2027-09-20",
          marca: "Namorado",
          pack_size: 5,
          pack_unit: "Kg",
          pack_label: "pct",
        },
      ],
    );

    await AuthScreen.performLogin(page, email, password);
    await StockScreen.navigateToStock(page);

    const card = page.getByTestId(`product-card-${stockItemId}`);
    await expect(card).toBeVisible();
    await expect(card).not.toContainText("Baixo");
    await expect(card).not.toContainText("Zerado");
    await expect(page.getByTestId(`product-consolidated-ok-badge-${stockItemId}`)).toContainText(
      "Camil zerado · Saldo OK",
    );

    // Quando ambos zeram, lista inteligente insere 1 único item "Arroz Tipo 1" sem marca
    const { supabaseAdmin } = await import("../config/supabaseAdmin");
    await supabaseAdmin
      .from("stock_lots")
      .update({ quantidade_restante: 0 })
      .eq("stock_item_id", stockItemId);
    await supabaseAdmin
      .from("stock_items")
      .update({ quantidade: 0, quantidade_atual: 0 })
      .eq("id", stockItemId);

    await ListScreen.navigateToList(page);
    await ListScreen.clickGenerateSmartList(page);

    await expect(page.getByText("Arroz Tipo 1")).toHaveCount(1);
    await expect(page.locator("[data-testid^='shopping-item-brand-badge-']")).toHaveCount(0);
  });

  test("permite adicionar item com Marca opcional em /list e unificar duplicados legados preservando variantes", async ({
    page,
  }) => {
    await seedStockWithProducts(groupId, [
      {
        nome: "Arroz Tipo 1 Camil 5kg",
        categoria: "Grãos",
        unidade: "Kg",
        quantidade: 5,
        quantidade_minima: 2,
        data_validade: "2027-08-12",
      },
      {
        nome: "Arroz Tipo 1 Namorado 5kg",
        categoria: "Grãos",
        unidade: "Kg",
        quantidade: 5,
        quantidade_minima: 2,
        data_validade: "2027-09-20",
      },
      {
        nome: "Arroz Integral",
        categoria: "Grãos",
        unidade: "Kg",
        quantidade: 2,
        quantidade_minima: 1,
        data_validade: "2027-10-01",
      },
    ]);

    await AuthScreen.performLogin(page, email, password);
    await StockScreen.navigateToStock(page);

    await page.getByTestId("open-merge-assistant-button").click();
    await expect(page.getByTestId("merge-by-brand-modal")).toBeVisible();
    await expect(page.getByTestId("merge-modal-preservation-notice")).toContainText(
      "Arroz Integral",
    );
    await page.getByTestId("merge-modal-confirm-button").click();
    await expect(page.getByTestId("merge-modal-success")).toBeVisible();
    await page.getByTestId("merge-modal-view-stock-button").click();

    await expect(page.getByText("Arroz Tipo 1", { exact: true })).toBeVisible();
    await expect(page.getByText("Arroz Integral", { exact: true })).toBeVisible();

    await ListScreen.navigateToList(page);
    await page.getByTestId("smart-shopping-input").fill("Feijão Preto, 3x1kg, 23,70");
    await page.getByTestId("smart-brand-input").fill("Rosalito");
    await page.getByTestId("add-item-button").click();

    await expect(page.getByText("Feijão Preto")).toBeVisible();
    await expect(page.locator("[data-testid^='shopping-item-brand-badge-']").first()).toContainText(
      "Rosalito",
    );
  });
});
