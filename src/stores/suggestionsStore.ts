import { create } from "zustand";
import {
  filterUnreadAttendedSuggestions,
  formatSuggestionNotificationMessage,
  type CreateSuggestionInput,
  type UpdateSuggestionAdminInput,
  type UserSuggestion,
} from "../domain/suggestions";
import {
  createSuggestion,
  fetchAllSuggestionsForAdmin,
  fetchIsUserAdmin,
  fetchMySuggestions,
  fetchUnreadAttendedSuggestions,
  markSuggestionsNotifiedSeen,
  sendNativeSuggestionNotification,
  updateSuggestionStatusForAdmin,
} from "../services/suggestionsService";

interface SuggestionsState {
  mySuggestions: UserSuggestion[];
  unreadAttended: UserSuggestion[];
  adminSuggestions: UserSuggestion[];
  isAdmin: boolean;
  isModalOpen: boolean;
  loading: boolean;
  adminLoading: boolean;
  submitting: boolean;
  acknowledging: boolean;
  error: string | null;
  syncError: string | null;
  toastMessage: string | null;
  checkedUserId: string | null;
  checkUnreadAttended: (userId: string) => Promise<void>;
  loadMySuggestions: (userId: string) => Promise<void>;
  loadAdminContext: (userId: string) => Promise<void>;
  submitSuggestion: (userId: string, input: CreateSuggestionInput) => Promise<UserSuggestion | null>;
  updateAdminSuggestion: (
    suggestionId: string,
    input: UpdateSuggestionAdminInput,
  ) => Promise<UserSuggestion | null>;
  acknowledgeUnreadAttended: (userId: string | null) => Promise<boolean>;
  handleRealtimeSuggestionUpdate: (suggestion: UserSuggestion) => void;
  openModal: () => void;
  closeModal: () => void;
  dismissToast: () => void;
  clearError: () => void;
  reset: () => void;
}

const upsertSuggestionById = (
  list: readonly UserSuggestion[],
  incoming: UserSuggestion,
): UserSuggestion[] => {
  const exists = list.some((item) => item.id === incoming.id);
  if (!exists) {
    return [incoming, ...list];
  }
  return list.map((item) => (item.id === incoming.id ? { ...item, ...incoming } : item));
};

