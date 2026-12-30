import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AdegaPage } from "./AdegaPage";
import * as beverageService from "../services/beverageService";
import { useAuthStore } from "../stores/authStore";
import { useBeverageStore } from "../stores/beverageStore";
import { useExpiryAlertStore } from "../stores/expiryAlertStore";
import { useGroupStore } from "../stores/groupStore";

vi.mock("../services/beverageService", async () => {
  const actual = await vi.importActual<typeof import("../services/beverageService")>(
    "../services/beverageService",
  );
  return {
    ...actual,
    loadBeverageItemsFromSupabase: vi.fn(),
    upsertBeverageItemInSupabase: vi.fn(),
    deleteBeverageItemInSupabase: vi.fn(),
    sendBeverageToShoppingList: vi.fn(),
  };
});

describe("AdegaPage", () => {
  beforeAll(() => {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = vi.fn();
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = vi.fn();
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setUser("user-1", "Gabriel");
    useGroupStore.getState().setGroup("group-1", "Casa", "ABC123");
    useBeverageStore.getState().clearBeverages();
    useExpiryAlertStore.getState().clearPreferences();
    vi.mocked(beverageService.loadBeverageItemsFromSupabase).mockResolvedValue(null);
    vi.mocked(beverageService.upsertBeverageItemInSupabase).mockResolvedValue(true);
    vi.mocked(beverageService.deleteBeverageItemInSupabase).mockResolvedValue(true);
    vi.mocked(beverageService.sendBeverageToShoppingList).mockResolvedValue(true);
  });

  const renderPage = (): void => {
    render(
      <MemoryRouter>
        <AdegaPage />
      </MemoryRouter>,
    );
  };

  it("exibe estado vazio e cadastra bebida alcoólica com % ABV, validade e sem campo safra", async () => {
    renderPage();

    expect(screen.getByTestId("adega-heading")).toHaveTextContent("Adega");
    expect(await screen.findByTestId("adega-empty-state")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("add-beverage-button"));
    expect(screen.getByTestId("beverage-item-modal")).toBeInTheDocument();
    expect(screen.queryByLabelText(/safra/i)).not.toBeInTheDocument();
    expect(screen.getByTestId("beverage-input-abv")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("beverage-input-nome"), {
      target: { value: "Malbec Reserva" },
    });
    fireEvent.change(screen.getByTestId("beverage-input-abv"), {
      target: { value: "13.5" },
    });
    fireEvent.change(screen.getByTestId("beverage-input-validade"), {
      target: { value: "2027-04-18" },
    });

    fireEvent.click(screen.getByTestId("beverage-modal-save"));

    await waitFor(() => {
      expect(screen.getByText("Malbec Reserva")).toBeInTheDocument();
    });
    expect(screen.getByText("13,5% ABV")).toBeInTheDocument();
  });

  it("oculta % ABV quando seleciona Não alcoólica no modal", async () => {
    renderPage();

    fireEvent.click(screen.getByTestId("add-beverage-button"));
    expect(screen.getByTestId("beverage-input-abv")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("beverage-class-nao_alcoolica"));
    expect(screen.queryByTestId("beverage-input-abv")).not.toBeInTheDocument();
  });

  it("executa ações rápidas: gelar, abrir, -50 ml, consumo customizado, + Lista, por local e descarte", async () => {
    const saved = await useBeverageStore.getState().saveItem(
      {
        nome: "Whisky Bourbon",
        marca: "Jack Daniel's",
        classificacao: "alcoolica",
        tipo_bebida: "whisky",
        teor_alcoolico: 40,
        quantidade: 1,
        volume_ml: 1000,
        dose_padrao_ml: 50,
        tipo_embalagem: "garrafa_vidro",
        local_armazenamento: "bar_armario",
        estado_termico: "ambiente",
        data_validade: null,
        validade_nao_aplica: true,
        dias_validade_aberta: null,
        tags: [],
        observacoes: null,
      },
      "group-1",
    );

    renderPage();

    fireEvent.click(screen.getByTestId(`beverage-thermal-btn-${saved.id}`));
    await waitFor(() => {
      expect(screen.getByTestId(`beverage-thermal-badge-${saved.id}`)).toHaveTextContent("Gelando");
    });

    fireEvent.click(screen.getByTestId(`beverage-dose-btn-${saved.id}`));
    await waitFor(() => {
      expect(screen.getByTestId(`beverage-qty-${saved.id}`)).toHaveTextContent(
        "1 garrafa · 950 / 1000 ml",
      );
      expect(screen.getByTestId(`beverage-status-badge-${saved.id}`)).toHaveTextContent("Aberta");
    });

    fireEvent.click(screen.getByTestId(`beverage-custom-consume-btn-${saved.id}`));
    fireEvent.change(screen.getByTestId("beverage-consume-custom-input"), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByTestId("beverage-consume-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId(`beverage-qty-${saved.id}`)).toHaveTextContent(
        "1 garrafa · 850 / 1000 ml",
      );
    });

    fireEvent.click(screen.getByTestId(`beverage-to-list-btn-${saved.id}`));
    await waitFor(() => {
      expect(beverageService.sendBeverageToShoppingList).toHaveBeenCalledWith(
        "group-1",
        "Whisky Bourbon",
      );
    });

    fireEvent.click(screen.getByTestId("adega-filter-por_local"));
    expect(screen.getByTestId("adega-location-group-bar_armario")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId(`beverage-discard-btn-${saved.id}`));
    fireEvent.click(screen.getByTestId("beverage-confirm-discard-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("adega-empty-state")).toBeInTheDocument();
    });
  });

  it("exibe estado de erro com botão Tentar Novamente quando falha o carregamento", async () => {
    vi.mocked(beverageService.loadBeverageItemsFromSupabase).mockRejectedValueOnce(
      new Error("Erro de conexão"),
    );

    renderPage();

    expect(await screen.findByTestId("adega-error-state")).toBeInTheDocument();
    expect(screen.getByTestId("adega-retry-button")).toBeInTheDocument();

    vi.mocked(beverageService.loadBeverageItemsFromSupabase).mockResolvedValueOnce([]);
    fireEvent.click(screen.getByTestId("adega-retry-button"));

    expect(await screen.findByTestId("adega-empty-state")).toBeInTheDocument();
  });

  it("aplica classes de alto contraste no tema Light para badge Não alc., validade normal e alerta vencido", async () => {
    const nonAlcoholic = await useBeverageStore.getState().saveItem(
      {
        nome: "Água Tônica Zero",
        marca: "Schweppes",
        classificacao: "nao_alcoolica",
        tipo_bebida: "agua_tonica",
        teor_alcoolico: null,
        quantidade: 6,
        volume_ml: 350,
        dose_padrao_ml: 350,
        tipo_embalagem: "lata",
        local_armazenamento: "geladeira",
        estado_termico: "gelada",
        data_validade: "2028-04-18",
        validade_nao_aplica: false,
        dias_validade_aberta: null,
        tags: [],
        observacoes: null,
      },
      "group-1",
    );

    const expiredItem = await useBeverageStore.getState().saveItem(
      {
        nome: "Cerveja Vencida",
        marca: null,
        classificacao: "alcoolica",
        tipo_bebida: "cerveja",
        teor_alcoolico: 5.0,
        quantidade: 1,
        volume_ml: 355,
        dose_padrao_ml: 355,
        tipo_embalagem: "garrafa_vidro",
        local_armazenamento: "geladeira",
        estado_termico: "gelada",
        data_validade: "2020-01-01",
        validade_nao_aplica: false,
        dias_validade_aberta: null,
        tags: [],
        observacoes: null,
      },
      "group-1",
    );

    renderPage();

    const nonAlcBadge = screen.getByTestId(`beverage-classification-badge-${nonAlcoholic.id}`);
    expect(nonAlcBadge).toHaveTextContent("Não alc.");
    expect(nonAlcBadge).toHaveClass("bg-emerald-100", "text-emerald-900", "border-emerald-300");

    const normalValidity = screen.getByTestId(`beverage-validity-${nonAlcoholic.id}`);
    expect(normalValidity).toHaveClass("text-emerald-800");

    const expiredValidity = screen.getByTestId(`beverage-validity-${expiredItem.id}`);
    expect(expiredValidity).toHaveClass("text-red-800");

    const expiredAlert = screen.getByTestId(`beverage-alert-badge-${expiredItem.id}`);
    expect(expiredAlert).toHaveClass("text-red-800");
  });

  it("aplica preferencia de dias configurada no KPI, banner, filtro Vencendo e badge da Adega", async () => {
    const now = new Date();
    const in10Days = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 10);
    const iso10d = `${in10Days.getFullYear()}-${String(in10Days.getMonth() + 1).padStart(2, "0")}-${String(in10Days.getDate()).padStart(2, "0")}`;

    const item10d = await useBeverageStore.getState().saveItem(
      {
        nome: "IPA Artesanal 10d",
        marca: null,
        classificacao: "alcoolica",
        tipo_bebida: "cerveja",
        teor_alcoolico: 6.2,
        quantidade: 2,
        volume_ml: 473,
        dose_padrao_ml: 473,
        tipo_embalagem: "lata",
        local_armazenamento: "geladeira",
        estado_termico: "gelada",
        data_validade: iso10d,
        validade_nao_aplica: false,
        dias_validade_aberta: null,
        tags: [],
        observacoes: null,
      },
      "group-1",
    );

    useExpiryAlertStore.setState({ expiryAlertDays: 7, expiryAlertHours: null });
    renderPage();

    expect(screen.getByTestId("adega-stat-alerts")).toHaveTextContent("0 abertas");
    expect(screen.queryByTestId(`beverage-alert-badge-${item10d.id}`)).not.toBeInTheDocument();

    act(() => {
      useExpiryAlertStore.setState({ expiryAlertDays: 14, expiryAlertHours: null });
    });

    await waitFor(() => {
      expect(screen.getByTestId("adega-stat-alerts")).toHaveTextContent("1 atenção");
      expect(screen.getByTestId(`beverage-alert-badge-${item10d.id}`)).toHaveTextContent(
        "Vence em 10 dia(s)",
      );
    });

    fireEvent.click(screen.getByTestId("adega-filter-vencendo"));
    expect(screen.getByTestId("adega-alerts-banner")).toHaveTextContent(
      "1 bebida precisa de atenção",
    );
    expect(screen.getByText("IPA Artesanal 10d")).toBeInTheDocument();
  });
});
