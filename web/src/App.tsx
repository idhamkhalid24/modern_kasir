import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import type { ComponentType } from "react";
import { ArrowLeft } from "lucide-react";
import { ForceUpdateBanner } from "./components/ForceUpdateBanner";
import { LayoutShell } from "./components/LayoutShell";
import { PosProvider, usePos } from "./context/PosContext";
import {
  popScreenHistory,
  resolveDrawerMenuNavigate,
  useSwipeBack,
} from "./hooks/useSwipeBack";
import { LoginPage } from "./pages/LoginPage";
import { PosPage } from "./pages/PosPage";
import type { AppScreen } from "./types/pos";
import { syncStatusBarForRole } from "./services/androidBridge";
import { ROLE_ALLOWED_SCREENS, canAccessScreen, getDefaultScreenForRole } from "./utils/roles";

const pageLoaders: Record<Exclude<AppScreen, "pos">, () => Promise<{ default: ComponentType }>> = {
  transactions: () =>
    import("./pages/TransactionsPage").then((m) => ({ default: m.TransactionsPage })),
  inventory: () => import("./pages/InventoryPage").then((m) => ({ default: m.InventoryPage })),
  shifts: () => import("./pages/ShiftsPage").then((m) => ({ default: m.ShiftsPage })),
  reports: () => import("./pages/ReportsPage").then((m) => ({ default: m.ReportsPage })),
  employees: () => import("./pages/EmployeesPage").then((m) => ({ default: m.EmployeesPage })),
  crm: () => import("./pages/CrmPage").then((m) => ({ default: m.CrmPage })),
  settings: () => import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage })),
};

const TransactionsPage = lazy(pageLoaders.transactions);
const InventoryPage = lazy(pageLoaders.inventory);
const ShiftsPage = lazy(pageLoaders.shifts);
const ReportsPage = lazy(pageLoaders.reports);
const EmployeesPage = lazy(pageLoaders.employees);
const CrmPage = lazy(pageLoaders.crm);
const SettingsPage = lazy(pageLoaders.settings);

function PageLoadingFallback() {
  return (
    <div className="flex h-full min-h-[240px] items-center justify-center p-6">
      <div className="flex items-center gap-2.5 rounded-lg border border-border bg-surface px-4 py-2.5 text-xs font-semibold text-text-muted shadow-card">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-accent border-t-transparent" />
        <span>Memuat halaman...</span>
      </div>
    </div>
  );
}

