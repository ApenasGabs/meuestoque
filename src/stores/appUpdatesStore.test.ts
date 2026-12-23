import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveCurrentAppVersion, useAppUpdatesStore } from "./appUpdatesStore";

const mockMaybeSingle = vi.fn();
const mockSelectEq = vi.fn(() => ({ maybeSingle: mockMaybeSingle }));
const mockSelect = vi.fn(() => ({ eq: mockSelectEq }));
const mockUpdateEq = vi.fn();
const mockUpdate = vi.fn(() => ({ eq: mockUpdateEq }));

vi.mock("../lib/supabase", () => ({
  supabase: {
    from: vi.fn(() => ({
      select: mockSelect,
      update: mockUpdate,
    })),
  },
}));

describe("appUpdatesStore", () => {
  const userId = "user-123";
  const currentVersion = resolveCurrentAppVersion();
  const storageKey = `meuestoque:last_seen_app_version:${userId}`;

  beforeEach(() => {
    window.localStorage.clear();
    useAppUpdatesStore.getState().reset();
    vi.clearAllMocks();
  });

  it("nao abre modal quando localStorage ja possui a versao atual", async () => {
    window.localStorage.setItem(storageKey, currentVersion);

    await useAppUpdatesStore.getState().checkUnreadUpdates(userId);

    const state = useAppUpdatesStore.getState();
    expect(state.isModalOpen).toBe(false);
    expect(state.lastSeenVersion).toBe(currentVersion);
    expect(mockSelect).not.toHaveBeenCalled();
  });

  it("nao abre modal quando Supabase retorna last_seen_app_version igual a atual e sincroniza localStorage", async () => {
    mockMaybeSingle.mockResolvedValue({
      data: { last_seen_app_version: currentVersion },
      error: null,
    });

    await useAppUpdatesStore.getState().checkUnreadUpdates(userId);

    const state = useAppUpdatesStore.getState();
    expect(state.isModalOpen).toBe(false);
    expect(window.localStorage.getItem(storageKey)).toBe(currentVersion);
  });

  it("abre modal quando last_seen_app_version difere da versao atual", async () => {
    mockMaybeSingle.mockResolvedValue({
      data: { last_seen_app_version: "1.0.0" },
      error: null,
    });

    await useAppUpdatesStore.getState().checkUnreadUpdates(userId);

    const state = useAppUpdatesStore.getState();
    expect(state.isModalOpen).toBe(true);
    expect(state.lastSeenVersion).toBe("1.0.0");
  });

  it("faz fallback para localStorage quando consulta ao Supabase falha", async () => {
    mockMaybeSingle.mockResolvedValue({
      data: null,
      error: { message: "network error" },
    });

    await useAppUpdatesStore.getState().checkUnreadUpdates(userId);

    expect(useAppUpdatesStore.getState().isModalOpen).toBe(true);
  });

  it("persiste versao vista no Supabase e localStorage ao confirmar", async () => {
    mockUpdateEq.mockResolvedValue({ error: null });
    useAppUpdatesStore.getState().openModal();

    const ok = await useAppUpdatesStore.getState().markCurrentVersionSeen(userId);

    expect(ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith({ last_seen_app_version: currentVersion });
    expect(mockUpdateEq).toHaveBeenCalledWith("id", userId);
    expect(window.localStorage.getItem(storageKey)).toBe(currentVersion);
    expect(useAppUpdatesStore.getState().isModalOpen).toBe(false);
    expect(useAppUpdatesStore.getState().successToastMessage).toBe(
      "Marcado como lido · Não exibirá novamente",
    );
  });

  it("mantem localStorage e exibe erro quando persistencia no Supabase falha", async () => {
    mockUpdateEq.mockResolvedValue({ error: { message: "offline" } });
    useAppUpdatesStore.getState().openModal();

    const ok = await useAppUpdatesStore.getState().markCurrentVersionSeen(userId);

    expect(ok).toBe(false);
    expect(window.localStorage.getItem(storageKey)).toBe(currentVersion);
    expect(useAppUpdatesStore.getState().isModalOpen).toBe(true);
    expect(useAppUpdatesStore.getState().syncError).toContain("Alteração mantida localmente");
  });
});
