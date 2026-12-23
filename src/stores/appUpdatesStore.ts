import { create } from "zustand";
import type { ChangelogEntry } from "../domain/changelog";
import { getCurrentAppVersion, getRecentReleases } from "../lib/appUpdates";
import { supabase } from "../lib/supabase";

const STORAGE_KEY_PREFIX = "meuestoque:last_seen_app_version";

const getStorageKey = (userId: string): string => `${STORAGE_KEY_PREFIX}:${userId}`;

const readLocalLastSeenVersion = (userId: string): string | null => {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(getStorageKey(userId));
    return value && value.trim().length > 0 ? value.trim() : null;
  } catch {
    return null;
  }
};

const writeLocalLastSeenVersion = (userId: string, version: string): void => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getStorageKey(userId), version);
  } catch {
    // Ignore localStorage quota or private-mode errors
  }
};

export const resolveCurrentAppVersion = (): string =>
  typeof __APP_VERSION__ !== "undefined" && __APP_VERSION__.trim().length > 0
    ? __APP_VERSION__.trim()
    : getCurrentAppVersion();

export const resolveAppChangelogEntries = (): ChangelogEntry[] => {
  if (typeof __APP_CHANGELOG__ !== "undefined" && Array.isArray(__APP_CHANGELOG__) && __APP_CHANGELOG__.length > 0) {
    return __APP_CHANGELOG__;
  }
  return getRecentReleases();
};

interface AppUpdatesState {
  isModalOpen: boolean;
  loading: boolean;
  saving: boolean;
  syncError: string | null;
  successToastMessage: string | null;
  lastSeenVersion: string | null;
  checkedUserId: string | null;
  checkUnreadUpdates: (userId: string) => Promise<void>;
  markCurrentVersionSeen: (userId: string | null) => Promise<boolean>;
  openModal: () => void;
  closeModal: () => void;
  dismissSuccessToast: () => void;
  reset: () => void;
}

export const useAppUpdatesStore = create<AppUpdatesState>((set, get) => ({
  isModalOpen: false,
  loading: false,
  saving: false,
  syncError: null,
  successToastMessage: null,
  lastSeenVersion: null,
  checkedUserId: null,

  checkUnreadUpdates: async (userId: string): Promise<void> => {
    if (!userId || get().checkedUserId === userId) {
      return;
    }

    const currentVersion = resolveCurrentAppVersion();
    const localVersion = readLocalLastSeenVersion(userId);

    if (localVersion === currentVersion) {
      set({
        checkedUserId: userId,
        lastSeenVersion: currentVersion,
        isModalOpen: false,
        loading: false,
        syncError: null,
      });
      return;
    }

    set({ loading: true, checkedUserId: userId, syncError: null });

    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("last_seen_app_version")
        .eq("id", userId)
        .maybeSingle();

      if (error) {
        set({
          loading: false,
          lastSeenVersion: localVersion,
          isModalOpen: localVersion !== currentVersion,
        });
        return;
      }

      const remoteVersion =
        typeof data?.last_seen_app_version === "string" && data.last_seen_app_version.trim().length > 0
          ? data.last_seen_app_version.trim()
          : null;

      if (remoteVersion === currentVersion) {
        writeLocalLastSeenVersion(userId, currentVersion);
        set({
          loading: false,
          lastSeenVersion: currentVersion,
          isModalOpen: false,
        });
        return;
      }

      set({
        loading: false,
        lastSeenVersion: remoteVersion ?? localVersion,
        isModalOpen: true,
      });
    } catch {
      set({
        loading: false,
        lastSeenVersion: localVersion,
        isModalOpen: localVersion !== currentVersion,
      });
    }
  },

  markCurrentVersionSeen: async (userId: string | null): Promise<boolean> => {
    const currentVersion = resolveCurrentAppVersion();

    if (userId) {
      writeLocalLastSeenVersion(userId, currentVersion);
    }

    set({ saving: true, syncError: null });

    if (!userId) {
      set({
        saving: false,
        lastSeenVersion: currentVersion,
        isModalOpen: false,
        successToastMessage: "Marcado como lido · Não exibirá novamente",
      });
      return true;
    }

    try {
      const { error } = await supabase
        .from("profiles")
        .update({ last_seen_app_version: currentVersion })
        .eq("id", userId);

      if (error) {
        set({
          saving: false,
          lastSeenVersion: currentVersion,
          syncError: "Não foi possível sincronizar agora. Alteração mantida localmente.",
        });
        return false;
      }

      set({
        saving: false,
        lastSeenVersion: currentVersion,
        isModalOpen: false,
        syncError: null,
        successToastMessage: "Marcado como lido · Não exibirá novamente",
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

  openModal: (): void => {
    set({ isModalOpen: true, syncError: null });
  },

  closeModal: (): void => {
    set({ isModalOpen: false, syncError: null });
  },

  dismissSuccessToast: (): void => {
    set({ successToastMessage: null });
  },

  reset: (): void => {
    set({
      isModalOpen: false,
      loading: false,
      saving: false,
      syncError: null,
      successToastMessage: null,
      lastSeenVersion: null,
      checkedUserId: null,
    });
  },
}));
