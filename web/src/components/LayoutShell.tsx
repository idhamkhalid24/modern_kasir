import React, { useRef, useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  Boxes,
  Clock,
  CreditCard,
  History,
  KeyRound,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  ShoppingCart,
  Store,
  Users,
  Wifi,
  WifiOff,
  X,
  Tag,
} from "lucide-react";
import { usePos } from "../context/PosContext";
import type { AppScreen } from "../types/pos";
import { canAccessScreen, isAdminRole, ROLE_LABELS } from "../utils/roles";

interface NavItem {
  id: AppScreen;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  mobilePrimary?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: "pos", label: "Kasir", icon: ShoppingCart, mobilePrimary: true },
  { id: "transactions", label: "Riwayat", icon: History, mobilePrimary: true },
  { id: "inventory", label: "Produk & Stok", icon: Boxes, mobilePrimary: true },
  { id: "shifts", label: "Shift & Kas", icon: Clock },
  { id: "reports", label: "Laporan", icon: BarChart3 },
  { id: "employees", label: "Karyawan", icon: Users },
  { id: "crm", label: "Pelanggan & Promo", icon: Tag },
  { id: "settings", label: "Pengaturan", icon: Settings, mobilePrimary: true },
];

export function LayoutShell({
  screen,
  onNavigate,
  canGoBack = false,
  onGoBack,
  mobileMenuOpen: controlledMenuOpen,
  onMobileMenuChange,
  children,
}: {
  screen: AppScreen;
  onNavigate: (s: AppScreen) => void;
  canGoBack?: boolean;
  onGoBack?: () => void;
  mobileMenuOpen?: boolean;
  onMobileMenuChange?: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const {
    brand,
    outlets,
    activeOutlet,
    setActiveOutletId,
    currentUser,
    lockOperatorScreen,
    logout,
    isOnline,
    isDemoMode,
    offlineQueueCount,
    syncOfflineQueue,
    activeShift,
    transactionGate,
    attendanceUnlockRequests,
    updateState,
    applyWebOtaUpdate,
    toasts,
    dismissToast,
  } = usePos();

  const [internalMenuOpen, setInternalMenuOpen] = useState(false);
  const mobileMenuOpen = controlledMenuOpen ?? internalMenuOpen;
  const setMobileMenuOpen = (open: boolean) => {
    if (onMobileMenuChange) {
      onMobileMenuChange(open);
    } else {
      setInternalMenuOpen(open);
    }
  };

  // Gesture geser kanan untuk menutup drawer menu dari sebelah kanan layar
  const drawerTouchRef = useRef<{
    x: number;
    y: number;
    active: boolean;
    locked: boolean;
    dragX: number;
  }>({
    x: 0,
    y: 0,
    active: false,
    locked: false,
    dragX: 0,
  });
  const [drawerDragX, setDrawerDragX] = useState(0);

  const visibleNavItems = NAV_ITEMS.filter((item) =>
    canAccessScreen(currentUser?.role, item.id),
  );
  const pendingUnlockCount = isAdminRole(currentUser?.role)
    ? attendanceUnlockRequests.filter((r) => r.status === "pending").length
    : 0;
  const gateBadge = !isAdminRole(currentUser?.role)
    ? transactionGate.allowed
      ? { label: "Terbuka", cls: "bg-emerald-50 text-success" }
      : transactionGate.reason === "closed_today"
        ? { label: "Closing", cls: "bg-amber-100 text-warning" }
        : { label: "Terkunci", cls: "bg-red-50 text-danger" }
    : transactionGate.closingStatus.isClosed
      ? { label: "Closing", cls: "bg-amber-100 text-warning" }
      : null;

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-bg lg:flex-row">
      {/* Sidebar Desktop (PC / Tablet Landscape >= 1024px) */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-surface lg:flex">
        <div className="flex items-center gap-3 border-b border-border px-4 py-4">
          <img
            src={brand.logoUrl}
            alt={brand.appName}
            className="h-10 w-10 rounded-md border border-border object-contain"
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-base font-bold text-text">{brand.appName}</div>
            <div className="truncate text-xs text-text-muted">{brand.tagline}</div>
          </div>
        </div>

        <div className="border-b border-border px-3 py-3">
          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-text-muted">
            Outlet Aktif
          </label>
          <div className="relative">
            <select
              value={activeOutlet.id}
              onChange={(e) => setActiveOutletId(e.target.value)}
              className="w-full rounded-md border border-border bg-bg px-3 py-2 text-sm font-medium text-text focus:border-accent focus:outline-none"
            >
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-accent text-on-accent shadow-sm"
                    : "text-text-muted hover:bg-bg hover:text-text"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === "employees" && pendingUnlockCount > 0 && (
                  <span className="rounded-pill bg-danger px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {pendingUnlockCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-border p-3">
          <div className="mb-2 flex items-center justify-between rounded-md bg-bg px-3 py-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-text">
                {currentUser?.fullName || "Kasir"}
              </div>
              <div className="text-[11px] uppercase text-text-muted">
                {ROLE_LABELS[currentUser?.role || "cashier"]}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={lockOperatorScreen}
                title="Ganti Shift / Kasir (PIN)"
                className="rounded-md p-1.5 text-text-muted hover:bg-surface hover:text-accent"
              >
                <KeyRound className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={logout}
                title="Keluar Akun Cloud"
                className="rounded-md p-1.5 text-text-muted hover:bg-surface hover:text-danger"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] text-text-muted">
            <span>{isDemoMode ? "Mode Demo Lokal" : "Cloud Supabase"}</span>
            <span className="font-mono">
              {gateBadge ? gateBadge.label : activeShift ? "Shift Buka" : "Siap"}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Bar (PC & Mobile) */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-3 py-2.5 lg:px-5">
          <div className="flex items-center gap-2 lg:hidden">
            {canGoBack && onGoBack && (
              <button
                type="button"
                onClick={onGoBack}
                aria-label="Kembali"
                className="rounded-md border border-border bg-bg p-1.5 text-text hover:border-accent"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <img
              src={brand.logoUrl}
              alt={brand.appName}
              className="h-8 w-8 rounded-md border border-border object-contain"
            />
            <div>
              <div className="flex items-center gap-1.5 text-sm font-bold leading-tight text-text">
                <span>{brand.appName}</span>
                <span className="rounded-pill bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                  {ROLE_LABELS[currentUser?.role || "cashier"]}
                </span>
              </div>
              <div className="text-[11px] text-text-muted">{activeOutlet.name}</div>
            </div>
          </div>

          <div className="hidden items-center gap-2 lg:flex">
            <Store className="h-4 w-4 text-accent" />
            <span className="text-sm font-semibold text-text">
              {NAV_ITEMS.find((n) => n.id === screen)?.label}
            </span>
            {isDemoMode && (
              <span className="rounded-pill bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-warning">
                Mode Demo Lokal (Login Akun untuk Cloud Live)
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {gateBadge && (
              <span className={`rounded-pill px-2 py-0.5 text-[11px] font-bold ${gateBadge.cls}`}>
                {gateBadge.label}
              </span>
            )}
            {pendingUnlockCount > 0 && (
              <button
                type="button"
                onClick={() => onNavigate("employees")}
                className="rounded-pill bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-warning"
              >
                {pendingUnlockCount} Buka Fitur
              </button>
            )}
            {updateState.hasWebUpdate && (
              <button
                type="button"
                onClick={applyWebOtaUpdate}
                className="flex items-center gap-1.5 rounded-pill bg-accent px-3 py-1 text-xs font-semibold text-on-accent shadow-sm hover:opacity-90"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Update GitHub Tersedia</span>
              </button>
            )}

            {offlineQueueCount > 0 && (
              <button
                type="button"
                onClick={syncOfflineQueue}
                className="flex items-center gap-1.5 rounded-pill border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-warning"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Antrian Sync ({offlineQueueCount})</span>
              </button>
            )}

            <span
              className={`flex items-center gap-1 rounded-pill px-2.5 py-1 text-xs font-semibold ${
                isOnline ? "bg-emerald-50 text-success" : "bg-red-50 text-danger"
              }`}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isOnline ? "Online" : "Offline"}</span>
            </span>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md border border-border p-1.5 text-text lg:hidden"
              aria-label="Menu lainnya"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </header>

        {isDemoMode && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-warning lg:hidden">
            <span>Sedang di Mode Demo ({ROLE_LABELS[currentUser?.role || "cashier"]})</span>
            <button
              type="button"
              onClick={logout}
              className="shrink-0 rounded-md bg-accent px-2.5 py-1 text-[11px] font-bold text-on-accent"
            >
              Login Owner / Staf
            </button>
          </div>
        )}

        {/* Active Page */}
        <main className="min-h-0 flex-1 overflow-y-auto pb-16 lg:pb-0">{children}</main>
      </div>

      {/* Bottom Navigation (Android Phone / Tablet Portrait < 1024px) */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-border bg-surface py-1.5 lg:hidden">
        {visibleNavItems.filter((i) => i.mobilePrimary).map((item) => {
          const Icon = item.icon;
          const active = screen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex flex-1 flex-col items-center gap-0.5 py-1 text-[11px] font-medium ${
                active ? "text-accent" : "text-text-muted"
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-1 flex-col items-center gap-0.5 py-1 text-[11px] font-medium text-text-muted"
        >
          <CreditCard className="h-5 w-5" />
          <span>Menu</span>
        </button>
      </nav>

      {/* Mobile Full Menu Drawer */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-50 flex justify-end bg-black/40 lg:hidden"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              if (e.touches.length !== 1) return;
              drawerTouchRef.current = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY,
                active: true,
                locked: false,
                dragX: 0,
              };
            }}
            onTouchMove={(e) => {
              if (!drawerTouchRef.current.active || e.touches.length !== 1) return;
              const dx = e.touches[0].clientX - drawerTouchRef.current.x;
              const dy = Math.abs(e.touches[0].clientY - drawerTouchRef.current.y);
              if (!drawerTouchRef.current.locked) {
                if (dy > 14 && dy >= dx) {
                  drawerTouchRef.current.active = false;
                  return;
                }
                if (dx > 14 && dx > dy * 1.2) {
                  drawerTouchRef.current.locked = true;
                } else {
                  return;
                }
              }
              const clamped = Math.max(0, Math.min(280, dx));
              drawerTouchRef.current.dragX = clamped;
              setDrawerDragX(clamped);
            }}
            onTouchEnd={() => {
              const finalDragX = drawerTouchRef.current.dragX;
              drawerTouchRef.current.active = false;
              drawerTouchRef.current.locked = false;
              drawerTouchRef.current.dragX = 0;
              if (finalDragX !== 0) {
                setDrawerDragX(0);
              }
              if (finalDragX >= 55) {
                setMobileMenuOpen(false);
              }
            }}
            onTouchCancel={() => {
              const hadDrag = drawerTouchRef.current.dragX !== 0;
              drawerTouchRef.current.active = false;
              drawerTouchRef.current.locked = false;
              drawerTouchRef.current.dragX = 0;
              if (hadDrag) {
                setDrawerDragX(0);
              }
            }}
            style={{
              transform: drawerDragX > 0 ? `translateX(${drawerDragX}px)` : undefined,
              transition: drawerDragX === 0 ? "transform 160ms ease-out" : "none",
            }}
            className="flex h-full w-72 flex-col bg-surface p-4 shadow-pop"
          >
            <div className="mb-4 flex items-center justify-between border-b border-border pb-3">
              <div>
                <div className="font-bold text-text">{currentUser?.fullName || "Kasir"}</div>
                <div className="text-xs text-text-muted">{activeOutlet.name}</div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md p-1.5 text-text-muted hover:bg-bg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-3">
              <label className="mb-1 block text-xs font-medium text-text-muted">Pilih Outlet</label>
              <select
                value={activeOutlet.id}
                onChange={(e) => setActiveOutletId(e.target.value)}
                className="w-full rounded-md border border-border bg-bg px-3 py-2 text-sm"
              >
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 space-y-1 overflow-y-auto">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = screen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      if (!onMobileMenuChange) {
                        setInternalMenuOpen(false);
                      }
                    }}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium ${
                      active ? "bg-accent text-on-accent" : "text-text hover:bg-bg"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="flex-1 text-left">{item.label}</span>
                    {item.id === "employees" && pendingUnlockCount > 0 && (
                      <span className="rounded-pill bg-danger px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {pendingUnlockCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  lockOperatorScreen();
                }}
                className="flex items-center justify-center gap-1.5 rounded-md border border-border bg-bg py-2.5 text-xs font-semibold text-text"
              >
                <KeyRound className="h-4 w-4 text-accent" />
                <span>Ganti Kasir</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  logout();
                }}
                className="flex items-center justify-center gap-1.5 rounded-md border border-red-200 bg-red-50 py-2.5 text-xs font-semibold text-danger"
              >
                <LogOut className="h-4 w-4" />
                <span>Keluar Cloud</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toasts */}
      <div className="pointer-events-none fixed right-3 top-14 z-50 flex flex-col gap-2">
        {toasts.map((t) => {
          const colors =
            t.tone === "success"
              ? "border-emerald-300 bg-emerald-50 text-success"
              : t.tone === "warning"
                ? "border-amber-300 bg-amber-50 text-warning"
                : t.tone === "danger"
                  ? "border-red-300 bg-red-50 text-danger"
                  : "border-border bg-surface text-text";
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-center gap-3 rounded-md border px-3.5 py-2.5 text-sm font-medium shadow-pop ${colors}`}
            >
              <span>{t.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
