import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppUpdatesStore } from "../stores/appUpdatesStore";
import { useAuthStore } from "../stores/authStore";
import { useGroupStore } from "../stores/groupStore";
import { ProfilePage } from "./ProfilePage";

vi.mock("../lib/webData", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/webData")>();
  return {
    ...actual,
    loadUserGroups: vi.fn().mockResolvedValue([]),
    loadMembers: vi.fn().mockResolvedValue([]),
  };
});

vi.mock("../components/McpKeysSection/McpKeysSection", () => ({
  McpKeysSection: () => <div data-testid="mcp-keys-mock" />,
}));

vi.mock("../components/ThemeSelector/ThemeSelector", () => ({
  default: () => <div data-testid="theme-selector-mock" />,
}));

describe("ProfilePage - Card Sobre o App", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppUpdatesStore.getState().reset();
    useAuthStore.setState({ userId: "user-1", userName: "Gabriel" });
    useGroupStore.setState({
      groupId: "group-1",
      groupName: "Casa",
      groupCode: "ABC123",
      allGroups: [],
    });
  });

  it("exibe badge Atualizado, versão atual e reabre o modal de novidades ao clicar no botão", async () => {
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Sobre o App")).toBeInTheDocument();
    expect(screen.getByTestId("profile-app-status-badge")).toHaveTextContent("Atualizado");
    expect(screen.getByTestId("profile-app-version-badge")).toHaveTextContent(/^v\d+\.\d+\.\d+/);

    fireEvent.click(screen.getByTestId("profile-reopen-whats-new-button"));
    expect(useAppUpdatesStore.getState().modalOpen).toBe(true);
  });
});
