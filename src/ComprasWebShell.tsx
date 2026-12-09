import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { lazy, Suspense, useEffect, useState } from "react";
import { Button } from "./components/Button/Button";
import { Footer } from "./components/Footer/Footer";
import { Navbar } from "./components/Navbar/Navbar";
import { PriceAlarmsDrawer } from "./components/PriceAlarmsDrawer/PriceAlarmsDrawer";
import { PublicOnly, RequireAuth, RequireGroup } from "./components/RouteGuards";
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
import { ProfilePage } from "./pages/ProfilePage";
import { BellOutlined, SettingOutlined } from "@ant-design/icons";
import type { ReactElement } from "react";
import { SnowflakeIcon } from "./components/Icons/SnowflakeIcon";
import { computeFreezerSummary } from "./domain/freezerRules";
import { FreezerPage } from "./pages/FreezerPage";
import { useFreezerStore } from "./stores/freezerStore";
import { countStockAlerts } from "./utils/stockStatus";

const OAuthAuthorizePage = lazy(() =>
  import("./pages/OAuthAuthorizePage").then((m) => ({ default: m.OAuthAuthorizePage }))
);

interface NavigationItem {
  label: string | ReactElement;
  path: string;
  testId: string;
  badgeCount?: number;
  ariaLabel?: string;
}

export const ComprasWebShell = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const userId = useAuthStore((state) => state.userId);
  const stockItems = useStockStore((state) => state.items);
  const freezerItems = useFreezerStore((state) => state.items);
  const fetchFreezerItems = useFreezerStore((state) => state.fetchItems);
  const ready = useSessionStore((state) => state.ready);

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
  const unreadAlarmCount = groupId
    ? priceAlarmNotifications.filter((n) => n.groupId === groupId && !n.read).length
    : 0;
  const freezerAlertCount = groupId
    ? computeFreezerSummary(freezerItems.filter((item) => item.group_id === groupId)).alertCount
    : 0;

  useEffect(() => {
    if (!ready || !userId || !groupId) return;
    void fetchFreezerItems(groupId);
  }, [ready, userId, groupId, fetchFreezerItems]);

  useEffect(() => {
    if (!listId) {
      return;
    }

    const fetchCount = async () => {
      const { count } = await supabase
        .from("items")
        .select("*", { count: "exact", head: true })
        .eq("list_id", listId)
        .eq("comprado", false);
      setInListCount(count ?? 0);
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
    { label: "Lista", path: "/list", testId: "nav-list", badgeCount: listBadgeCount, ariaLabel: "Lista" },
    {
      label: "Estoque",
      path: "/stock",
      testId: "nav-stock",
      badgeCount: stockWarningCount,
      ariaLabel: "Estoque",
    },
    {
      label: (
        <span className="inline-flex flex-col sm:flex-row items-center gap-0.5 sm:gap-1">
          <SnowflakeIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="text-[10px] sm:text-xs">Congelados</span>
        </span>
      ),
      path: "/freezer",
      testId: "nav-freezer",
      badgeCount: freezerAlertCount,
      ariaLabel: "Congelados",
    },
    { label: <SettingOutlined style={{ fontSize: '1.25rem' }} />, path: "/profile", testId: "nav-config", ariaLabel: "Configurações" },
  ];

  const showPrivateActions = ready && Boolean(userId);
  const activePath = location.pathname;

  usePriceAlarmMonitor({
    enabled: showPrivateActions && Boolean(groupId),
    groupId,
    listId,
    stockItems,
  });

  return (
    <div className={`min-h-screen bg-base-200 flex flex-col ${showPrivateActions ? "pb-[calc(5rem_+_env(safe-area-inset-bottom))]" : ""}`.trim()}>
      <Navbar title={appTitle}>
        {showPrivateActions && groupId && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => openPriceAlarmsDrawer()}
            data-testid="navbar-price-alarms-button"
            aria-label="Central de Alarmes de Preço"
            className="gap-1.5"
          >
            <BellOutlined className="text-lg" />
            <span className="hidden sm:inline text-xs">Alarmes</span>
            {unreadAlarmCount > 0 && (
              <span
                className="badge badge-sm badge-success"
                data-testid="navbar-price-alarms-badge"
              >
                {unreadAlarmCount}
              </span>
            )}
          </Button>
        )}
      </Navbar>

      <Toast
        visible={Boolean(activeAlarmToastMessage)}
        type="info"
        autoDismissMs={6000}
        onDismiss={dismissAlarmToast}
        testId="price-alarm-toast"
      >
        {activeAlarmToastMessage}
      </Toast>

      <PriceAlarmsDrawer />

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

      <Footer />

      {showPrivateActions && (
        <nav className="fixed bottom-0 left-0 right-0 bg-base-100 border-t border-base-300 flex z-30 pb-[env(safe-area-inset-bottom)]">
          {navigationItems.map((item) => {
            const isActive = activePath === item.path || activePath.startsWith(`${item.path}/`);

            return (
              <Button
                key={item.path}
                type="button"
                variant="ghost"
                className={`relative flex-1 rounded-none h-16 flex-col gap-1 ${isActive ? "text-primary bg-primary/10 font-semibold" : "text-base-content/60"}`}
                onClick={() => navigate(item.path)}
                data-testid={item.testId}
                aria-label={item.ariaLabel}
                aria-current={isActive ? "page" : undefined}
              >
                {isActive && (
                  <span className="absolute left-3 right-3 top-1 h-1 rounded-full bg-primary" />
                )}
                <span className="text-xs uppercase tracking-wide">{item.label}</span>
                {item.badgeCount !== undefined && item.badgeCount > 0 && (
                  <span className="badge badge-sm badge-warning">{item.badgeCount}</span>
                )}
              </Button>
            );
          })}
        </nav>
      )}
    </div>
  );
};
