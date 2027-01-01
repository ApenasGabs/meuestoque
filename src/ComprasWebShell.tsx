import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { lazy, Suspense, useEffect, useState } from "react";
import { AppUpdatesModal } from "./components/AppUpdatesModal/AppUpdatesModal";
import { SuggestionNotificationModal } from "./components/SuggestionNotificationModal/SuggestionNotificationModal";
import { Button } from "./components/Button/Button";
import { Footer } from "./components/Footer/Footer";
import { Navbar } from "./components/Navbar/Navbar";
import { OfflineBanner } from "./components/OfflineBanner/OfflineBanner";
import { PriceAlarmsDrawer } from "./components/PriceAlarmsDrawer/PriceAlarmsDrawer";
import { PublicOnly, RequireAuth, RequireGroup } from "./components/RouteGuards";
import { SyncIndicatorChip } from "./components/SyncIndicatorChip/SyncIndicatorChip";
import { Toast } from "./components/Toast/Toast";
import { useAppTitleSync } from "./hooks/useAppTitleSync";
import { usePriceAlarmMonitor } from "./hooks/usePriceAlarmMonitor";
import { GroupPage } from "./pages/GroupPage";
import { HistoryPage } from "./pages/HistoryPage";
import { ListPageNew } from "./pages/ListPageNew";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { RegisterPage } from "./pages/RegisterPage";
import { StockItemDetailsPage } from "./pages/StockItemDetailsPage";
import { StockPageNew } from "./pages/StockPageNew";
import { useAuthStore } from "./stores/authStore";
import { useGroupStore } from "./stores/groupStore";
import { supabase } from "./lib/supabase";
import { usePriceAlarmStore } from "./stores/priceAlarmStore";
import { useSessionStore } from "./stores/sessionStore";
import { useStockStore } from "./stores/stockStore";
import {
  resolveAppChangelogEntries,
  resolveCurrentAppVersion,
  useAppUpdatesStore,
} from "./stores/appUpdatesStore";
import { ProfilePage } from "./pages/ProfilePage";
import {
  AppstoreOutlined,
  BellOutlined,
  SettingOutlined,
  ShoppingCartOutlined,
} from "@ant-design/icons";
import type { ReactElement } from "react";
import { ChefHatIcon } from "./components/Icons/RecipeIcons";
import { SnowflakeIcon } from "./components/Icons/SnowflakeIcon";
import { WineGlassIcon } from "./components/Icons/WineGlassIcon";
import { computeBeverageSummary } from "./domain/beverageRules";
import { computeFreezerSummary } from "./domain/freezerRules";
import { useIsDesktop } from "./hooks/useIsDesktop";
import { AdegaPage } from "./pages/AdegaPage";
import { FreezerPage } from "./pages/FreezerPage";
import { RecipesPage } from "./pages/RecipesPage";
import { useBeverageStore } from "./stores/beverageStore";
import { useExpiryAlertStore } from "./stores/expiryAlertStore";
import { useFreezerStore } from "./stores/freezerStore";
import { useSuggestionsStore } from "./stores/suggestionsStore";
import { useSyncStore } from "./stores/syncStore";
import type { UserSuggestion } from "./domain/suggestions";
import { countStockAlerts } from "./utils/stockStatus";

const OAuthAuthorizePage = lazy(() =>
  import("./pages/OAuthAuthorizePage").then((m) => ({ default: m.OAuthAuthorizePage }))
);

interface NavigationItem {
  label: string;
  icon: ReactElement;
  path: string;
  testId: string;
  badgeCount?: number;
  ariaLabel: string;
}

