import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FreezerPage } from "./FreezerPage";
import * as freezerService from "../services/freezerService";
import { useAuthStore } from "../stores/authStore";
import { useExpiryAlertStore } from "../stores/expiryAlertStore";
import { useFreezerStore } from "../stores/freezerStore";
import { useGroupStore } from "../stores/groupStore";

vi.mock("../services/freezerService", () => ({
  loadFreezerItemsFromSupabase: vi.fn(),
  upsertFreezerItemInSupabase: vi.fn(),
  deleteFreezerItemInSupabase: vi.fn(),
  sendFreezerItemToShoppingList: vi.fn(),
}));

describe("FreezerPage", () => {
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
    useFreezerStore.getState().clearFreezer();
    useExpiryAlertStore.getState().clearPreferences();
    vi.mocked(freezerService.loadFreezerItemsFromSupabase).mockResolvedValue(null);
    vi.mocked(freezerService.upsertFreezerItemInSupabase).mockResolvedValue(true);
    vi.mocked(freezerService.deleteFreezerItemInSupabase).mockResolvedValue(true);
    vi.mocked(freezerService.sendFreezerItemToShoppingList).mockResolvedValue(true);
  });

  const renderPage = (): void => {
    render(
      <MemoryRouter>
        <FreezerPage />
      </MemoryRouter>,
    );
  };

  it("exibe estado vazio e permite cadastrar novo item com cálculo automático de validade", async () => {
    renderPage();

    expect(screen.getByTestId("freezer-heading")).toHaveTextContent("Congelados");
    expect(await screen.findByTestId("freezer-empty-state")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("add-freezer-item-button"));
    expect(screen.getByTestId("freezer-item-modal")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("freezer-input-nome"), {
      target: { value: "Filé de Frango Marinado" },
    });
    fireEvent.change(screen.getByTestId("freezer-select-categoria"), {
      target: { value: "carnes_aves_peixes" },
    });

    expect(screen.getByTestId("freezer-input-dias-descongelado")).toHaveValue(1);

    fireEvent.click(screen.getByTestId("freezer-modal-save"));

    await waitFor(() => {
      expect(screen.getByText("Filé de Frango Marinado")).toBeInTheDocument();
    });
    expect(screen.getByTestId("freezer-stat-total-items")).toHaveTextContent("1");
  });

  it("executa ciclo de descongelar, consumir, filtrar por gaveta e enviar para lista", async () => {
    await useFreezerStore.getState().saveItem(
      {
        nome: "Feijão Preto Cozido",
        origem: "caseiro",
        categoria_freezer: "pratos_prontos",
        tags: ["almoço"],
        data_congelamento: "2026-11-20",
        validade_congelado: "2027-02-18",
        dias_validade_descongelado: 3,
        sugestao_automatica_validade: true,
        quantidade: 2,
        unidade: "pote",
        porcoes_por_recipiente: 2,
        peso_estimado: 450,
        tipo_embalagem: "pote_plastico",
        compartimento: "gaveta_superior_rapido",
        metodo_descongelamento: "microondas",
        observacoes: null,
      },
      "group-1",
    );

    const itemId = useFreezerStore.getState().items[0].id;
    renderPage();

    expect(screen.getByTestId("freezer-stat-total-portions")).toHaveTextContent("4");

    fireEvent.click(screen.getByTestId(`freezer-defrost-btn-${itemId}`));
    await waitFor(() => {
      expect(screen.getByTestId(`freezer-status-badge-${itemId}`)).toHaveTextContent("Descongelando");
    });

    fireEvent.click(screen.getByTestId(`freezer-consume-btn-${itemId}`));
    await waitFor(() => {
      expect(screen.getByTestId(`freezer-qty-${itemId}`)).toHaveTextContent("1.5 pote · 3 porções");
    });

    fireEvent.click(screen.getByTestId(`freezer-to-list-btn-${itemId}`));
    await waitFor(() => {
      expect(freezerService.sendFreezerItemToShoppingList).toHaveBeenCalledWith(
        "group-1",
        "Feijão Preto Cozido",
      );
    });

    fireEvent.click(screen.getByTestId("freezer-filter-por_gaveta"));
    expect(screen.getByTestId("freezer-compartment-select")).toBeInTheDocument();
    expect(screen.getByText("Feijão Preto Cozido")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("freezer-compartment-select"), {
      target: { value: "porta" },
    });
    expect(screen.getByTestId("freezer-empty-state")).toBeInTheDocument();
  });

  it("aplica janela configurada de dias/horas nos KPIs, chip vencendo e badges mantendo quantidade > 0", async () => {
    const now = new Date();
    const in10Days = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 10);
    const iso10d = `${in10Days.getFullYear()}-${String(in10Days.getMonth() + 1).padStart(2, "0")}-${String(in10Days.getDate()).padStart(2, "0")}`;

    const activeItem = await useFreezerStore.getState().saveItem(
      {
        nome: "Lasanha 10d",
        origem: "caseiro",
        categoria_freezer: "pratos_prontos",
        tags: [],
        data_congelamento: "2026-12-01",
        validade_congelado: iso10d,
        dias_validade_descongelado: 3,
        sugestao_automatica_validade: false,
        quantidade: 1,
        unidade: "pote",
        porcoes_por_recipiente: 1,
        peso_estimado: 400,
        tipo_embalagem: "pote_plastico",
        compartimento: "gaveta_superior_rapido",
        metodo_descongelamento: "geladeira_lento",
        observacoes: null,
      },
      "group-1",
    );

    await useFreezerStore.getState().saveItem(
      {
        nome: "Item Zerado Freezer",
        origem: "caseiro",
        categoria_freezer: "pratos_prontos",
        tags: [],
        data_congelamento: "2026-12-01",
        validade_congelado: "2020-01-01",
        dias_validade_descongelado: 3,
        sugestao_automatica_validade: false,
        quantidade: 0,
        unidade: "pote",
        porcoes_por_recipiente: 1,
        peso_estimado: 400,
        tipo_embalagem: "pote_plastico",
        compartimento: "gaveta_superior_rapido",
        metodo_descongelamento: "geladeira_lento",
        observacoes: null,
      },
      "group-1",
    );

    useExpiryAlertStore.setState({ expiryAlertDays: 7, expiryAlertHours: null });
    renderPage();

    expect(screen.getByTestId("freezer-stat-alerts")).toHaveTextContent("0");
    expect(screen.queryByTestId(`freezer-alert-badge-${activeItem.id}`)).not.toBeInTheDocument();

    act(() => {
      useExpiryAlertStore.setState({ expiryAlertDays: 14, expiryAlertHours: null });
    });

    await waitFor(() => {
      expect(screen.getByTestId("freezer-stat-alerts")).toHaveTextContent("1");
      expect(screen.getByTestId(`freezer-alert-badge-${activeItem.id}`)).toHaveTextContent(
        "Vence em 10d",
      );
    });

    fireEvent.click(screen.getByTestId("freezer-filter-vencendo"));
    expect(screen.getByText("Lasanha 10d")).toBeInTheDocument();
    expect(screen.queryByText("Item Zerado Freezer")).not.toBeInTheDocument();
  });
});
