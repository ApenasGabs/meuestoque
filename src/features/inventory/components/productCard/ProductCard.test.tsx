import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProductCard } from "./ProductCard";
import type { InventoryProduct } from "../../types";

const product: InventoryProduct = {
  id: "prod-1",
  name: "Arroz Branco 5kg",
  quantity: 2,
  minStock: 4,
  categoryId: "Outros",
  unit: "Un",
};

const renderCard = (): void => {
  render(
    <ProductCard
      product={product}
      onEdit={vi.fn()}
      onAddToList={vi.fn()}
      onRemove={vi.fn()}
    />,
  );
};

describe("ProductCard - layout da linha de quantidade/percentual", () => {
  it("renderiza o percentual sem posicionamento absoluto (nao sobrepoe o botao Consumir)", () => {
    renderCard();

    const percent = screen.getByText("50%");
    expect(percent).toBeInTheDocument();
    expect(percent.className).not.toMatch(/\babsolute\b/);
    expect(percent.className).not.toMatch(/left-1\/2|-translate-x-1\/2/);
  });

  it("mantem percentual e quantidade no mesmo grupo, separado do botao Consumir", () => {
    renderCard();

    const percent = screen.getByText("50%");
    const consume = screen.getByRole("button", { name: /Consumir Arroz Branco 5kg/ });

    expect(consume).toBeEnabled();
    expect(percent.parentElement?.contains(consume)).toBe(false);
    expect(percent.parentElement?.textContent).toContain("2 un");
  });

  it("exibe metadados de consumo automatico e ruptura com legibilidade WCAG AA (sem opacity-40 nem text-[9px])", () => {
    render(
      <ProductCard
        product={{
          ...product,
          quantity: 2,
          packSize: 1,
          packLabel: "pct",
          consumeValue: 1,
          consumeFrequency: "daily",
          portionSize: 1,
        }}
        onEdit={vi.fn()}
        onAddToList={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    const autoConsume = screen.getByText("⏰ -1/dia");
    const autoConsumeRow = autoConsume.parentElement as HTMLElement;
    expect(autoConsumeRow.className).toContain("text-xs");
    expect(autoConsumeRow.className).toContain("text-base-content/75");
    expect(autoConsumeRow.className).not.toContain("opacity-40");
    expect(autoConsumeRow.className).not.toContain("text-[9px]");

    const runout = screen.getByText(/dura ~2d/);
    expect(runout.className).toContain("text-error");
    expect(runout.className).toContain("font-bold");

    const eqSpan = screen.getByTestId(`product-quantity-equivalence-${product.id}`);
    expect(eqSpan).toHaveTextContent("2 un · 2 pct de 1 un");
    expect(eqSpan.className).not.toContain("opacity-60");
  });

  it("exibe badge e botao de alarme de preco quando configurados", () => {
    const onConfigureAlarm = vi.fn();
    render(
      <ProductCard
        product={product}
        onEdit={vi.fn()}
        onAddToList={vi.fn()}
        onRemove={vi.fn()}
        onConfigureAlarm={onConfigureAlarm}
        priceAlarm={{
          id: "alarm-1",
          groupId: "group-1",
          createdBy: null,
          sourceType: "stock",
          sourceItemId: product.id,
          itemName: product.name,
          baseProduct: "Arroz Branco",
          targetPrice: 24.5,
          active: true,
          lastCheckedPrice: 21.0,
          lastCheckedSource: "Lista de Compras",
          lastCheckedAt: "2026-12-02T10:00:00.000Z",
          lastNotifiedPrice: 21.0,
          lastNotifiedAt: "2026-12-02T10:00:00.000Z",
          createdAt: "2026-12-01T10:00:00.000Z",
          updatedAt: "2026-12-02T10:00:00.000Z",
        }}
      />,
    );

    expect(screen.getByText("Alarme < R$ 24,50")).toBeInTheDocument();
    const alarmBtn = screen.getByTestId(`product-alarm-button-${product.id}`);
    alarmBtn.click();
    expect(onConfigureAlarm).toHaveBeenCalledWith(product);

    const footer = screen.getByTestId(`product-card-footer-${product.id}`);
    const actions = screen.getByTestId(`product-card-actions-${product.id}`);
    expect(footer.className).toContain("flex-wrap");
    expect(actions.className).toContain("flex-wrap");
  });

  it("respeita expiryAlertWindow configuravel e oculta alerta de validade quando quantity <= 0 ou naoAplicaValidade", () => {
    const today = new Date();
    const in10Days = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 10);
    const yyyy = in10Days.getFullYear();
    const mm = String(in10Days.getMonth() + 1).padStart(2, "0");
    const dd = String(in10Days.getDate()).padStart(2, "0");
    const validity10d = `${yyyy}-${mm}-${dd}`;

    const { rerender } = render(
      <ProductCard
        product={{ ...product, quantity: 2, validityDate: validity10d }}
        expiryAlertWindow={{ days: 7, hours: null }}
        onEdit={vi.fn()}
        onAddToList={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    expect(screen.queryByTestId(`product-expiry-badge-${product.id}`)).not.toBeInTheDocument();

    rerender(
      <ProductCard
        product={{ ...product, quantity: 2, validityDate: validity10d }}
        expiryAlertWindow={{ days: 14, hours: null }}
        onEdit={vi.fn()}
        onAddToList={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    expect(screen.getByTestId(`product-expiry-badge-${product.id}`)).toHaveTextContent("Vence em 10d");

    rerender(
      <ProductCard
        product={{ ...product, quantity: 0, validityDate: validity10d }}
        expiryAlertWindow={{ days: 14, hours: null }}
        onEdit={vi.fn()}
        onAddToList={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    expect(screen.queryByTestId(`product-expiry-badge-${product.id}`)).not.toBeInTheDocument();

    rerender(
      <ProductCard
        product={{ ...product, quantity: 2, validityDate: validity10d, naoAplicaValidade: true }}
        expiryAlertWindow={{ days: 14, hours: null }}
        onEdit={vi.fn()}
        onAddToList={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    expect(screen.queryByTestId(`product-expiry-badge-${product.id}`)).not.toBeInTheDocument();
  });
});

describe("ProductCard - Arquivar e Restaurar", () => {
  beforeEach(() => {
    const setDialogsOpen = (isOpen: boolean): void => {
      document.querySelectorAll("dialog").forEach((element) => {
        if (isOpen) {
          element.setAttribute("open", "");
        } else {
          element.removeAttribute("open");
        }
      });
    };
    HTMLDialogElement.prototype.showModal = vi.fn(() => {
      setDialogsOpen(true);
    });
    HTMLDialogElement.prototype.close = vi.fn(() => {
      setDialogsOpen(false);
    });
  });

  it("abre modal de confirmacao ao clicar em Arquivar e chama onArchive", async () => {
    const onArchive = vi.fn().mockResolvedValue(undefined);
    render(
      <ProductCard
        product={product}
        onEdit={vi.fn()}
        onAddToList={vi.fn()}
        onRemove={vi.fn()}
        onArchive={onArchive}
      />,
    );

    fireEvent.click(screen.getByTestId(`product-archive-button-${product.id}`));
    expect(screen.getByTestId("archive-confirm-modal")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("archive-confirm-submit-btn"));
    await waitFor(() => {
      expect(onArchive).toHaveBeenCalledWith(product);
    });
  });

  it("renderiza estado visual arquivado com badge, Restaurar, Excluir e Historico", async () => {
    const onRestore = vi.fn().mockResolvedValue(undefined);
    const onViewHistory = vi.fn();
    const archivedProduct: InventoryProduct = {
      ...product,
      archivedAt: "2026-12-30T10:00:00Z",
    };

    render(
      <ProductCard
        product={archivedProduct}
        onEdit={vi.fn()}
        onAddToList={vi.fn()}
        onRemove={vi.fn()}
        onRestore={onRestore}
        onViewHistory={onViewHistory}
      />,
    );

    expect(screen.getByTestId(`product-archived-badge-${product.id}`)).toHaveTextContent(
      "Arquivado",
    );
    expect(screen.getByText(/Em arquivo/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Consumir/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Editar/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Histórico/i }));
    expect(onViewHistory).toHaveBeenCalledWith(archivedProduct);

    fireEvent.click(screen.getByTestId(`product-restore-button-${product.id}`));
    await waitFor(() => {
      expect(onRestore).toHaveBeenCalledWith(archivedProduct);
    });
  });
});

describe("ProductCard - Equivalência por Moda, Chips de Marca e Gaveta de Lotes (GH #178)", () => {
  it("exibe 16 kg · ≈ 3,2 pct de 5 kg, chips de marcas ativas e permite baixar lote específico na gaveta", () => {
    const onConsume = vi.fn();
    const onConsumeLot = vi.fn();
    const arrozConsolidado: InventoryProduct = {
      id: "arroz-tipo-1",
      name: "Arroz Tipo 1",
      quantity: 16,
      minStock: 2,
      categoryId: "Grãos",
      unit: "Kg",
      portionSize: 1,
      lots: [
        {
          id: "lot-camil",
          stock_item_id: "arroz-tipo-1",
          source_list_item_id: null,
          quantidade_inicial: 10,
          quantidade_restante: 10,
          unidade: "Kg",
          custo_total: 59.8,
          custo_unitario: 5.98,
          fator_consumo: null,
          data_compra: "2027-01-01",
          data_validade: "2027-08-12",
          created_by: null,
          created_at: "2027-01-01T10:00:00Z",
          marca: "Camil",
          pack_size: 5,
          pack_unit: "Kg",
          pack_label: "pct",
        },
        {
          id: "lot-namorado",
          stock_item_id: "arroz-tipo-1",
          source_list_item_id: null,
          quantidade_inicial: 5,
          quantidade_restante: 5,
          unidade: "Kg",
          custo_total: 28,
          custo_unitario: 5.6,
          fator_consumo: null,
          data_compra: "2027-01-01",
          data_validade: "2027-09-20",
          created_by: null,
          created_at: "2027-01-01T11:00:00Z",
          marca: "Namorado",
          pack_size: 5,
          pack_unit: "Kg",
          pack_label: "pct",
        },
        {
          id: "lot-tio-joao",
          stock_item_id: "arroz-tipo-1",
          source_list_item_id: null,
          quantidade_inicial: 1,
          quantidade_restante: 1,
          unidade: "Kg",
          custo_total: 6.9,
          custo_unitario: 6.9,
          fator_consumo: null,
          data_compra: "2027-01-01",
          data_validade: "2027-06-05",
          created_by: null,
          created_at: "2027-01-01T12:00:00Z",
          marca: "Tio João",
          pack_size: 1,
          pack_unit: "Kg",
          pack_label: "pct",
        },
      ],
    };

    render(
      <ProductCard
        product={arrozConsolidado}
        onEdit={vi.fn()}
        onAddToList={vi.fn()}
        onRemove={vi.fn()}
        onConsume={onConsume}
        onConsumeLot={onConsumeLot}
      />,
    );

    expect(screen.getByTestId("product-quantity-equivalence-arroz-tipo-1")).toHaveTextContent(
      "16 kg · ≈ 3,2 pct de 5 kg",
    );
    const chipsContainer = screen.getByTestId("product-brand-chips-arroz-tipo-1");
    expect(chipsContainer).toHaveTextContent("Camil 10 kg");
    expect(chipsContainer).toHaveTextContent("Namorado 5 kg");
    expect(chipsContainer).toHaveTextContent("Tio João 1 kg");

    fireEvent.click(screen.getByRole("button", { name: "Consumir Arroz Tipo 1" }));
    expect(onConsume).toHaveBeenCalledWith(arrozConsolidado);

    const toggleLots = screen.getByTestId("product-lots-toggle-arroz-tipo-1");
    expect(toggleLots).toHaveTextContent("Lotes (3)");
    fireEvent.click(toggleLots);

    expect(screen.getByTestId("product-lots-drawer-arroz-tipo-1")).toBeInTheDocument();
    expect(screen.getByTestId("lot-row-lot-camil")).toHaveTextContent("2× 5 kg · Restam 10 kg");
    expect(screen.getByTestId("lot-row-lot-camil")).toHaveTextContent("R$ 5,98/kg");

    fireEvent.click(screen.getByTestId("lot-consume-button-lot-namorado"));
    expect(onConsumeLot).toHaveBeenCalledWith(
      arrozConsolidado,
      expect.objectContaining({ id: "lot-namorado", marca: "Namorado" }),
      1,
    );
  });

  it("omite ≈ quando pacotes são uniformes e exibe apenas quantidade quando não há pack_size", () => {
    const feijaoUniforme: InventoryProduct = {
      id: "feijao-preto",
      name: "Feijão Preto",
      quantity: 3,
      minStock: 1,
      categoryId: "Grãos",
      unit: "Kg",
      lots: [
        {
          id: "lot-rosalito",
          stock_item_id: "feijao-preto",
          source_list_item_id: null,
          quantidade_inicial: 3,
          quantidade_restante: 3,
          unidade: "Kg",
          custo_total: 23.7,
          custo_unitario: 7.9,
          fator_consumo: null,
          data_compra: "2027-01-01",
          data_validade: null,
          created_by: null,
          created_at: "2027-01-01T10:00:00Z",
          marca: "Rosalito",
          pack_size: 1,
          pack_unit: "Kg",
          pack_label: "pct",
        },
      ],
    };

    const ovosSemPack: InventoryProduct = {
      id: "ovos-brancos",
      name: "Ovos Brancos",
      quantity: 12,
      minStock: 6,
      categoryId: "Outros",
      unit: "Un",
      lots: [],
    };

    const { rerender } = render(
      <ProductCard
        product={feijaoUniforme}
        onEdit={vi.fn()}
        onAddToList={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    expect(screen.getByTestId("product-quantity-equivalence-feijao-preto")).toHaveTextContent(
      "3 kg · 3 pct de 1 kg",
    );
    expect(screen.getByTestId("product-quantity-equivalence-feijao-preto")).not.toHaveTextContent("≈");

    rerender(
      <ProductCard
        product={ovosSemPack}
        onEdit={vi.fn()}
        onAddToList={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    expect(screen.getByTestId("product-quantity-equivalence-ovos-brancos")).toHaveTextContent(
      "12 un",
    );
  });

  it("não dispara alerta Baixo/Zerado quando Camil=0 e Namorado=5 kg (exibe Camil zerado · Saldo OK)", () => {
    const arrozSaldoOk: InventoryProduct = {
      id: "arroz-consolidado-ok",
      name: "Arroz Tipo 1",
      quantity: 5,
      minStock: 2,
      categoryId: "Grãos",
      unit: "Kg",
      lots: [
        {
          id: "lot-camil-zero",
          stock_item_id: "arroz-consolidado-ok",
          source_list_item_id: null,
          quantidade_inicial: 5,
          quantidade_restante: 0,
          unidade: "Kg",
          custo_total: 29.9,
          custo_unitario: 5.98,
          fator_consumo: null,
          data_compra: "2026-12-20",
          data_validade: null,
          created_by: null,
          created_at: "2026-12-20T10:00:00Z",
          marca: "Camil",
          pack_size: 5,
          pack_unit: "Kg",
          pack_label: "pct",
        },
        {
          id: "lot-namorado-ativo",
          stock_item_id: "arroz-consolidado-ok",
          source_list_item_id: null,
          quantidade_inicial: 5,
          quantidade_restante: 5,
          unidade: "Kg",
          custo_total: 28,
          custo_unitario: 5.6,
          fator_consumo: null,
          data_compra: "2027-01-01",
          data_validade: "2027-09-20",
          created_by: null,
          created_at: "2027-01-01T10:00:00Z",
          marca: "Namorado",
          pack_size: 5,
          pack_unit: "Kg",
          pack_label: "pct",
        },
      ],
    };

    render(
      <ProductCard
        product={arrozSaldoOk}
        onEdit={vi.fn()}
        onAddToList={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    expect(screen.queryByText("Zerado")).not.toBeInTheDocument();
    expect(screen.queryByText("Baixo")).not.toBeInTheDocument();
    expect(screen.getByTestId("product-consolidated-ok-badge-arroz-consolidado-ok")).toHaveTextContent(
      "Camil zerado · Saldo OK",
    );
    expect(screen.getByTestId("product-brand-chip-arroz-consolidado-ok")).toHaveTextContent(
      "Namorado 5 kg",
    );
    expect(screen.getByTestId("product-brand-chip-depleted-arroz-consolidado-ok")).toHaveTextContent(
      "Camil 0 kg",
    );
    expect(screen.getByTestId("product-lots-toggle-arroz-consolidado-ok")).toHaveTextContent(
      "Lotes (1)",
    );
  });
});
