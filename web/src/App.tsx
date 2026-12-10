import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { ForceUpdateBanner } from "./components/ForceUpdateBanner";
import { LayoutShell } from "./components/LayoutShell";
import { PosProvider, usePos } from "./context/PosContext";
import { popScreenHistory, pushScreenHistory, useSwipeBack } from "./hooks/useSwipeBack";
import { CrmPage } from "./pages/CrmPage";
import { EmployeesPage } from "./pages/EmployeesPage";
import { InventoryPage } from "./pages/InventoryPage";
import { LoginPage } from "./pages/LoginPage";
import { PosPage } from "./pages/PosPage";
import { ReportsPage } from "./pages/ReportsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ShiftsPage } from "./pages/ShiftsPage";
import { TransactionsPage } from "./pages/TransactionsPage";
import type { AppScreen } from "./types/pos";
import { canAccessScreen, getDefaultScreenForRole } from "./utils/roles";

function AppContent() {
  const { currentUser } = usePos();
  const [screenHistory, setScreenHistory] = useState<AppScreen[]>(["pos"]);
  const screen = screenHistory[screenHistory.length - 1] || "pos";

  useEffect(() => {
    if (!currentUser) {
      setScreenHistory(["pos"]);
      return;
    }
    if (!canAccessScreen(currentUser.role, screen)) {
      const fallback = getDefaultScreenForRole(currentUser.role);
      setScreenHistory([fallback]);
      if (typeof window !== "undefined") {
        window.history.replaceState({ screen: fallback }, "");
      }
    }
  }, [currentUser, screen]);

  const navigateTo = useCallback(
    (nextScreen: AppScreen) => {
      setScreenHistory((prev) => {
        if (prev[prev.length - 1] === nextScreen) return prev;
        if (typeof window !== "undefined") {
          window.history.pushState({ screen: nextScreen }, "");
        }
        return pushScreenHistory(prev, nextScreen);
      });
    },
    [],
  );

  const popBackLocally = useCallback(() => {
    setScreenHistory((prev) => popScreenHistory(prev).nextStack);
  }, []);

  // Sinkronkan tombol Back / Gesture sistem Android dengan riwayat halaman SPA
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = () => {
      popBackLocally();
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [popBackLocally]);

  const canGoBack = Boolean(currentUser && screenHistory.length > 1);

  const handleGoBack = useCallback(() => {
    if (!canGoBack) return;
    if (typeof window !== "undefined" && window.history.length > 1) {
      window.history.back();
    } else {
      popBackLocally();
    }
  }, [canGoBack, popBackLocally]);

  const { pullPx, swipeReady, touchHandlers } = useSwipeBack({
    enabled: canGoBack,
    onSwipeBack: handleGoBack,
  });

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
        >
          {activeScreen === "pos" && <PosPage />}
          {activeScreen === "transactions" && <TransactionsPage />}
          {activeScreen === "inventory" && <InventoryPage />}
          {activeScreen === "shifts" && <ShiftsPage />}
          {activeScreen === "reports" && <ReportsPage />}
          {activeScreen === "employees" && <EmployeesPage />}
          {activeScreen === "crm" && <CrmPage />}
          {activeScreen === "settings" && <SettingsPage />}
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
          <span>{swipeReady ? "Lepas untuk kembali" : "Geser kembali"}</span>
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
