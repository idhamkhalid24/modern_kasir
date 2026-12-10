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
      setPullPx(0);
      return;
    }

    if (dx > 10) {
      setPullPx(Math.min(120, dx));
    } else {
      setPullPx(0);
    }
  }, []);

  const onTouchEnd = useCallback(() => {
    if (!startRef.current.active) {
      setPullPx(0);
      return;
    }
    const triggered = pullPx >= triggerDistancePx;
    startRef.current.active = false;
    setPullPx(0);
    if (triggered) {
      onSwipeBack();
    }
  }, [pullPx, triggerDistancePx, onSwipeBack]);

  const onTouchCancel = useCallback(() => {
    startRef.current.active = false;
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
