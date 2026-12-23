import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveAppVersion } from "../utils/changelogFormat";
import { useAppUpdatesStore } from "./appUpdatesStore";

const maybeSingleMock = vi.fn();
const eqSelectMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
const selectMock = vi.fn(() => ({ eq: eqSelectMock }));

const eqUpdateMock = vi.fn();
const updateMock = vi.fn(() => ({ eq: eqUpdateMock }));

vi.mock("../lib/supabase", () => ({
  supabase: {
    from: vi.fn(() => ({
      select: selectMock,
      update: updateMock,
    })),
  },
}));

describe("useAppUpdatesStore", () => {
  const currentVersion = resolveAppVersion();

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    useAppUpdatesStore.getState().reset();
  });

  it("abre o modal quando last_seen_app_version difere da versão atual", async () => {
    maybeSingleMock.mockResolvedValue({
      data: { last_seen_app_version: "1.0.0" },
      error: null,
    });

    await useAppUpdatesStore.getState().checkAppUpdates("user-1");

    const state = useAppUpdatesStore.getState();
    expect(state.modalOpen).toBe(true);
    expect(state.lastSeenVersion).toBe("1.0.0");
  });

  it("não abre o modal quando profiles.last_seen_app_version já é a versão atual", async () => {
    maybeSingleMock.mockResolvedValue({
      data: { last_seen_app_version: currentVersion },
      error: null,
    });

    await useAppUpdatesStore.getState().checkAppUpdates("user-1");

    const state = useAppUpdatesStore.getState();
    expect(state.modalOpen).toBe(false);
    expect(state.lastSeenVersion).toBe(currentVersion);
    expect(window.localStorage.getItem("meuestoque:last_seen_app_version:user-1")).toBe(
      currentVersion,
    );
  });

  it("usa fallback do localStorage quando a consulta ao Supabase falha", async () => {
    window.localStorage.setItem("meuestoque:last_seen_app_version:user-1", currentVersion);
    maybeSingleMock.mockResolvedValue({
      data: null,
      error: { message: "network error" },
    });

    await useAppUpdatesStore.getState().checkAppUpdates("user-1");

    expect(useAppUpdatesStore.getState().modalOpen).toBe(false);
  });

  it("persiste leitura no Supabase e localStorage ao chamar markVersionSeen", async () => {
    useAppUpdatesStore.setState({ modalOpen: true });
    eqUpdateMock.mockResolvedValue({ error: null });

    const ok = await useAppUpdatesStore.getState().markVersionSeen("user-1");

    expect(ok).toBe(true);
    expect(updateMock).toHaveBeenCalledWith({ last_seen_app_version: currentVersion });
    expect(eqUpdateMock).toHaveBeenCalledWith("id", "user-1");
    expect(window.localStorage.getItem("meuestoque:last_seen_app_version:user-1")).toBe(
      currentVersion,
    );
    expect(useAppUpdatesStore.getState().modalOpen).toBe(false);
    expect(useAppUpdatesStore.getState().syncError).toBeNull();
  });

  it("mantém persistência local e exibe erro quando Supabase falha ao salvar leitura", async () => {
    useAppUpdatesStore.setState({ modalOpen: true });
    eqUpdateMock.mockResolvedValue({ error: { message: "timeout" } });

    const ok = await useAppUpdatesStore.getState().markVersionSeen("user-1");

    expect(ok).toBe(false);
    expect(window.localStorage.getItem("meuestoque:last_seen_app_version:user-1")).toBe(
      currentVersion,
    );
    expect(useAppUpdatesStore.getState().syncError).toContain("Alteração mantida localmente");
    expect(useAppUpdatesStore.getState().modalOpen).toBe(true);
  });
});