function AppContent() {
  const { currentUser, isBootstrapping } = usePos();
  const [screenHistory, setScreenHistory] = useState<AppScreen[]>(["pos"]);
  const screenHistoryRef = useRef<AppScreen[]>(["pos"]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuOpenRef = useRef(false);
  // Hitungan popstate yang memang berasal dari pembersihan history drawer agar tidak mem-pop halaman
  const suppressPopCountRef = useRef(0);
  const screen = screenHistory[screenHistory.length - 1] || "pos";

  useEffect(() => {
    syncStatusBarForRole(currentUser?.role);
  }, [currentUser?.role]);

  useEffect(() => {
    mobileMenuOpenRef.current = mobileMenuOpen;
  }, [mobileMenuOpen]);

  useEffect(() => {
    screenHistoryRef.current = screenHistory;
  }, [screenHistory]);

  useEffect(() => {
    if (!currentUser) {
      screenHistoryRef.current = ["pos"];
      setScreenHistory(["pos"]);
      mobileMenuOpenRef.current = false;
      setMobileMenuOpen(false);
      return;
    }
    if (!canAccessScreen(currentUser.role, screen)) {
      const fallback = getDefaultScreenForRole(currentUser.role);
      screenHistoryRef.current = [fallback];
      setScreenHistory([fallback]);
      if (typeof window !== "undefined") {
        window.history.replaceState({ screen: fallback }, "");
      }
    }
  }, [currentUser, screen]);

  const handleMobileMenuChange = useCallback((open: boolean) => {
    if (open) {
      if (
        !mobileMenuOpenRef.current &&
        typeof window !== "undefined" &&
        window.history.state?.overlay !== "drawer"
      ) {
        window.history.pushState({ overlay: "drawer" }, "");
      }
      mobileMenuOpenRef.current = true;
      setMobileMenuOpen(true);
      return;
    }

    const wasOpen = mobileMenuOpenRef.current;
    mobileMenuOpenRef.current = false;
    setMobileMenuOpen(false);
    if (
      wasOpen &&
      typeof window !== "undefined" &&
      window.history.state?.overlay === "drawer"
    ) {
      suppressPopCountRef.current += 1;
      window.history.back();
    }
  }, []);

  const navigateTo = useCallback(
    (nextScreen: AppScreen) => {
      const historyOverlayIsDrawer =
        typeof window !== "undefined" && window.history.state?.overlay === "drawer";
      const plan = resolveDrawerMenuNavigate({
        historyStack: screenHistoryRef.current,
        nextScreen,
        menuOpen: mobileMenuOpenRef.current,
        historyOverlayIsDrawer,
      });

      mobileMenuOpenRef.current = plan.nextMenuOpen;
      setMobileMenuOpen(plan.nextMenuOpen);
      if (plan.nextStack !== screenHistoryRef.current) {
        screenHistoryRef.current = plan.nextStack;
        setScreenHistory(plan.nextStack);
      }

      if (typeof window === "undefined") return;
      if (plan.historyAction === "replace_drawer_with_screen") {
        // Ganti entry overlay drawer dengan layar tujuan agar tidak terjadi race window.history.back()
        window.history.replaceState({ screen: nextScreen }, "");
      } else if (plan.historyAction === "push_screen") {
        window.history.pushState({ screen: nextScreen }, "");
      } else if (plan.historyAction === "pop_drawer") {
        suppressPopCountRef.current += 1;
        window.history.back();
      }
    },
    [],
  );

  const popBackLocally = useCallback(() => {
    const popped = popScreenHistory(screenHistoryRef.current);
    screenHistoryRef.current = popped.nextStack;
    setScreenHistory(popped.nextStack);
  }, []);

  // Sinkronkan tombol Back / Gesture sistem Android dengan drawer & riwayat halaman SPA
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = () => {
      if (suppressPopCountRef.current > 0) {
        suppressPopCountRef.current -= 1;
        return;
      }
      if (mobileMenuOpenRef.current) {
        mobileMenuOpenRef.current = false;
        setMobileMenuOpen(false);
        return;
      }
      popBackLocally();
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [popBackLocally]);

  const canGoBack = Boolean(currentUser && screenHistory.length > 1);

  const handleGoBack = useCallback(() => {
    if (mobileMenuOpenRef.current) {
      handleMobileMenuChange(false);
      return;
    }
    if (!canGoBack) return;
    if (typeof window !== "undefined" && window.history.length > 1) {
      window.history.back();
    } else {
      popBackLocally();
    }
  }, [canGoBack, popBackLocally, handleMobileMenuChange]);

  const { pullPx, swipeReady, touchHandlers } = useSwipeBack({
    enabled: canGoBack || mobileMenuOpen,
    onSwipeBack: handleGoBack,
  });

  useEffect(() => {
    if (!currentUser || (typeof navigator !== "undefined" && !navigator.onLine)) return;
    const timer = setTimeout(() => {
      for (const s of ROLE_ALLOWED_SCREENS[currentUser.role]) {
        if (s !== "pos") {
          void pageLoaders[s]();
        }
      }
    }, 2500);
    return () => clearTimeout(timer);
  }, [currentUser]);

  if (!currentUser && isBootstrapping) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-bg p-4">
        <div className="rounded-lg border border-border bg-surface px-6 py-5 text-center shadow-card">
          <div className="mx-auto mb-3 h-7 w-7 animate-spin rounded-full border-2 border-accent border-t-transparent" />
          <div className="text-sm font-semibold text-text">Memuat sesi aplikasi...</div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <ForceUpdateBanner />
        <LoginPage />
      </>
    );
  }

  const activeScreen = canAccessScreen(currentUser.role, screen)
    ? screen
    : getDefaultScreenForRole(currentUser.role);

  return (
    <div
      className="relative flex h-screen flex-col overflow-hidden"
      {...touchHandlers}
    >
      <ForceUpdateBanner />
      <div className="min-h-0 flex-1 overflow-hidden">
        <LayoutShell
          screen={activeScreen}
          onNavigate={navigateTo}
          canGoBack={canGoBack}
          onGoBack={handleGoBack}
          mobileMenuOpen={mobileMenuOpen}
          onMobileMenuChange={handleMobileMenuChange}
        >
          <Suspense fallback={<PageLoadingFallback />}>
            {activeScreen === "pos" && <PosPage />}
            {activeScreen === "transactions" && <TransactionsPage />}
            {activeScreen === "inventory" && <InventoryPage />}
            {activeScreen === "shifts" && <ShiftsPage />}
            {activeScreen === "reports" && <ReportsPage />}
            {activeScreen === "employees" && <EmployeesPage />}
            {activeScreen === "crm" && <CrmPage />}
            {activeScreen === "settings" && <SettingsPage />}
          </Suspense>
        </LayoutShell>
      </div>

      {/* Indikator visual saat user melakukan swipe dari tepi kiri layar */}
      {pullPx > 12 && (
        <div
          className={`pointer-events-none fixed left-2 top-1/2 z-50 flex -translate-y-1/2 items-center gap-1.5 rounded-pill px-3 py-2 text-xs font-bold shadow-pop transition-colors ${
            swipeReady ? "bg-accent text-on-accent" : "border border-border bg-surface text-text"
          }`}
          style={{
            transform: `translate(${Math.min(28, pullPx * 0.28)}px, -50%)`,
          }}
        >
          <ArrowLeft className="h-4 w-4" />
          <span>
            {mobileMenuOpen
              ? swipeReady
                ? "Lepas untuk tutup menu"
                : "Geser tutup menu"
              : swipeReady
                ? "Lepas untuk kembali"
                : "Geser kembali"}
          </span>
        </div>
      )}
    </div>
  );
}

export function App() {
  return (
    <PosProvider>
      <AppContent />
    </PosProvider>
  );
}

export default App;
