import { create } from "zustand";
import {
  getUserExpiryAlertPreferences,
  updateUserExpiryAlertPreferences,
} from "../lib/webData";
import {
  DEFAULT_EXPIRY_ALERT_DAYS,
  normalizeExpiryAlertWindow,
  type ExpiryAlertWindow,
} from "../utils/stockStatus";

const STORAGE_KEY_PREFIX = "meuestoque:expiry_alert_prefs";

const getStorageKey = (userId: string): string => `${STORAGE_KEY_PREFIX}:${userId}`;

const readCachedPreferences = (userId: string): ExpiryAlertWindow | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { days?: unknown; hours?: unknown };
    return normalizeExpiryAlertWindow({
      days: typeof parsed.days === "number" ? parsed.days : undefined,
      hours: typeof parsed.hours === "number" ? parsed.hours : null,
    });
  } catch {
    return null;
  }
};

const writeCachedPreferences = (userId: string, prefs: ExpiryAlertWindow): void => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(prefs));
  } catch {
    // Ignore localStorage quota or private-mode errors
  }
};

interface ExpiryAlertState {
  expiryAlertDays: number;
  expiryAlertHours: number | null;
  loadedUserId: string | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  fetchPreferences: (userId: string) => Promise<ExpiryAlertWindow>;
  updatePreferences: (
    userId: string | null,
    next: { days?: number; hours?: number | null },
  ) => Promise<ExpiryAlertWindow>;
  clearError: () => void;
  clearPreferences: () => void;
}

export const useExpiryAlertStore = create<ExpiryAlertState>((set, get) => ({
  expiryAlertDays: DEFAULT_EXPIRY_ALERT_DAYS,
  expiryAlertHours: null,
  loadedUserId: null,
  loading: false,
  saving: false,
  error: null,

  fetchPreferences: async (userId: string): Promise<ExpiryAlertWindow> => {
    const cleanUserId = userId.trim();
    if (!cleanUserId) {
      return { days: get().expiryAlertDays, hours: get().expiryAlertHours };
    }

    const cached = readCachedPreferences(cleanUserId);
    if (cached && get().loadedUserId !== cleanUserId) {
      set({
        expiryAlertDays: cached.days,
        expiryAlertHours: cached.hours,
      });
    }

    set({ loading: true, error: null });

    try {
      const loaded = await getUserExpiryAlertPreferences(cleanUserId);
      const normalized = normalizeExpiryAlertWindow({
        days: loaded.expiryAlertDays,
        hours: loaded.expiryAlertHours,
      });
      writeCachedPreferences(cleanUserId, normalized);
      set({
        expiryAlertDays: normalized.days,
        expiryAlertHours: normalized.hours,
        loadedUserId: cleanUserId,
        loading: false,
        error: null,
      });
      return normalized;
    } catch {
      const fallback = cached ?? {
        days: get().expiryAlertDays,
        hours: get().expiryAlertHours,
      };
      set({
        expiryAlertDays: fallback.days,
        expiryAlertHours: fallback.hours,
        loadedUserId: cleanUserId,
        loading: false,
      });
      return fallback;
    }
  },

  updatePreferences: async (
    userId: string | null,
    next: { days?: number; hours?: number | null },
  ): Promise<ExpiryAlertWindow> => {
    const previous: ExpiryAlertWindow = {
      days: get().expiryAlertDays,
      hours: get().expiryAlertHours,
    };

    const normalized = normalizeExpiryAlertWindow({
      days: next.days !== undefined ? next.days : previous.days,
      hours: next.hours !== undefined ? next.hours : previous.hours,
    });

    set({
      expiryAlertDays: normalized.days,
      expiryAlertHours: normalized.hours,
      saving: Boolean(userId?.trim()),
      error: null,
    });

    const cleanUserId = userId?.trim() ?? "";
    if (!cleanUserId) {
      return normalized;
    }

    writeCachedPreferences(cleanUserId, normalized);

    try {
      const persisted = await updateUserExpiryAlertPreferences(cleanUserId, {
        expiryAlertDays: normalized.days,
        expiryAlertHours: normalized.hours,
      });
      const saved = normalizeExpiryAlertWindow({
        days: persisted.expiryAlertDays,
        hours: persisted.expiryAlertHours,
      });
      writeCachedPreferences(cleanUserId, saved);
      set({
        expiryAlertDays: saved.days,
        expiryAlertHours: saved.hours,
        loadedUserId: cleanUserId,
        saving: false,
        error: null,
      });
      return saved;
    } catch (err) {
      writeCachedPreferences(cleanUserId, previous);
      set({
        expiryAlertDays: previous.days,
        expiryAlertHours: previous.hours,
        saving: false,
        error:
          err instanceof Error
            ? err.message
            : "Não foi possível salvar as preferências de alerta.",
      });
      return previous;
    }
  },

  clearError: () => set({ error: null }),

  clearPreferences: () =>
    set({
      expiryAlertDays: DEFAULT_EXPIRY_ALERT_DAYS,
      expiryAlertHours: null,
      loadedUserId: null,
      loading: false,
      saving: false,
      error: null,
    }),
}));
