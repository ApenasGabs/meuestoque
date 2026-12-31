import type { ReactElement } from "react";
import { useEffect, useRef } from "react";
import { ComprasWebShell } from "../ComprasWebShell";
import { isNavigatorOnline, isOfflineOrNetworkError } from "../lib/offlineQueue";
import { supabase } from "../lib/supabase";
import { restoreGroupContext } from "../lib/webData";
import { syncBrandDictionaryFromSupabase } from "../services/brandDictionaryService";
import { useAuthStore } from "../stores/authStore";
import { getPersistedGroupSnapshotForUser, useGroupStore } from "../stores/groupStore";
import { useSessionStore } from "../stores/sessionStore";
import { useSyncStore } from "../stores/syncStore";

export const SessionBootstrap = (): ReactElement => {
  const setUser = useAuthStore((state) => state.setUser);
  const clearUser = useAuthStore((state) => state.clearUser);
  const { setGroup, setListId, setAllGroups, clearGroup, clearAllGroupState, setSnapshotUserId } =
    useGroupStore();
  const setReady = useSessionStore((state) => state.setReady);
  const ready = useSessionStore((state) => state.ready);
  const syncedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    let initialNoSessionTimer: ReturnType<typeof setTimeout> | null = null;
    const withTimeout = async <T,>(
      promise: Promise<T>,
      timeoutMs: number,
      timeoutMessage: string,
    ): Promise<T> => {
      return await Promise.race<T>([
        promise,
        new Promise<T>((_resolve, reject) => {
          setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
        }),
      ]);
    };

    const finishWithoutSession = (): void => {
      if (!active) return;

      syncedUserIdRef.current = null;
      clearUser();
      clearAllGroupState();
      setReady(true);
    };

    const clearInitialTimer = () => {
      if (initialNoSessionTimer) {
        clearTimeout(initialNoSessionTimer);
        initialNoSessionTimer = null;
      }
    };

    let restoreTimer: ReturnType<typeof setTimeout> | null = null;

    const clearRestoreTimer = () => {
      if (restoreTimer) {
        clearTimeout(restoreTimer);
        restoreTimer = null;
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;

      if (!session?.user) {
        clearRestoreTimer();
        if (_event === "INITIAL_SESSION") {
          clearInitialTimer();
          initialNoSessionTimer = setTimeout(() => {
            finishWithoutSession();
          }, 400);
          return;
        }

        clearInitialTimer();
        finishWithoutSession();
        return;
      }

      clearInitialTimer();
      clearRestoreTimer();

      const resolvedUserName = session.user.user_metadata?.nome ?? session.user.email ?? "";
      setSnapshotUserId(session.user.id);

      // Sincroniza marcas globais do Supabase apenas no login/troca de usuário
      if (session.user.id !== syncedUserIdRef.current) {
        syncedUserIdRef.current = session.user.id;
        syncBrandDictionaryFromSupabase().catch((err: unknown) => {
          console.warn("[SessionBootstrap] Falha ao sincronizar marcas:", err);
        });
      }

      const persistedSnapshot = getPersistedGroupSnapshotForUser(session.user.id);

      if (
        persistedSnapshot?.lastGroupId &&
        persistedSnapshot.groupName &&
        persistedSnapshot.groupCode
      ) {
        setGroup(
          persistedSnapshot.lastGroupId,
          persistedSnapshot.groupName,
          persistedSnapshot.groupCode,
        );
        setListId(persistedSnapshot.lastListId ?? persistedSnapshot.listId ?? null);
        setUser(session.user.id, resolvedUserName);
      }

      if (persistedSnapshot?.allGroups?.length) {
        setAllGroups(persistedSnapshot.allGroups);
      }

      if (
        !isNavigatorOnline() &&
        persistedSnapshot?.lastGroupId &&
        persistedSnapshot.groupName &&
        persistedSnapshot.groupCode
      ) {
        useSyncStore.getState().markOffline();
        setReady(true);
        return;
      }

      // Defer Supabase queries outside onAuthStateChange so GoTrue releases its auth lock immediately
      restoreTimer = setTimeout(() => {
        void (async () => {
          try {
            const savedGroupId =
              useGroupStore.getState().groupId ??
              useGroupStore.getState().lastGroupId ??
              persistedSnapshot?.lastGroupId ??
              persistedSnapshot?.groupId ??
              null;
            const { groups, group, listId } = await withTimeout(
              restoreGroupContext(session.user.id, savedGroupId),
              6000,
              "Timeout restaurando contexto do grupo",
            );

            if (!active) return;

            const groupsToStore = groups.length > 0 ? groups : (persistedSnapshot?.allGroups ?? []);
            setAllGroups(groupsToStore);
            if (group) {
              setGroup(group.id, group.nome, group.codigo_convite);
              // Keep list context tied to the resolved group to avoid stale cross-group list IDs.
              setListId(listId ?? null);
            } else if (
              persistedSnapshot?.lastGroupId &&
              persistedSnapshot.groupName &&
              persistedSnapshot.groupCode
            ) {
              setGroup(
                persistedSnapshot.lastGroupId,
                persistedSnapshot.groupName,
                persistedSnapshot.groupCode,
              );
              setListId(persistedSnapshot.lastListId ?? persistedSnapshot.listId ?? null);
            } else {
              clearGroup();
            }
            setUser(session.user.id, resolvedUserName);
          } catch (error) {
            console.error(error);
            if (isOfflineOrNetworkError(error)) {
              useSyncStore.getState().markOffline();
            }
            if (!useGroupStore.getState().groupId) {
              clearGroup();
            }
            setUser(session.user.id, resolvedUserName);
          } finally {
            if (active) {
              setReady(true);
            }
          }
        })();
      }, 0);
    });

    return () => {
      active = false;
      clearInitialTimer();
      clearRestoreTimer();
      subscription.unsubscribe();
    };
  }, [
    clearAllGroupState,
    clearGroup,
    clearUser,
    setGroup,
    setListId,
    setReady,
    setAllGroups,
    setSnapshotUserId,
    setUser,
  ]);

  if (!ready) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-base-100">
        <div className="loading loading-spinner loading-lg"></div>
      </div>
    );
  }

  return <ComprasWebShell />;
};
