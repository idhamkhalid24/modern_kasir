import { useEffect, useState } from "react";
import { ForceUpdateBanner } from "./components/ForceUpdateBanner";
import { LayoutShell } from "./components/LayoutShell";
import { PosProvider, usePos } from "./context/PosContext";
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
  const [screen, setScreen] = useState<AppScreen>("pos");

  useEffect(() => {
    if (currentUser && !canAccessScreen(currentUser.role, screen)) {
      setScreen(getDefaultScreenForRole(currentUser.role));
    }
  }, [currentUser, screen]);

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
    <div className="flex h-screen flex-col overflow-hidden">
      <ForceUpdateBanner />
      <div className="min-h-0 flex-1 overflow-hidden">
        <LayoutShell screen={activeScreen} onNavigate={setScreen}>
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
