import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserSuggestion } from "../../domain/suggestions";

const mocks = vi.hoisted(() => ({
  fetchIsUserAdmin: vi.fn(),
  fetchMySuggestions: vi.fn(),
  fetchUnreadAttendedSuggestions: vi.fn(),
  createSuggestion: vi.fn(),
  markSuggestionsNotifiedSeen: vi.fn(),
  fetchAllSuggestionsForAdmin: vi.fn(),
  updateSuggestionStatusForAdmin: vi.fn(),
  sendNativeSuggestionNotification: vi.fn(),
}));

vi.mock("../../services/suggestionsService", () => ({
  fetchIsUserAdmin: mocks.fetchIsUserAdmin,
  fetchMySuggestions: mocks.fetchMySuggestions,
  fetchUnreadAttendedSuggestions: mocks.fetchUnreadAttendedSuggestions,
  createSuggestion: mocks.createSuggestion,
  markSuggestionsNotifiedSeen: mocks.markSuggestionsNotifiedSeen,
  fetchAllSuggestionsForAdmin: mocks.fetchAllSuggestionsForAdmin,
  updateSuggestionStatusForAdmin: mocks.updateSuggestionStatusForAdmin,
  sendNativeSuggestionNotification: mocks.sendNativeSuggestionNotification,
}));

import { useSuggestionsStore } from "../../stores/suggestionsStore";
import { SuggestionsSection } from "./SuggestionsSection";

const baseItem: UserSuggestion = {
  id: "sug-10",
  user_id: "user-1",
  type: "bug",
  title: "Botao travado no modal",
  description: "No celular o botao nao rola.",
  status: "aberta",
  resolution_note: null,
  resolved_in_version: null,
  app_version: "1.46.6",
  resolved_at: null,
  resolved_by: null,
  notified_seen_at: null,
  created_at: "2026-12-23T21:00:00.000Z",
  updated_at: "2026-12-23T21:00:00.000Z",
  author_name: "Gabriel",
};

describe("SuggestionsSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSuggestionsStore.getState().reset();
    mocks.fetchMySuggestions.mockResolvedValue([]);
    mocks.fetchIsUserAdmin.mockResolvedValue(false);
    mocks.fetchAllSuggestionsForAdmin.mockResolvedValue([]);
  });

  it("permite registrar uma correcao de bug e exibe no historico", async () => {
    mocks.createSuggestion.mockResolvedValue(baseItem);

    render(<SuggestionsSection userId="user-1" />);

    fireEvent.click(screen.getByTestId("suggestion-type-bug"));
    fireEvent.change(screen.getByTestId("suggestion-title-input"), {
      target: { value: "Botao travado no modal" },
    });
    fireEvent.change(screen.getByTestId("suggestion-description-input"), {
      target: { value: "No celular o botao nao rola." },
    });
    fireEvent.click(screen.getByTestId("suggestion-submit-button"));

    await waitFor(() => {
      expect(mocks.createSuggestion).toHaveBeenCalledWith(
        "user-1",
        expect.objectContaining({
          type: "bug",
          title: "Botao travado no modal",
          description: "No celular o botao nao rola.",
        }),
      );
    });

    expect(await screen.findByText("Botao travado no modal")).toBeInTheDocument();
  });

  it("exibe painel admin apenas para usuarios com is_admin true e permite marcar como atendida", async () => {
    mocks.fetchIsUserAdmin.mockResolvedValue(true);
    mocks.fetchAllSuggestionsForAdmin.mockResolvedValue([baseItem]);
    mocks.updateSuggestionStatusForAdmin.mockResolvedValue({
      ...baseItem,
      status: "atendida",
      resolution_note: "Corrigido!",
    });

    render(<SuggestionsSection userId="admin-1" />);

    expect(await screen.findByTestId("admin-suggestions-panel")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("admin-note-input-sug-10"), {
      target: { value: "Corrigido!" },
    });
    fireEvent.click(screen.getByTestId("admin-attend-button-sug-10"));

    await waitFor(() => {
      expect(mocks.updateSuggestionStatusForAdmin).toHaveBeenCalledWith(
        "sug-10",
        expect.objectContaining({
          status: "atendida",
          resolution_note: "Corrigido!",
        }),
      );
    });
  });
});
