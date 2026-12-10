import { useState } from "react";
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

function AppContent() {
  const { currentUser } = usePos();
  const [screen, setScreen] = useState<AppScreen>("pos");

  if (!currentUser) {
    return (
      <>
        <ForceUpdateBanner />
        <LoginPage />
      </>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <ForceUpdateBanner />
      <div className="min-h-0 flex-1 overflow-hidden">
        <LayoutShell screen={screen} onNavigate={setScreen}>
          {screen === "pos" && <PosPage />}
          {screen === "transactions" && <TransactionsPage />}
          {screen === "inventory" && <InventoryPage />}
          {screen === "shifts" && <ShiftsPage />}
          {screen === "reports" && <ReportsPage />}
          {screen === "employees" && <EmployeesPage />}
          {screen === "crm" && <CrmPage />}
          {screen === "settings" && <SettingsPage />}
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