export const useSuggestionsStore = create<SuggestionsState>((set, get) => ({
  mySuggestions: [],
  unreadAttended: [],
  adminSuggestions: [],
  isAdmin: false,
  isModalOpen: false,
  loading: false,
  adminLoading: false,
  submitting: false,
  acknowledging: false,
  error: null,
  syncError: null,
  toastMessage: null,
  checkedUserId: null,

  checkUnreadAttended: async (userId: string): Promise<void> => {
    if (!userId || get().checkedUserId === userId) {
      return;
    }

    set({ checkedUserId: userId, syncError: null });

    try {
      const unread = await fetchUnreadAttendedSuggestions(userId);
      set({
        unreadAttended: unread,
        isModalOpen: unread.length > 0,
      });
    } catch {
      // Degrade gracefully when schema or network is temporarily unavailable
      set({ unreadAttended: [], isModalOpen: false });
    }
  },

  loadMySuggestions: async (userId: string): Promise<void> => {
    if (!userId) return;

    set({ loading: true, error: null });
    try {
      const items = await fetchMySuggestions(userId);
      const unread = filterUnreadAttendedSuggestions(items);
      set({
        mySuggestions: items,
        unreadAttended: unread,
        loading: false,
      });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Erro ao carregar sugestões.",
      });
    }
  },

  loadAdminContext: async (userId: string): Promise<void> => {
    if (!userId) return;

    set({ adminLoading: true });
    try {
      const admin = await fetchIsUserAdmin(userId);
      if (!admin) {
        set({ isAdmin: false, adminSuggestions: [], adminLoading: false });
        return;
      }

      const allSuggestions = await fetchAllSuggestionsForAdmin();
      set({
        isAdmin: true,
        adminSuggestions: allSuggestions,
        adminLoading: false,
      });
    } catch (err) {
      set({
        adminLoading: false,
        error: err instanceof Error ? err.message : "Erro ao carregar painel de sugestões.",
      });
    }
  },

  submitSuggestion: async (
    userId: string,
    input: CreateSuggestionInput,
  ): Promise<UserSuggestion | null> => {
    set({ submitting: true, error: null });
    try {
      const created = await createSuggestion(userId, input);
      set((state) => ({
        submitting: false,
        mySuggestions: upsertSuggestionById(state.mySuggestions, created),
        adminSuggestions: state.isAdmin
          ? upsertSuggestionById(state.adminSuggestions, created)
          : state.adminSuggestions,
        toastMessage: "Sugestão registrada! Você será notificado quando for atendida.",
      }));
      return created;
    } catch (err) {
      set({
        submitting: false,
        error: err instanceof Error ? err.message : "Erro ao registrar sugestão.",
      });
      return null;
    }
  },

  updateAdminSuggestion: async (
    suggestionId: string,
    input: UpdateSuggestionAdminInput,
  ): Promise<UserSuggestion | null> => {
    set({ submitting: true, error: null });
    try {
      const updated = await updateSuggestionStatusForAdmin(suggestionId, input);
      set((state) => {
        const isOwnSuggestion = state.mySuggestions.some((item) => item.id === updated.id);
        const nextMy = isOwnSuggestion
          ? upsertSuggestionById(state.mySuggestions, updated)
          : state.mySuggestions;
        return {
          submitting: false,
          adminSuggestions: upsertSuggestionById(state.adminSuggestions, updated),
          mySuggestions: nextMy,
          unreadAttended: isOwnSuggestion
            ? filterUnreadAttendedSuggestions(nextMy)
            : state.unreadAttended,
          toastMessage:
            updated.status === "atendida"
              ? "Sugestão marcada como atendida. O usuário será notificado!"
              : "Status da sugestão atualizado.",
        };
      });
      return updated;
    } catch (err) {
      set({
        submitting: false,
        error: err instanceof Error ? err.message : "Erro ao atualizar sugestão.",
      });
      return null;
    }
  },

  acknowledgeUnreadAttended: async (userId: string | null): Promise<boolean> => {
    const unreadIds = get().unreadAttended.map((item) => item.id);
    if (unreadIds.length === 0) {
      set({ isModalOpen: false, syncError: null });
      return true;
    }

    set({ acknowledging: true, syncError: null });

    if (!userId) {
      set({
        acknowledging: false,
        unreadAttended: [],
        isModalOpen: false,
      });
      return true;
    }

    try {
      const seenAt = await markSuggestionsNotifiedSeen(userId, unreadIds);
      const idSet = new Set(unreadIds);
      set((state) => ({
        acknowledging: false,
        isModalOpen: false,
        syncError: null,
        unreadAttended: [],
        mySuggestions: state.mySuggestions.map((item) =>
          idSet.has(item.id) ? { ...item, notified_seen_at: seenAt } : item,
        ),
        toastMessage: "Notificação confirmada!",
      }));
      return true;
    } catch {
      set({
        acknowledging: false,
        syncError: "Não foi possível confirmar agora. Tente novamente.",
      });
      return false;
    }
  },

  handleRealtimeSuggestionUpdate: (suggestion: UserSuggestion): void => {
    const state = get();
    const wasAlreadyUnread = state.unreadAttended.some((item) => item.id === suggestion.id);
    const nextMy = upsertSuggestionById(state.mySuggestions, suggestion);
    const isNowUnreadAttended =
      suggestion.status === "atendida" && suggestion.notified_seen_at === null;

    const nextUnread = isNowUnreadAttended
      ? upsertSuggestionById(state.unreadAttended, suggestion)
      : state.unreadAttended.filter((item) => item.id !== suggestion.id);

    set({
      mySuggestions: nextMy,
      unreadAttended: nextUnread,
      isModalOpen: isNowUnreadAttended ? true : state.isModalOpen,
      toastMessage:
        isNowUnreadAttended && !wasAlreadyUnread
          ? formatSuggestionNotificationMessage(suggestion)
          : state.toastMessage,
    });

    if (isNowUnreadAttended && !wasAlreadyUnread) {
      sendNativeSuggestionNotification(suggestion);
    }
  },

  openModal: (): void => {
    set({ isModalOpen: true, syncError: null });
  },

  closeModal: (): void => {
    set({ isModalOpen: false, syncError: null });
  },

  dismissToast: (): void => {
    set({ toastMessage: null });
  },

  clearError: (): void => {
    set({ error: null });
  },

  reset: (): void => {
    set({
      mySuggestions: [],
      unreadAttended: [],
      adminSuggestions: [],
      isAdmin: false,
      isModalOpen: false,
      loading: false,
      adminLoading: false,
      submitting: false,
      acknowledging: false,
      error: null,
      syncError: null,
      toastMessage: null,
      checkedUserId: null,
    });
  },
}));
