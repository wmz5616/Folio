"use client";

import { useEffect, useRef, useState, useCallback } from "react";

/**
 * Lightweight haptic vibration for mobile interactions (Android WebView & mobile browsers).
 */
export function triggerHaptic(durationMs = 12): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(durationMs);
    } catch {
      // ignore unsupported environments
    }
  }
}

/**
 * Mobile pull-to-refresh gesture for scrollable top-level feeds.
 */
export function usePullToRefresh(onRefresh: () => Promise<void> | void) {
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startYRef = useRef<number | null>(null);
  const pullingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const pendingDistanceRef = useRef(0);
  const currentDistanceRef = useRef(0);

  const THRESHOLD = 56;
  const MAX_PULL = 110;

  const getScrollTop = () =>
    typeof window !== "undefined"
      ? window.scrollY || document.documentElement.scrollTop || 0
      : 0;

  const cancelScheduledUpdate = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const schedulePullDistance = useCallback((distance: number) => {
    pendingDistanceRef.current = distance;
    currentDistanceRef.current = distance;
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      setPullDistance(pendingDistanceRef.current);
    });
  }, []);

  const setPullDistanceImmediate = useCallback(
    (distance: number) => {
      cancelScheduledUpdate();
      pendingDistanceRef.current = distance;
      currentDistanceRef.current = distance;
      setPullDistance(distance);
    },
    [cancelScheduledUpdate]
  );

  useEffect(() => {
    return () => {
      cancelScheduledUpdate();
    };
  }, [cancelScheduledUpdate]);

  const onTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (refreshing || getScrollTop() > 4) return;
      startYRef.current = e.touches[0].clientY;
      pullingRef.current = true;
    },
    [refreshing]
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (!pullingRef.current || startYRef.current === null) return;
      const dy = e.touches[0].clientY - startYRef.current;
      if (dy <= 0) {
        if (currentDistanceRef.current !== 0) {
          schedulePullDistance(0);
        }
        return;
      }
      if (getScrollTop() > 4) {
        pullingRef.current = false;
        setPullDistanceImmediate(0);
        return;
      }
      // Rubber-band resistance, throttled via rAF for smooth 60fps WebView scrolling
      const damped = Math.min(MAX_PULL, dy * 0.48);
      schedulePullDistance(damped);
    },
    [schedulePullDistance, setPullDistanceImmediate]
  );

  const onTouchEnd = useCallback(async () => {
    if (!pullingRef.current) return;
    pullingRef.current = false;
    startYRef.current = null;

    const releaseDistance = currentDistanceRef.current;
    cancelScheduledUpdate();

    if (releaseDistance >= THRESHOLD) {
      triggerHaptic(15);
      setRefreshing(true);
      setPullDistanceImmediate(48);
      try {
        await onRefresh();
      } finally {
        setRefreshing(false);
        setPullDistanceImmediate(0);
      }
    } else {
      setPullDistanceImmediate(0);
    }
  }, [onRefresh, cancelScheduledUpdate, setPullDistanceImmediate]);

  return {
    pullDistance,
    refreshing,
    ready: pullDistance >= THRESHOLD,
    pullHandlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel: onTouchEnd,
    },
  };
}

/**
 * Swipe-down-to-dismiss gesture for mobile bottom sheets and full-screen overlays.
 */
export function useSwipeDownDismiss(onDismiss: () => void, enabled = true) {
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startRef = useRef<{ x: number; y: number } | null>(null);

  const onTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (!enabled) return;
      startRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
      };
      setDragging(true);
    },
    [enabled]
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (!enabled || !startRef.current) return;
      const dx = e.touches[0].clientX - startRef.current.x;
      const dy = e.touches[0].clientY - startRef.current.y;
      if (dy > 0 && Math.abs(dy) > Math.abs(dx)) {
        setDragY(Math.min(260, dy));
      }
    },
    [enabled]
  );

  const onTouchEnd = useCallback(() => {
    if (!startRef.current) return;
    startRef.current = null;
    setDragging(false);
    if (dragY > 95) {
      triggerHaptic(10);
      setDragY(0);
      onDismiss();
    } else {
      setDragY(0);
    }
  }, [dragY, onDismiss]);

  return {
    dragY,
    dragging,
    swipeHandlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel: onTouchEnd,
    },
  };
}

/**
 * Left-edge swipe-right gesture to navigate back on secondary mobile pages.
 */
export function useEdgeSwipeBack(enabled: boolean, onBack: () => void) {
  useEffect(() => {
    if (!enabled) return;

    let startX = 0;
    let startY = 0;
    let tracking = false;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      if (touch.clientX <= 28) {
        startX = touch.clientX;
        startY = touch.clientY;
        tracking = true;
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!tracking || e.changedTouches.length !== 1) return;
      tracking = false;
      const touch = e.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = Math.abs(touch.clientY - startY);
      if (dx > 75 && dy < 55) {
        triggerHaptic(10);
        onBack();
      }
    };

    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchend", handleTouchEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchend", handleTouchEnd);
    };
  }, [enabled, onBack]);
}
