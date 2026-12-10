import { useCallback, useRef, useState, type TouchEvent } from "react";
import type { AppScreen } from "../types/pos";

export function pushScreenHistory(
  historyStack: AppScreen[],
  nextScreen: AppScreen,
): AppScreen[] {
  if (historyStack[historyStack.length - 1] === nextScreen) {
    return historyStack;
  }
  return [...historyStack.slice(-19), nextScreen];
}

export function popScreenHistory(historyStack: AppScreen[]): {
  nextStack: AppScreen[];
  targetScreen: AppScreen | null;
} {
  if (historyStack.length <= 1) {
    return { nextStack: historyStack, targetScreen: null };
  }
  const nextStack = historyStack.slice(0, -1);
  return {
    nextStack,
    targetScreen: nextStack[nextStack.length - 1] || null,
  };
}

export interface DrawerNavigationPlan {
  nextStack: AppScreen[];
  nextMenuOpen: boolean;
  historyAction: "none" | "push_screen" | "replace_drawer_with_screen" | "pop_drawer";
}

/** Hitung transisi stack halaman dan browser history saat memilih menu (termasuk ketika drawer terbuka). */
export function resolveDrawerMenuNavigate(params: {
  historyStack: AppScreen[];
  nextScreen: AppScreen;
  menuOpen: boolean;
  historyOverlayIsDrawer: boolean;
}): DrawerNavigationPlan {
  const { historyStack, nextScreen, menuOpen, historyOverlayIsDrawer } = params;
  const currentScreen = historyStack[historyStack.length - 1] || "pos";
  if (nextScreen === currentScreen) {
    return {
      nextStack: historyStack,
      nextMenuOpen: false,
      historyAction: menuOpen && historyOverlayIsDrawer ? "pop_drawer" : "none",
    };
  }
  return {
    nextStack: pushScreenHistory(historyStack, nextScreen),
    nextMenuOpen: false,
    historyAction:
      menuOpen && historyOverlayIsDrawer ? "replace_drawer_with_screen" : "push_screen",
  };
}

interface SwipeBackOptions {
  enabled: boolean;
  edgeThresholdPx?: number;
  triggerDistancePx?: number;
  onSwipeBack: () => void;
}

export function useSwipeBack({
  enabled,
  edgeThresholdPx = 44,
  triggerDistancePx = 76,
  onSwipeBack,
}: SwipeBackOptions) {
  const startRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const pullPxRef = useRef(0);
  const [pullPx, setPullPx] = useState(0);

  const onTouchStart = useCallback(
    (e: TouchEvent) => {
      if (!enabled || e.touches.length !== 1) {
        startRef.current.active = false;
        return;
      }
      const touch = e.touches[0];
      // Hanya aktif jika sentuhan dimulai dari tepi kiri layar agar tidak bentrok dengan scroll tabel/kategori
      if (touch.clientX > edgeThresholdPx) {
        startRef.current.active = false;
        return;
      }
      startRef.current = { x: touch.clientX, y: touch.clientY, active: true };
      pullPxRef.current = 0;
      setPullPx(0);
    },
    [enabled, edgeThresholdPx],
  );

  const onTouchMove = useCallback((e: TouchEvent) => {
    if (!startRef.current.active || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - startRef.current.x;
    const dy = Math.abs(touch.clientY - startRef.current.y);

    if (dy > 48 && dx < 32) {
      startRef.current.active = false;
      pullPxRef.current = 0;
      setPullPx(0);
      return;
    }

    if (dx > 10) {
      const clamped = Math.min(120, dx);
      pullPxRef.current = clamped;
      setPullPx(clamped);
    } else if (pullPxRef.current !== 0) {
      pullPxRef.current = 0;
      setPullPx(0);
    }
  }, []);

  const onTouchEnd = useCallback(() => {
    if (!startRef.current.active) {
      if (pullPxRef.current !== 0) {
        pullPxRef.current = 0;
        setPullPx(0);
      }
      return;
    }
    const triggered = pullPxRef.current >= triggerDistancePx;
    startRef.current.active = false;
    pullPxRef.current = 0;
    setPullPx(0);
    if (triggered) {
      onSwipeBack();
    }
  }, [triggerDistancePx, onSwipeBack]);

  const onTouchCancel = useCallback(() => {
    startRef.current.active = false;
    pullPxRef.current = 0;
    setPullPx(0);
  }, []);

  return {
    pullPx,
    swipeReady: pullPx >= triggerDistancePx,
    touchHandlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel,
    },
  };
}
