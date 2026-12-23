import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppUpdatesStore } from "../stores/appUpdatesStore";
import { ProfilePage } from "./ProfilePage";

vi.mock("../lib/webData", () => ({
  ensureActiveListForGroup: vi.fn(),
  loadMembers: vi.fn().mockResolvedValue([]),
  loadUserGroups: vi.fn().mockResolvedValue([]),
}));

vi.mock("../components/McpKeysSection/McpKeysSection", () => ({
  McpKeysSection: () => <div data-testid="mcp-keys-mock" />,
}));

vi.mock("../components/ThemeSelector/ThemeSelector", () => ({
  default: () => <div data-testid="theme-selector-mock" />,
}));

describe("ProfilePage - Card Sobre o App", () => {
  beforeEach(() => {
    useAppUpdatesStore.getState().reset();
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
});
