import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ComprasWebShell } from "./ComprasWebShell";
import * as useIsDesktopModule from "./hooks/useIsDesktop";
import { useAuthStore } from "./stores/authStore";
import { useBeverageStore } from "./stores/beverageStore";
import { useFreezerStore } from "./stores/freezerStore";
import { useGroupStore } from "./stores/groupStore";
import { useSessionStore } from "./stores/sessionStore";

vi.mock("./pages/ListPageNew", () => ({
  ListPageNew: () => <div data-testid="mock-list-page">Lista</div>,
}));

vi.mock("./pages/StockPageNew", () => ({
  StockPageNew: () => <div data-testid="mock-stock-page">Estoque</div>,
}));

vi.mock("./pages/FreezerPage", () => ({
  FreezerPage: () => <div data-testid="mock-freezer-page">Congelados</div>,
}));

vi.mock("./pages/AdegaPage", () => ({
  AdegaPage: () => <div data-testid="mock-adega-page">Adega</div>,
}));

vi.mock("./pages/ProfilePage", () => ({
  ProfilePage: () => <div data-testid="mock-profile-page">Perfil</div>,
}));

vi.mock("./components/AppUpdatesModal/AppUpdatesModal", () => ({
  AppUpdatesModal: () => null,
}));

vi.mock("./components/SuggestionNotificationModal/SuggestionNotificationModal", () => ({
  SuggestionNotificationModal: () => null,
}));

vi.mock("./components/PriceAlarmsDrawer/PriceAlarmsDrawer", () => ({
  PriceAlarmsDrawer: () => null,
}));

vi.mock("./services/beverageService", () => ({
  loadBeverageItemsFromSupabase: vi.fn().mockResolvedValue(null),
  upsertBeverageItemInSupabase: vi.fn().mockResolvedValue(true),
  deleteBeverageItemInSupabase: vi.fn().mockResolvedValue(true),
  sendBeverageToShoppingList: vi.fn().mockResolvedValue(true),
}));

vi.mock("./services/freezerService", () => ({
  loadFreezerItemsFromSupabase: vi.fn().mockResolvedValue(null),
  upsertFreezerItemInSupabase: vi.fn().mockResolvedValue(true),
  deleteFreezerItemInSupabase: vi.fn().mockResolvedValue(true),
  sendFreezerItemToShoppingList: vi.fn().mockResolvedValue(true),
}));

describe("ComprasWebShell 5-tab navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSessionStore.setState({ ready: true });
    useAuthStore.getState().setUser("user-1", "Gabriel");
    useGroupStore.getState().setGroup("group-1", "Casa", "ABC123");
    useFreezerStore.getState().clearFreezer();
    useBeverageStore.getState().clearBeverages();
    vi.spyOn(useIsDesktopModule, "useIsDesktop").mockReturnValue(false);
  });

  it("exibe 5 abas na barra inferior mobile com data-testid único e badge de alerta na Adega", async () => {
    await useBeverageStore.getState().saveItem(
      {
        nome: "Espumante Expirado",
        marca: "Chandon",
        classificacao: "alcoolica",
        tipo_bebida: "espumante",
        teor_alcoolico: 11.8,
        quantidade: 1,
        volume_ml: 750,
        dose_padrao_ml: 50,
        tipo_embalagem: "garrafa_vidro",
        local_armazenamento: "adega",
        estado_termico: "gelada",
        data_validade: "2020-01-01",
        validade_nao_aplica: false,
        dias_validade_aberta: 2,
        tags: [],
        observacoes: null,
      },
      "group-1",
    );

    render(
      <MemoryRouter initialEntries={["/adega"]}>
        <ComprasWebShell />
      </MemoryRouter>,
    );

    expect(screen.getAllByTestId("nav-adega")).toHaveLength(1);
    expect(screen.getByTestId("nav-list")).toBeInTheDocument();
    expect(screen.getByTestId("nav-stock")).toBeInTheDocument();
    expect(screen.getByTestId("nav-freezer")).toBeInTheDocument();
    expect(screen.getByTestId("nav-adega")).toHaveTextContent("Adega");
    expect(screen.getByTestId("nav-adega")).toHaveTextContent("1");
    expect(screen.getByTestId("nav-config")).toBeInTheDocument();
    expect(screen.getByTestId("mock-adega-page")).toBeInTheDocument();
  });

  it("renderiza nav-adega único na barra desktop quando useIsDesktop retorna true", () => {
    vi.spyOn(useIsDesktopModule, "useIsDesktop").mockReturnValue(true);

    render(
      <MemoryRouter initialEntries={["/adega"]}>
        <ComprasWebShell />
      </MemoryRouter>,
    );

    expect(screen.getAllByTestId("nav-adega")).toHaveLength(1);
    expect(screen.getByTestId("nav-adega")).toHaveAttribute("aria-current", "page");
  });
});
