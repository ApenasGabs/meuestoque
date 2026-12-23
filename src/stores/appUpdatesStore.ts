import { create } from "zustand";
import { supabase } from "../lib/supabase";
import { resolveAppVersion } from "../utils/changelogFormat";

const STORAGE_KEY_PREFIX = "meuestoque:last_seen_app_version";

const getStorageKey = (userId: string): string => `${STORAGE_KEY_PREFIX}:${userId}`;

const readLocalLastSeenVersion = (userId: string): string | null => {
  if (typeof window === "undefined" || !window.localStorage) return null;
  try {
    const value = window.localStorage.getItem(getStorageKey(userId));
    return value && value.trim().length > 0 ? value.trim() : null;
  } catch {
    return null;
  }
};

const writeLocalLastSeenVersion = (userId: string, version: string): void => {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.setItem(getStorageKey(userId), version);
  } catch {
    // Ignore storage quota or private-mode errors
  }
};

interface AppUpdatesState {
  modalOpen: boolean;
  loading: boolean;
  saving: boolean;
  syncError: string | null;
  lastSeenVersion: string | null;
  checkedUserId: string | null;
  openModal: () => void;
  closeModal: (userId?: string | null) => void;
  checkAppUpdates: (userId: string) => Promise<void>;
  markVersionSeen: (userId: string | null) => Promise<boolean>;
  reset: () => void;
}

/**
 * Zustand store managing the "Novidades da versão" modal state and persistence
 * in `profiles.last_seen_app_version` with `localStorage` fallback.
 */
export const useAppUpdatesStore = create<AppUpdatesState>((set, get) => ({
  modalOpen: false,
  loading: false,
  saving: false,
  syncError: null,
  lastSeenVersion: null,
  checkedUserId: null,

  openModal: () => {
    set({ modalOpen: true, syncError: null });
  },

  closeModal: (userId) => {
    if (userId) {
      const currentVersion = resolveAppVersion();
      writeLocalLastSeenVersion(userId, currentVersion);
      set({ modalOpen: false, syncError: null, lastSeenVersion: currentVersion });
      return;
    }
    set({ modalOpen: false, syncError: null });
  },

  checkAppUpdates: async (userId) => {
    if (!userId || get().checkedUserId === userId) return;

    const currentVersion = resolveAppVersion();
    const localVersion = readLocalLastSeenVersion(userId);

    set({
      checkedUserId: userId,
      loading: true,
      syncError: null,
      lastSeenVersion: localVersion,
    });

    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("last_seen_app_version")
        .eq("id", userId)
        .maybeSingle();

      if (error) {
        throw error;
      }

      const remoteVersion =
        typeof data?.last_seen_app_version === "string" &&
        data.last_seen_app_version.trim().length > 0
          ? data.last_seen_app_version.trim()
          : null;

      if (remoteVersion === currentVersion) {
        writeLocalLastSeenVersion(userId, currentVersion);
        set({
          loading: false,
          lastSeenVersion: currentVersion,
          modalOpen: false,
        });
        return;
      }

      if (localVersion === currentVersion) {
        set({
          loading: false,
          lastSeenVersion: localVersion,
          modalOpen: false,
        });
        return;
      }

      set({
        loading: false,
        lastSeenVersion: remoteVersion ?? localVersion,
        modalOpen: true,
      });
    } catch {
      const shouldOpen = localVersion !== currentVersion;
      set({
        loading: false,
        lastSeenVersion: localVersion,
        modalOpen: shouldOpen,
      });
    }
  },

  markVersionSeen: async (userId) => {
    const currentVersion = resolveAppVersion();
    set({ saving: true, syncError: null });

    if (userId) {
      writeLocalLastSeenVersion(userId, currentVersion);
    }

    if (!userId) {
      set({
        saving: false,
        lastSeenVersion: currentVersion,
        modalOpen: false,
      });
      return true;
    }

    try {
      const { error } = await supabase
        .from("profiles")
        .update({ last_seen_app_version: currentVersion })
        .eq("id", userId);

      if (error) {
        throw error;
      }

      set({
        saving: false,
        syncError: null,
        lastSeenVersion: currentVersion,
        modalOpen: false,
      });
      return true;
    } catch {
      set({
        saving: false,
        lastSeenVersion: currentVersion,
        syncError: "Não foi possível sincronizar agora. Alteração mantida localmente.",
      });
      return false;
    }
  },

  reset: () => {
    set({
      modalOpen: false,
      loading: false,
      saving: false,
      syncError: null,
      lastSeenVersion: null,
      checkedUserId: null,
    });
  },
}));
