import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ComprasWebShell } from "./ComprasWebShell";
import * as useIsDesktopModule from "./hooks/useIsDesktop";
import { useAuthStore } from "./stores/authStore";
import { useBeverageStore } from "./stores/beverageStore";
import { useFreezerStore } from "./stores/freezerStore";
import { useGroupStore } from "./stores/groupStore";
import { useSessionStore } from "./stores/sessionStore";
import { useSyncStore } from "./stores/syncStore";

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

vi.mock("./pages/RecipesPage", () => ({
  RecipesPage: () => <div data-testid="mock-recipes-page">Receitas</div>,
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
    useSyncStore.getState().resetSyncState();
    vi.spyOn(useIsDesktopModule, "useIsDesktop").mockReturnValue(false);
  });

  const originalSyncActions = {
    initSyncListeners: useSyncStore.getState().initSyncListeners,
    syncNow: useSyncStore.getState().syncNow,
  };

  afterEach(() => {
    useSyncStore.setState({
      initSyncListeners: originalSyncActions.initSyncListeners,
      syncNow: originalSyncActions.syncNow,
    });
    useSyncStore.getState().resetSyncState();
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

  it("mantém as 5 abas intactas e exibe atalho 'O que cozinhar' no header desktop para /recipes", () => {
    vi.spyOn(useIsDesktopModule, "useIsDesktop").mockReturnValue(true);

    render(
      <MemoryRouter initialEntries={["/recipes"]}>
        <ComprasWebShell />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("mock-recipes-page")).toBeInTheDocument();
    const navButtons = screen.getByRole("navigation", { name: "Navegação principal" }).querySelectorAll("button");
    expect(navButtons).toHaveLength(5);
    const shortcut = screen.getByTestId("navbar-recipes-button");
    expect(shortcut).toHaveTextContent("O que cozinhar");
    expect(shortcut).toHaveAttribute("aria-current", "page");
  });

  it("integra SyncIndicatorChip (4 estados + retry) e OfflineBanner dismissível no shell autenticado", () => {
    const syncNowSpy = vi.fn().mockResolvedValue({
      status: "synced",
      processed: 0,
      succeeded: 0,
      failed: 0,
      remaining: 0,
      lastError: null,
    });
    const initSyncListenersSpy = vi.fn().mockReturnValue(() => undefined);

    useSyncStore.setState({
      status: "offline",
      pendingCount: 2,
      isOnline: false,
      bannerDismissed: false,
      lastError: null,
      initSyncListeners: initSyncListenersSpy,
      syncNow: syncNowSpy,
    });

    render(
      <MemoryRouter initialEntries={["/list"]}>
        <ComprasWebShell />
      </MemoryRouter>,
    );

    expect(initSyncListenersSpy).toHaveBeenCalledTimes(1);
    const chip = screen.getByTestId("sync-indicator-chip");
    expect(chip).toHaveAttribute("data-sync-status", "offline");
    expect(screen.getByTestId("offline-banner")).toHaveTextContent(
      "Offline \u00b7 2 ações pendentes",
    );

    fireEvent.click(screen.getByTestId("offline-banner-dismiss"));
    expect(screen.queryByTestId("offline-banner")).not.toBeInTheDocument();

    act(() => {
      useSyncStore.setState({
        status: "error",
        isOnline: true,
        pendingCount: 1,
        lastError: "Erro 500",
      });
    });

    const retryChip = screen.getByRole("button", { name: /Erro de Sync/i });
    expect(retryChip).toHaveAttribute("data-sync-status", "error");
    fireEvent.click(retryChip);
    expect(syncNowSpy).toHaveBeenCalledTimes(1);
  });

  it("oculta SyncIndicatorChip e OfflineBanner quando usuário não está autenticado", () => {
    useAuthStore.getState().clearUser();
    useGroupStore.getState().clearAllGroupState();
    useSyncStore.setState({
      status: "offline",
      pendingCount: 3,
      isOnline: false,
      bannerDismissed: false,
      initSyncListeners: vi.fn().mockReturnValue(() => undefined),
    });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <ComprasWebShell />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId("sync-indicator-chip")).not.toBeInTheDocument();
    expect(screen.queryByTestId("offline-banner")).not.toBeInTheDocument();
  });
});