export const ComprasWebShell = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const userId = useAuthStore((state) => state.userId);
  const stockItems = useStockStore((state) => state.items);
  const freezerItems = useFreezerStore((state) => state.items);
  const fetchFreezerItems = useFreezerStore((state) => state.fetchItems);
  const beverageItems = useBeverageStore((state) => state.items);
  const fetchBeverageItems = useBeverageStore((state) => state.fetchItems);
  const ready = useSessionStore((state) => state.ready);
  const isDesktop = useIsDesktop();

  // Synchronizes document.title based on app mode and provides the title for the Navbar
  const { appTitle } = useAppTitleSync();

  const { warningCount: stockWarningCount } = countStockAlerts(
    stockItems.map((item) => ({
      quantity: item.quantidade,
      minStock: item.quantidade_minima,
    })),
  );

  const listId = useGroupStore((state) => state.listId);
  const groupId = useGroupStore((state) => state.groupId);
  const [inListCount, setInListCount] = useState(0);
  const listBadgeCount = listId ? inListCount : 0;

  const openPriceAlarmsDrawer = usePriceAlarmStore((state) => state.openDrawer);
  const priceAlarmNotifications = usePriceAlarmStore((state) => state.notifications);
  const activeAlarmToastMessage = usePriceAlarmStore((state) => state.activeToastMessage);
  const dismissAlarmToast = usePriceAlarmStore((state) => state.dismissToast);
  const isUpdatesModalOpen = useAppUpdatesStore((state) => state.isModalOpen);
  const updatesLoading = useAppUpdatesStore((state) => state.loading);
  const updatesSaving = useAppUpdatesStore((state) => state.saving);
  const updatesSyncError = useAppUpdatesStore((state) => state.syncError);
  const updatesSuccessToast = useAppUpdatesStore((state) => state.successToastMessage);
  const checkUnreadUpdates = useAppUpdatesStore((state) => state.checkUnreadUpdates);
  const markCurrentVersionSeen = useAppUpdatesStore((state) => state.markCurrentVersionSeen);
  const closeUpdatesModal = useAppUpdatesStore((state) => state.closeModal);
  const dismissUpdatesSuccessToast = useAppUpdatesStore((state) => state.dismissSuccessToast);
  const resetAppUpdates = useAppUpdatesStore((state) => state.reset);
  const unreadAttendedSuggestions = useSuggestionsStore((state) => state.unreadAttended);
  const isSuggestionModalOpen = useSuggestionsStore((state) => state.isModalOpen);
  const acknowledgingSuggestions = useSuggestionsStore((state) => state.acknowledging);
  const suggestionSyncError = useSuggestionsStore((state) => state.syncError);
  const suggestionToastMessage = useSuggestionsStore((state) => state.toastMessage);
  const checkUnreadAttendedSuggestions = useSuggestionsStore((state) => state.checkUnreadAttended);
  const acknowledgeUnreadAttended = useSuggestionsStore((state) => state.acknowledgeUnreadAttended);
  const handleRealtimeSuggestionUpdate = useSuggestionsStore(
    (state) => state.handleRealtimeSuggestionUpdate,
  );
  const closeSuggestionModal = useSuggestionsStore((state) => state.closeModal);
  const dismissSuggestionToast = useSuggestionsStore((state) => state.dismissToast);
  const resetSuggestions = useSuggestionsStore((state) => state.reset);
  const expiryAlertDays = useExpiryAlertStore((state) => state.expiryAlertDays);
  const expiryAlertHours = useExpiryAlertStore((state) => state.expiryAlertHours);
  const fetchExpiryAlertPreferences = useExpiryAlertStore((state) => state.fetchPreferences);
  const clearExpiryAlertPreferences = useExpiryAlertStore((state) => state.clearPreferences);
  const syncStatus = useSyncStore((state) => state.status);
  const syncPendingCount = useSyncStore((state) => state.pendingCount);
  const isOnline = useSyncStore((state) => state.isOnline);
  const syncLastError = useSyncStore((state) => state.lastError);
  const offlineBannerDismissed = useSyncStore((state) => state.bannerDismissed);
  const dismissOfflineBanner = useSyncStore((state) => state.dismissOfflineBanner);
  const syncNow = useSyncStore((state) => state.syncNow);
  const unreadAlarmCount = groupId
    ? priceAlarmNotifications.filter((n) => n.groupId === groupId && !n.read).length
    : 0;
  const freezerAlertCount = groupId
    ? computeFreezerSummary(
        freezerItems.filter((item) => item.group_id === groupId),
        undefined,
        { expiringSoonDays: expiryAlertDays, urgentHours: expiryAlertHours },
      ).alertCount
    : 0;
  const beverageAlertCount = groupId
    ? computeBeverageSummary(
        beverageItems.filter((item) => item.group_id === groupId),
        undefined,
        { expiringSoonDays: expiryAlertDays, openUrgentHours: expiryAlertHours },
      ).alertCount
    : 0;

  useEffect(() => {
    const cleanup = useSyncStore.getState().initSyncListeners();
    return cleanup;
  }, []);

  useEffect(() => {
    if (!ready || !userId || !groupId) return;
    const registerDomainSyncListener = useSyncStore.getState().registerDomainSyncListener;
    const unsubStock = registerDomainSyncListener("stock", () =>
      useStockStore.getState().fetchItems(groupId),
    );
    const unsubFreezer = registerDomainSyncListener("freezer", () =>
      useFreezerStore.getState().fetchItems(groupId),
    );
    const unsubBeverage = registerDomainSyncListener("beverage", () =>
      useBeverageStore.getState().fetchItems(groupId),
    );
    return () => {
      unsubStock();
      unsubFreezer();
      unsubBeverage();
    };
  }, [ready, userId, groupId]);

  useEffect(() => {
    if (!ready || !userId || !groupId) return;
    void fetchFreezerItems(groupId);
    void fetchBeverageItems(groupId);
  }, [ready, userId, groupId, fetchFreezerItems, fetchBeverageItems]);

  useEffect(() => {
    if (!listId) {
      return;
    }

    const fetchCount = async () => {
      const { count, error: countError } = await supabase
        .from("items")
        .select("*", { count: "exact", head: true })
        .eq("list_id", listId)
        .eq("comprado", false);
      if (!countError && count !== null) {
        setInListCount(count);
      }
    };

    void fetchCount();

    const channel = supabase
      .channel(`shell-list-${listId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "items", filter: `list_id=eq.${listId}` },
        () => {
          void fetchCount();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [listId]);

  const navigationItems: NavigationItem[] = [
    {
      label: "Lista",
      icon: <ShoppingCartOutlined className="text-lg leading-none" aria-hidden="true" />,
      path: "/list",
      testId: "nav-list",
      badgeCount: listBadgeCount,
      ariaLabel: "Lista",
    },
    {
      label: "Estoque",
      icon: <AppstoreOutlined className="text-lg leading-none" aria-hidden="true" />,
      path: "/stock",
      testId: "nav-stock",
      badgeCount: stockWarningCount,
      ariaLabel: "Estoque",
    },
    {
      label: "Congelados",
      icon: <SnowflakeIcon className="w-[18px] h-[18px] shrink-0" />,
      path: "/freezer",
      testId: "nav-freezer",
      badgeCount: freezerAlertCount,
      ariaLabel: "Congelados",
    },
    {
      label: "Adega",
      icon: <WineGlassIcon className="w-[18px] h-[18px] shrink-0" />,
      path: "/adega",
      testId: "nav-adega",
      badgeCount: beverageAlertCount,
      ariaLabel: "Adega",
    },
    {
      label: "Perfil",
      icon: <SettingOutlined className="text-lg leading-none" aria-hidden="true" />,
      path: "/profile",
      testId: "nav-config",
      badgeCount: unreadAttendedSuggestions.length,
      ariaLabel: "Perfil",
    },
  ];

  const showPrivateActions = ready && Boolean(userId);
  const currentAppVersion = resolveCurrentAppVersion();
  const changelogEntries = resolveAppChangelogEntries();
  const latestReleaseEntry =
    changelogEntries.find((entry) => entry.version === currentAppVersion) ?? changelogEntries[0] ?? null;

  useEffect(() => {
    if (!ready) return;
    if (!userId) {
      resetAppUpdates();
      resetSuggestions();
      clearExpiryAlertPreferences();
      return;
    }
    void checkUnreadUpdates(userId);
    void checkUnreadAttendedSuggestions(userId);
    void fetchExpiryAlertPreferences(userId);
  }, [
    ready,
    userId,
    checkUnreadUpdates,
    resetAppUpdates,
    checkUnreadAttendedSuggestions,
    resetSuggestions,
    fetchExpiryAlertPreferences,
    clearExpiryAlertPreferences,
  ]);

  useEffect(() => {
    if (!ready || !userId) return;

    const channel = supabase
      .channel(`user-suggestions-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "user_suggestions",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const updated = payload.new as UserSuggestion | undefined;
          if (updated && updated.id) {
            handleRealtimeSuggestionUpdate(updated);
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [ready, userId, handleRealtimeSuggestionUpdate]);
  const activePath = location.pathname;

  const isRouteActive = (path: string): boolean =>
    activePath === path || activePath.startsWith(`${path}/`);

  const desktopNavigation =
    showPrivateActions && isDesktop ? (
      <nav aria-label="Navegação principal" className="flex items-center gap-1">
        {navigationItems.map((item) => {
          const isActive = isRouteActive(item.path);

          return (
            <Button
              key={item.path}
              type="button"
              variant="ghost"
              size="sm"
              className={`min-h-10 px-3 gap-2 rounded-lg transition-colors ${
                isActive
                  ? "bg-primary/20 text-base-content font-semibold border border-primary/40"
                  : "text-base-content/75 hover:text-base-content hover:bg-base-200"
              }`}
              onClick={() => navigate(item.path)}
              data-testid={item.testId}
              aria-label={item.ariaLabel}
              aria-current={isActive ? "page" : undefined}
            >
              {item.icon}
              <span className="text-sm">{item.label}</span>
              {item.badgeCount !== undefined && item.badgeCount > 0 && (
                <span className="badge badge-xs badge-warning font-bold tabular-nums">
                  {item.badgeCount}
                </span>
              )}
            </Button>
          );
        })}
      </nav>
    ) : undefined;

  usePriceAlarmMonitor({
    enabled: showPrivateActions && Boolean(groupId),
    groupId,
    listId,
    stockItems,
  });

  const showOfflineBanner =
    showPrivateActions && !isOnline && syncPendingCount > 0 && !offlineBannerDismissed;

  return (
    <div
      data-offline-banner-visible={showOfflineBanner ? "true" : undefined}
      className={`min-h-screen bg-base-200 flex flex-col ${
        showPrivateActions && !isDesktop ? "pb-[calc(4.5rem_+_env(safe-area-inset-bottom))]" : ""
      }`.trim()}
    >
      <Navbar title={appTitle} center={desktopNavigation}>
        {showPrivateActions && isDesktop && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => navigate("/recipes")}
            data-testid="navbar-recipes-button"
            aria-label="O que cozinhar"
            aria-current={isRouteActive("/recipes") ? "page" : undefined}
            className={`min-h-9 px-3 gap-1.5 rounded-full transition-colors ${
              isRouteActive("/recipes")
                ? "bg-primary/20 text-primary font-semibold border border-primary/40"
                : "bg-primary/10 text-primary hover:bg-primary/20 border border-primary/25 font-medium"
            }`}
          >
            <ChefHatIcon className="w-4 h-4 shrink-0" />
            <span className="text-xs sm:text-sm whitespace-nowrap">O que cozinhar</span>
          </Button>
        )}
        {showPrivateActions && (
          <SyncIndicatorChip
            status={syncStatus}
            pendingCount={syncPendingCount}
            lastError={syncLastError}
            onRetry={() => void syncNow()}
          />
        )}
        {showPrivateActions && groupId && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => openPriceAlarmsDrawer()}
            data-testid="navbar-price-alarms-button"
            aria-label="Central de Alarmes de Preço"
            className="gap-1.5 min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 text-base-content"
          >
            <BellOutlined className="text-lg" />
            <span className="hidden sm:inline text-xs font-medium">Alarmes</span>
            {unreadAlarmCount > 0 && (
              <span
                className="badge badge-sm badge-warning font-bold tabular-nums"
                data-testid="navbar-price-alarms-badge"
              >
                {unreadAlarmCount}
              </span>
            )}
          </Button>
        )}
      </Navbar>

      {showPrivateActions && (
        <OfflineBanner
          isOnline={isOnline}
          pendingCount={syncPendingCount}
          dismissed={offlineBannerDismissed}
          onDismiss={dismissOfflineBanner}
        />
      )}

      <Toast
        visible={Boolean(activeAlarmToastMessage)}
        type="info"
        autoDismissMs={6000}
        onDismiss={dismissAlarmToast}
        testId="price-alarm-toast"
      >
        {activeAlarmToastMessage}
      </Toast>

      <Toast
        visible={Boolean(updatesSuccessToast)}
        type="success"
        autoDismissMs={4000}
        onDismiss={dismissUpdatesSuccessToast}
        testId="app-updates-success-toast"
      >
        {updatesSuccessToast}
      </Toast>

      <Toast
        visible={Boolean(suggestionToastMessage)}
        type="success"
        autoDismissMs={5000}
        onDismiss={dismissSuggestionToast}
        testId="suggestion-toast"
      >
        {suggestionToastMessage}
      </Toast>

      <PriceAlarmsDrawer />

      <AppUpdatesModal
        open={isUpdatesModalOpen}
        version={currentAppVersion}
        entry={latestReleaseEntry}
        loading={updatesLoading}
        saving={updatesSaving}
        syncError={updatesSyncError}
        onConfirm={() => void markCurrentVersionSeen(userId)}
        onRetrySync={() => void markCurrentVersionSeen(userId)}
        onClose={closeUpdatesModal}
      />

      <SuggestionNotificationModal
        open={isSuggestionModalOpen && !isUpdatesModalOpen && unreadAttendedSuggestions.length > 0}
        suggestions={unreadAttendedSuggestions}
        saving={acknowledgingSuggestions}
        syncError={suggestionSyncError}
        onConfirm={() => void acknowledgeUnreadAttended(userId)}
        onRetrySync={() => void acknowledgeUnreadAttended(userId)}
        onClose={closeSuggestionModal}
      />

      <main className="flex-1">
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route
            path="/login"
            element={
              <PublicOnly>
                <LoginPage />
              </PublicOnly>
            }
          />
          <Route
            path="/register"
            element={
              <PublicOnly>
                <RegisterPage />
              </PublicOnly>
            }
          />
          <Route
            path="/group"
            element={
              <RequireAuth>
                <GroupPage />
              </RequireAuth>
            }
          />
          <Route
            path="/list"
            element={
              <RequireAuth>
                <RequireGroup>
                  <ListPageNew />
                </RequireGroup>
              </RequireAuth>
            }
          />
          <Route
            path="/history"
            element={
              <RequireAuth>
                <RequireGroup>
                  <HistoryPage />
                </RequireGroup>
              </RequireAuth>
            }
          />
          <Route
            path="/profile"
            element={
              <RequireAuth>
                <ProfilePage />
              </RequireAuth>
            }
          />
          <Route
            path="/stock"
            element={
              <RequireAuth>
                <RequireGroup>
                  <StockPageNew />
                </RequireGroup>
              </RequireAuth>
            }
          />
          <Route
            path="/stock/item/:itemId"
            element={
              <RequireAuth>
                <RequireGroup>
                  <StockItemDetailsPage />
                </RequireGroup>
              </RequireAuth>
            }
          />
          <Route
            path="/freezer"
            element={
              <RequireAuth>
                <RequireGroup>
                  <FreezerPage />
                </RequireGroup>
              </RequireAuth>
            }
          />
          <Route
            path="/adega"
            element={
              <RequireAuth>
                <RequireGroup>
                  <AdegaPage />
                </RequireGroup>
              </RequireAuth>
            }
          />
          <Route
            path="/recipes"
            element={
              <RequireAuth>
                <RequireGroup>
                  <RecipesPage />
                </RequireGroup>
              </RequireAuth>
            }
          />
          <Route
            path="/oauth/authorize"
            element={
              <Suspense
                fallback={
                  <div className="flex justify-center items-center min-h-[60vh]">
                    <span className="loading loading-spinner loading-lg text-primary" />
                  </div>
                }
              >
                <OAuthAuthorizePage />
              </Suspense>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>

      <Footer
        showSuggestionsShortcut={showPrivateActions}
        onOpenSuggestions={() => navigate("/profile#suggestions-section")}
      />

      {showPrivateActions && !isDesktop && (
        <nav
          aria-label="Navegação principal"
          className="fixed bottom-0 left-0 right-0 bg-base-100 border-t border-base-300 grid grid-cols-5 z-30 pb-[env(safe-area-inset-bottom)]"
        >
          {navigationItems.map((item) => {
            const isActive = isRouteActive(item.path);

            return (
              <button
                key={item.path}
                type="button"
                className={`relative flex flex-col items-center justify-center gap-1 h-16 min-h-11 px-0.5 transition-colors cursor-pointer ${
                  isActive
                    ? "text-base-content bg-primary/15 font-semibold"
                    : "text-base-content/70 hover:text-base-content hover:bg-base-200/60"
                }`}
                onClick={() => navigate(item.path)}
                data-testid={item.testId}
                aria-label={item.ariaLabel}
                aria-current={isActive ? "page" : undefined}
              >
                {isActive && (
                  <span
                    className="absolute left-2 right-2 top-0 h-[3px] rounded-b-full bg-primary"
                    aria-hidden="true"
                  />
                )}
                <span className="relative inline-flex items-center justify-center h-6 w-6">
                  {item.icon}
                  {item.badgeCount !== undefined && item.badgeCount > 0 && (
                    <span className="absolute -top-1.5 -right-3 min-w-[18px] h-[18px] px-1 rounded-full bg-warning text-warning-content text-[10px] font-bold leading-none inline-flex items-center justify-center tabular-nums">
                      {item.badgeCount > 99 ? "99+" : item.badgeCount}
                    </span>
                  )}
                </span>
                <span className="text-[11px] leading-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
};
