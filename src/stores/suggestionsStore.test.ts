import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserSuggestion } from "../domain/suggestions";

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

vi.mock("../services/suggestionsService", () => ({
  fetchIsUserAdmin: mocks.fetchIsUserAdmin,
  fetchMySuggestions: mocks.fetchMySuggestions,
  fetchUnreadAttendedSuggestions: mocks.fetchUnreadAttendedSuggestions,
  createSuggestion: mocks.createSuggestion,
  markSuggestionsNotifiedSeen: mocks.markSuggestionsNotifiedSeen,
  fetchAllSuggestionsForAdmin: mocks.fetchAllSuggestionsForAdmin,
  updateSuggestionStatusForAdmin: mocks.updateSuggestionStatusForAdmin,
  sendNativeSuggestionNotification: mocks.sendNativeSuggestionNotification,
}));

import { useSuggestionsStore } from "./suggestionsStore";

const makeSuggestion = (overrides: Partial<UserSuggestion> = {}): UserSuggestion => ({
  id: "sug-1",
  user_id: "user-1",
  type: "sugestao",
  title: "Modo escuro automatico",
  description: "Acompanhar o tema do sistema operacional.",
  status: "aberta",
  resolution_note: null,
  resolved_in_version: null,
  app_version: "1.46.6",
  resolved_at: null,
  resolved_by: null,
  notified_seen_at: null,
  created_at: "2026-12-23T21:00:00.000Z",
  updated_at: "2026-12-23T21:00:00.000Z",
  ...overrides,
});

describe("suggestionsStore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSuggestionsStore.getState().reset();
  });

  it("abre o modal quando ha sugestoes atendidas nao vistas", async () => {
    const attended = makeSuggestion({
      status: "atendida",
      resolution_note: "Implementado na v1.47.0",
      resolved_at: "2026-12-24T00:00:00.000Z",
    });
    mocks.fetchUnreadAttendedSuggestions.mockResolvedValue([attended]);

    await useSuggestionsStore.getState().checkUnreadAttended("user-1");

    const state = useSuggestionsStore.getState();
    expect(state.isModalOpen).toBe(true);
    expect(state.unreadAttended).toHaveLength(1);
  });

  it("cria nova sugestao e adiciona ao topo da lista com toast", async () => {
    const created = makeSuggestion({ id: "sug-new", type: "bug", title: "Erro ao salvar" });
    mocks.createSuggestion.mockResolvedValue(created);

    const result = await useSuggestionsStore.getState().submitSuggestion("user-1", {
      type: "bug",
      title: "Erro ao salvar",
      description: "Ao salvar item no freezer da erro.",
    });

    expect(result?.id).toBe("sug-new");
    const state = useSuggestionsStore.getState();
    expect(state.mySuggestions[0]?.id).toBe("sug-new");
    expect(state.toastMessage).toContain("Sugestão registrada");
  });

  it("confirma leitura das sugestoes atendidas e limpa a fila pendente", async () => {
    const attended = makeSuggestion({ status: "atendida", resolved_at: "2026-12-24T00:00:00.000Z" });
    useSuggestionsStore.setState({
      mySuggestions: [attended],
      unreadAttended: [attended],
      isModalOpen: true,
    });
    mocks.markSuggestionsNotifiedSeen.mockResolvedValue("2026-12-24T01:00:00.000Z");

    const ok = await useSuggestionsStore.getState().acknowledgeUnreadAttended("user-1");

    expect(ok).toBe(true);
    expect(mocks.markSuggestionsNotifiedSeen).toHaveBeenCalledWith("user-1", ["sug-1"]);
    const state = useSuggestionsStore.getState();
    expect(state.isModalOpen).toBe(false);
    expect(state.unreadAttended).toHaveLength(0);
    expect(state.mySuggestions[0]?.notified_seen_at).toBe("2026-12-24T01:00:00.000Z");
  });

  it("dispara modal, toast e notificacao nativa ao receber evento realtime de atendimento", () => {
    const attended = makeSuggestion({
      id: "sug-rt",
      status: "atendida",
      resolution_note: "Corrigido!",
      resolved_at: "2026-12-24T02:00:00.000Z",
    });

    useSuggestionsStore.getState().handleRealtimeSuggestionUpdate(attended);

    const state = useSuggestionsStore.getState();
    expect(state.isModalOpen).toBe(true);
    expect(state.unreadAttended).toHaveLength(1);
    expect(state.toastMessage).toContain("Corrigido!");
    expect(mocks.sendNativeSuggestionNotification).toHaveBeenCalledTimes(1);
  });

  it("carrega painel admin somente quando is_admin e true", async () => {
    mocks.fetchIsUserAdmin.mockResolvedValue(true);
    mocks.fetchAllSuggestionsForAdmin.mockResolvedValue([makeSuggestion({ id: "sug-admin-1" })]);

    await useSuggestionsStore.getState().loadAdminContext("admin-1");

    const state = useSuggestionsStore.getState();
    expect(state.isAdmin).toBe(true);
    expect(state.adminSuggestions).toHaveLength(1);
  });
});
