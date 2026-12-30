import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as webData from "../lib/webData";
import { useAppUpdatesStore } from "../stores/appUpdatesStore";
import { useAuthStore } from "../stores/authStore";
import { useExpiryAlertStore } from "../stores/expiryAlertStore";
import { ProfilePage } from "./ProfilePage";

vi.mock("../lib/webData", () => ({
  ensureActiveListForGroup: vi.fn(),
  getUserExpiryAlertPreferences: vi
    .fn()
    .mockResolvedValue({ expiryAlertDays: 7, expiryAlertHours: null }),
  loadMembers: vi.fn().mockResolvedValue([]),
  loadUserGroups: vi.fn().mockResolvedValue([]),
  updateUserExpiryAlertPreferences: vi
    .fn()
    .mockImplementation(
      async (_userId: string, prefs: { expiryAlertDays: number; expiryAlertHours?: number | null }) => ({
        expiryAlertDays: prefs.expiryAlertDays,
        expiryAlertHours: prefs.expiryAlertHours ?? null,
      }),
    ),
}));

vi.mock("../components/McpKeysSection/McpKeysSection", () => ({
  McpKeysSection: () => <div data-testid="mcp-keys-mock" />,
}));

vi.mock("../components/ThemeSelector/ThemeSelector", () => ({
  default: () => <div data-testid="theme-selector-mock" />,
}));

describe("ProfilePage - Card Sobre o App e Alertas de Validade", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useAppUpdatesStore.getState().reset();
    useAuthStore.getState().clearUser();
    useExpiryAlertStore.getState().clearPreferences();
  });

  it("exibe versao atual, badge Atualizado, historico e reabre modal de novidades", () => {
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("profile-about-app-card")).toBeInTheDocument();
    expect(screen.getByTestId("profile-app-updated-badge")).toHaveTextContent("Atualizado");
    expect(screen.getByTestId("profile-app-version-badge")).toHaveTextContent(/^v\d+\.\d+\.\d+/);
    expect(screen.getByTestId("profile-changelog-list")).toBeInTheDocument();

    const reopenButton = screen.getByTestId("profile-reopen-updates-button");
    expect(reopenButton).toHaveClass("min-h-11");
    expect(useAppUpdatesStore.getState().isModalOpen).toBe(false);

    fireEvent.click(reopenButton);
    expect(useAppUpdatesStore.getState().isModalOpen).toBe(true);
  });

  it("exibe card Alertas de Validade com presets 3d/5d/7d/14d/30d e 12h/24h/48h/72h e persiste alteracoes", async () => {
    useAuthStore.getState().setUser("user-1", "Gabriel");

    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("expiry-alert-settings-card")).toBeInTheDocument();
    expect(screen.getByTestId("expiry-alert-new-badge")).toHaveTextContent("NOVO");
    expect(screen.getByTestId("expiry-alert-days-7")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("expiry-alert-summary")).toHaveTextContent(
      "Ativo: 7 dias · sem janela curta",
    );

    fireEvent.click(screen.getByTestId("expiry-alert-days-14"));

    await waitFor(() => {
      expect(webData.updateUserExpiryAlertPreferences).toHaveBeenCalledWith("user-1", {
        expiryAlertDays: 14,
        expiryAlertHours: null,
      });
    });

    fireEvent.click(screen.getByTestId("expiry-alert-hours-48"));

    await waitFor(() => {
      expect(webData.updateUserExpiryAlertPreferences).toHaveBeenCalledWith("user-1", {
        expiryAlertDays: 14,
        expiryAlertHours: 48,
      });
    });

    expect(screen.getByTestId("expiry-alert-days-14")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("expiry-alert-hours-48")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("expiry-alert-summary")).toHaveTextContent(
      "Ativo: 14 dias · 48h urgente",
    );

    fireEvent.click(screen.getByTestId("expiry-alert-hours-48"));

    await waitFor(() => {
      expect(webData.updateUserExpiryAlertPreferences).toHaveBeenCalledWith("user-1", {
        expiryAlertDays: 14,
        expiryAlertHours: null,
      });
    });
    expect(screen.getByTestId("expiry-alert-hours-48")).toHaveAttribute("aria-pressed", "false");
  });
});
