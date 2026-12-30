"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { useEdgeSwipeBack } from "@/hooks/useMobileGestures";
import { Sidebar } from "./Sidebar";
import { SearchDrawer } from "./SearchDrawer";
import { NotificationsDrawer } from "./NotificationsDrawer";
import { MobileNav } from "./MobileNav";
import { RouteTransitionWrapper } from "./RouteTransitionWrapper";
import { FloatingMessagesPill } from "./FloatingMessagesPill";
import { CreatePostModal } from "@/components/create/CreatePostModal";
import { PostDetailModal } from "@/components/post/PostDetailModal";
import { SharePostModal } from "@/components/post/SharePostModal";
import { IncomingCallManager } from "@/components/direct/IncomingCallManager";

interface CapacitorListenerHandle {
  remove?: () => Promise<void> | void;
}

interface CapacitorAppPlugin {
  addListener?: (
    eventName: "backButton",
    listenerFunc: (data: { canGoBack: boolean }) => void
  ) => Promise<CapacitorListenerHandle> | CapacitorListenerHandle;
  exitApp?: () => Promise<void> | void;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    refreshMe,
    isIOS,
    activeDrawer,
    setActiveDrawer,
    createModalOpen,
    closeCreateModal,
    activePostModalId,
    closePostModal,
    sharePostTarget,
    closeShareModal,
  } = useApp();

  const [timeLimitReached, setTimeLimitReached] = useState(false);
  const [timeLimitDismissed, setTimeLimitDismissed] = useState(false);
  const [sleepBannerDismissed, setSleepBannerDismissed] = useState(false);

  const userSettings = user?.settingsJson || {};
  const reduceMotion = Boolean(userSettings.reduceMotion);
  const sleepModeEnabled = Boolean(userSettings.sleepModeEnabled);
  const dailyTimeLimitMin =
    typeof userSettings.dailyTimeLimitMin === "number"
      ? userSettings.dailyTimeLimitMin
      : 0;

  // Enforce reduceMotion setting globally on <html>
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (reduceMotion) {
      document.documentElement.dataset.reduceMotion = "true";
    } else {
      delete document.documentElement.dataset.reduceMotion;
    }
  }, [reduceMotion]);

  // Enforce dailyTimeLimitMin: track active usage minutes per calendar day
  useEffect(() => {
    if (!user || dailyTimeLimitMin <= 0 || timeLimitDismissed) {
      setTimeLimitReached(false);
      return;
    }
    const todayKey = () => {
      const d = new Date();
      return `folio-usage-${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    };
    const readMinutes = () => {
      try {
        return Number(window.localStorage.getItem(todayKey()) || "0") || 0;
      } catch {
        return 0;
      }
    };
    if (readMinutes() >= dailyTimeLimitMin) {
      setTimeLimitReached(true);
    }
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const next = readMinutes() + 1;
      try {
        window.localStorage.setItem(todayKey(), String(next));
      } catch {
        // ignore storage quota
      }
      if (next >= dailyTimeLimitMin) {
        setTimeLimitReached(true);
      }
    }, 60_000);
    return () => clearInterval(timer);
  }, [user, dailyTimeLimitMin, timeLimitDismissed]);

  const isRailDocked =
    Boolean(activeDrawer) ||
    pathname.startsWith("/direct") ||
    pathname.startsWith("/accounts") ||
    pathname.startsWith("/language") ||
    pathname.startsWith("/settings");

  const isHome = pathname === "/";
  const isDirect = pathname.startsWith("/direct");
  const isReels = pathname.startsWith("/reels");

  // Left-edge swipe-right to go back on secondary mobile routes
  const isSecondaryRoute = !isHome && !isReels && pathname !== "/explore";
  useEdgeSwipeBack(
    isSecondaryRoute && !activePostModalId && !createModalOpen && !sharePostTarget && !activeDrawer,
    () => router.back()
  );

  // Intercept Android hardware back button & system swipe-back inside Capacitor APK
  useEffect(() => {
    const capWindow = window as unknown as {
      Capacitor?: { Plugins?: { App?: CapacitorAppPlugin } };
    };
    const appPlugin = capWindow.Capacitor?.Plugins?.App;
    if (!appPlugin || typeof appPlugin.addListener !== "function") return;

    let cancelled = false;
    let handle: CapacitorListenerHandle | null = null;
    try {
      const result = appPlugin.addListener("backButton", () => {
        if (sharePostTarget) {
          closeShareModal();
        } else if (activePostModalId) {
          closePostModal();
        } else if (createModalOpen) {
          closeCreateModal();
        } else if (activeDrawer) {
          setActiveDrawer(null);
        } else if (pathname !== "/") {
          router.back();
        } else {
          Promise.resolve(appPlugin.exitApp?.()).catch(() => {});
        }
      });

      Promise.resolve(result)
        .then((h) => {
          if (cancelled) {
            Promise.resolve(h?.remove?.()).catch(() => {});
          } else {
            handle = h ?? null;
          }
        })
        .catch(() => {});
    } catch {
      // Ignore native bridge mismatch
    }

    return () => {
      cancelled = true;
      try {
        Promise.resolve(handle?.remove?.()).catch(() => {});
      } catch {
        // Ignore cleanup error
      }
    };
  }, [
    sharePostTarget,
    closeShareModal,
    activePostModalId,
    closePostModal,
    createModalOpen,
    closeCreateModal,
    activeDrawer,
    setActiveDrawer,
    pathname,
    router,
  ]);

  // Unified Safe-Area Mobile spacing (works on both iOS & Android punch-hole/gesture bars)
  const mobilePaddingClass = isDirect || isReels
    ? "pt-0 pb-0"
    : isIOS
    ? isHome
      ? "pt-[calc(44px+env(safe-area-inset-top,0px))] pb-[calc(92px+env(safe-area-inset-bottom,0px))]"
      : "pt-0 pb-[calc(92px+env(safe-area-inset-bottom,0px))]"
    : isHome
    ? "pt-[calc(44px+env(safe-area-inset-top,0px))] pb-[calc(49px+env(safe-area-inset-bottom,0px))]"
    : "pt-0 pb-[calc(49px+env(safe-area-inset-bottom,0px))]";

  return (
    <div className="min-h-[100dvh] bg-[var(--ig-primary-bg)] text-[var(--ig-primary-text)]">
      <Sidebar />
      <SearchDrawer />
      <NotificationsDrawer />
      <MobileNav />

      <main
        className={`min-h-[100dvh] ${mobilePaddingClass} md:pt-0 md:pb-0 md:ml-[72px] ${
          isRailDocked ? "" : "xl:ml-[244px]"
        } md:transition-[margin-left] md:duration-200`}
      >
        {sleepModeEnabled && !sleepBannerDismissed && (
          <div className="sticky top-0 z-30 flex items-center justify-between gap-3 px-4 py-2 bg-[#1c222b] text-white text-[12px] border-b border-white/10">
            <span className="truncate">
              🌙 睡眠模式已开启 · 实时推送通知已静音
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  await fetch("/api/users/me", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      settingsJson: { ...userSettings, sleepModeEnabled: false },
                    }),
                  }).catch(() => {});
                  await refreshMe();
                }}
                className="font-semibold text-[#60a5fa] hover:underline"
              >
                关闭
              </button>
              <button
                type="button"
                onClick={() => setSleepBannerDismissed(true)}
                className="text-white/60 hover:text-white"
              >
                ×
              </button>
            </div>
          </div>
        )}
        <RouteTransitionWrapper>{children}</RouteTransitionWrapper>
      </main>

      {timeLimitReached && !timeLimitDismissed && (
        <div className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-[360px] rounded-[18px] bg-[var(--ig-elevated-bg)] border border-[var(--ig-separator)] p-6 text-center space-y-4 shadow-2xl">
            <div className="text-[32px]">⏳</div>
            <h3 className="text-[18px] font-bold">已达到今日时间限制</h3>
            <p className="text-[14px] text-[var(--ig-secondary-text)] leading-[20px]">
              你今天在 Folio 已使用满 {dailyTimeLimitMin} 分钟，休息一下吧。
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <Link
                href="/accounts/edit?section=time_management"
                onClick={() => setTimeLimitDismissed(true)}
                className="h-[40px] rounded-[10px] bg-[var(--ig-primary-button)] text-white text-[14px] font-semibold flex items-center justify-center"
              >
                管理每日限额
              </Link>
              <button
                type="button"
                onClick={() => setTimeLimitDismissed(true)}
                className="h-[40px] rounded-[10px] bg-[var(--ig-secondary-bg)] text-[var(--ig-primary-text)] text-[14px] font-semibold"
              >
                今日忽略提醒
              </button>
            </div>
          </div>
        </div>
      )}

      <FloatingMessagesPill />
      <CreatePostModal />
      <PostDetailModal postId={activePostModalId} onClose={closePostModal} />
      <SharePostModal post={sharePostTarget} onClose={closeShareModal} />
      <IncomingCallManager />
    </div>
  );
}
