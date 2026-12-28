"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { useEdgeSwipeBack } from "@/hooks/useMobileGestures";
import { Sidebar } from "./Sidebar";
import { NotificationsDrawer } from "./NotificationsDrawer";
import { MobileNav } from "./MobileNav";
import { FloatingMessagesPill } from "./FloatingMessagesPill";
import { CreatePostModal } from "@/components/create/CreatePostModal";
import { PostDetailModal } from "@/components/post/PostDetailModal";
import { SharePostModal } from "@/components/post/SharePostModal";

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

  const isRailDocked =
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
      <NotificationsDrawer />
      <MobileNav />

      <main
        className={`min-h-[100dvh] ${mobilePaddingClass} md:pt-0 md:pb-0 ${
          isRailDocked ? "md:ml-[72px]" : ""
        }`}
      >
        {children}
      </main>

      <FloatingMessagesPill />
      <CreatePostModal />
      <PostDetailModal postId={activePostModalId} onClose={closePostModal} />
      <SharePostModal post={sharePostTarget} onClose={closeShareModal} />
    </div>
  );
}
