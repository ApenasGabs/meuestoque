import { beforeEach, describe, expect, it, vi } from "vitest";
import * as webData from "../lib/webData";
import { useExpiryAlertStore } from "./expiryAlertStore";

vi.mock("../lib/webData", async () => {
  const actual = await vi.importActual<typeof import("../lib/webData")>("../lib/webData");
  return {
    ...actual,
    getUserExpiryAlertPreferences: vi.fn(),
    updateUserExpiryAlertPreferences: vi.fn(),
  };
});

describe("useExpiryAlertStore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useExpiryAlertStore.getState().clearPreferences();
  });

  it("carrega preferencias do usuario no Supabase e salva cache local", async () => {
    vi.mocked(webData.getUserExpiryAlertPreferences).mockResolvedValue({
      expiryAlertDays: 14,
      expiryAlertHours: 48,
    });

    const loaded = await useExpiryAlertStore.getState().fetchPreferences("user-1");

    expect(loaded).toEqual({ days: 14, hours: 48 });
    expect(useExpiryAlertStore.getState().expiryAlertDays).toBe(14);
    expect(useExpiryAlertStore.getState().expiryAlertHours).toBe(48);
    expect(localStorage.getItem("meuestoque:expiry_alert_prefs:user-1")).toBe(
      JSON.stringify({ days: 14, hours: 48 }),
    );
  });

  it("persiste alteracoes no Supabase e faz rollback com erro quando falha", async () => {
    vi.mocked(webData.updateUserExpiryAlertPreferences).mockResolvedValueOnce({
      expiryAlertDays: 30,
      expiryAlertHours: 24,
    });

    await useExpiryAlertStore.getState().updatePreferences("user-1", { days: 30, hours: 24 });
    expect(webData.updateUserExpiryAlertPreferences).toHaveBeenCalledWith("user-1", {
      expiryAlertDays: 30,
      expiryAlertHours: 24,
    });
    expect(useExpiryAlertStore.getState().expiryAlertDays).toBe(30);
    expect(useExpiryAlertStore.getState().expiryAlertHours).toBe(24);
    expect(useExpiryAlertStore.getState().error).toBeNull();

    vi.mocked(webData.updateUserExpiryAlertPreferences).mockRejectedValueOnce(
      new Error("Falha ao persistir"),
    );

    await useExpiryAlertStore.getState().updatePreferences("user-1", { days: 3, hours: 12 });
    expect(useExpiryAlertStore.getState().expiryAlertDays).toBe(30);
    expect(useExpiryAlertStore.getState().expiryAlertHours).toBe(24);
    expect(useExpiryAlertStore.getState().error).toBe("Falha ao persistir");
  });
});
