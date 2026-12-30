"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import {
  InstagramWordmark,
  HomeIcon,
  ReelsIcon,
  CreateIcon,
  CreatePostGridIcon,
  CreateStoryDashedIcon,
  MessengerIcon,
  HeartIcon,
  SearchIcon,
} from "@/components/icons/InstagramIcons";
import { UserAvatar } from "@/components/common/UserAvatar";
import { IOSLiquidGlassNav } from "@/components/ios/IOSLiquidGlassNav";
import { triggerHaptic } from "@/hooks/useMobileGestures";

function CreateLiveIcon({ size = 22, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height={size}
      width={size}
      viewBox="0 0 24 24"
      className={className}
    >
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
      <path
        d="M8.46 15.54a5 5 0 0 1 0-7.08M15.54 8.46a5 5 0 0 1 0 7.08"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M5.64 18.36a9 9 0 0 1 0-12.72M18.36 5.64a9 9 0 0 1 0 12.72"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MobileNav() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    authLoading,
    isIOS,
    unreadNotifications,
    unreadMessages,
    setActiveDrawer,
    openCreateModal,
    t,
  } = useApp();

  const isHome = pathname === "/";
  const isDirect = pathname.startsWith("/direct");
  const isExplore = pathname.startsWith("/explore");
  const isReels = pathname.startsWith("/reels");
  const isProfile = Boolean(user && pathname === `/${user.username}`);
  const profileHref = user ? `/${user.username}` : authLoading ? "#" : "/login";
  const [createSheetOpen, setCreateSheetOpen] = useState(false);

  useEffect(() => {
    setCreateSheetOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!createSheetOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCreateSheetOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [createSheetOpen]);

  const handleSelectCreateMode = (mode: "post" | "reel" | "story" | "live") => {
    triggerHaptic(8);
    setCreateSheetOpen(false);
    setActiveDrawer(null);
    openCreateModal(mode);
  };

  const createOptions: Array<{
    mode: "post" | "reel" | "story" | "live";
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      mode: "post",
      label: t.createModal.postShort,
      icon: <CreatePostGridIcon size={22} />,
    },
    {
      mode: "reel",
      label: t.nav.reels,
      icon: <ReelsIcon size={22} />,
    },
    {
      mode: "story",
      label: t.createModal.storyShort,
      icon: <CreateStoryDashedIcon size={22} />,
    },
    {
      mode: "live",
      label: t.createModal.liveShort,
      icon: <CreateLiveIcon size={22} />,
    },
  ];

  return (
    <>
      {isHome && (
        <header
          className={`md:hidden fixed top-0 left-0 right-0 z-30 px-4 safe-pt flex items-center justify-between ${
            isIOS
              ? "ios-liquid-glass-header min-h-[44px] border-b border-[var(--ig-separator)]/35"
              : "min-h-[44px] bg-[var(--ig-primary-bg)] border-b border-[var(--ig-separator)]/40"
          }`}
        >
          <div className="h-[44px] w-full flex items-center justify-between">
            <button
              type="button"
              aria-label={t.nav.create}
              aria-expanded={createSheetOpen}
              aria-haspopup="menu"
              onClick={() => {
                if (!user) {
                  router.push("/login");
                  return;
                }
                triggerHaptic(8);
                setActiveDrawer(null);
                setCreateSheetOpen(true);
              }}
              className="w-8 h-8 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
            >
              <CreateIcon size={24} />
            </button>

            <Link
              href="/"
              onClick={() => setActiveDrawer(null)}
              className="flex items-center justify-center"
              aria-label="Folio"
            >
              <InstagramWordmark height={29} />
            </Link>

            <div className="flex items-center gap-2">
              <Link
                href="/notifications"
                aria-label={t.nav.notifications}
                onClick={() => setActiveDrawer(null)}
                className="relative w-8 h-8 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
              >
                <HeartIcon size={24} />
                {unreadNotifications > 0 && (
                  <span className="absolute top-1 right-0.5 w-2 h-2 rounded-full bg-[var(--ig-badge-red)] ring-2 ring-[var(--ig-primary-bg)]" />
                )}
              </Link>
              <Link
                href="/direct/inbox"
                aria-label={t.nav.messages}
                onClick={() => setActiveDrawer(null)}
                className="relative w-8 h-8 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
              >
                <MessengerIcon size={23} active={isDirect} />
                {unreadMessages > 0 && (
                  <span className="absolute -top-0.5 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[var(--ig-badge-red)] text-white text-[10px] font-bold flex items-center justify-center leading-none border border-[var(--ig-primary-bg)]">
                    {unreadMessages > 9 ? "9+" : unreadMessages}
                  </span>
                )}
              </Link>
            </div>
          </div>
        </header>
      )}

      {createSheetOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={t.createModal.createMenuTitle}
        >
          <div
            className="absolute inset-0 bg-black/55 ig-backdrop-in"
            onClick={() => setCreateSheetOpen(false)}
          />
          <div
            className="relative z-10 w-full rounded-t-[20px] bg-[var(--ig-menu-bg)] border-t border-[var(--ig-elevated-separator)]/70 ig-sheet-up safe-pb overflow-hidden"
            style={{ boxShadow: "0 -8px 32px rgba(0, 0, 0, 0.28)" }}
          >
            <div className="flex justify-center pt-2.5 pb-1">
              <span className="w-9 h-1 rounded-full bg-[var(--ig-secondary-text)]/35" />
            </div>
            <div className="px-4 py-2.5 text-center border-b border-[var(--ig-elevated-separator)]">
              <span className="text-[16px] leading-[20px] font-bold text-[var(--ig-primary-text)]">
                {t.createModal.createMenuTitle}
              </span>
            </div>
            <div className="py-1.5 px-2" role="menu">
              {createOptions.map((item, idx) => (
                <button
                  key={item.mode}
                  type="button"
                  role="menuitem"
                  onClick={() => handleSelectCreateMode(item.mode)}
                  className={`flex items-center justify-between w-full h-[54px] px-4 rounded-[12px] text-[16px] leading-[20px] font-normal text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] active:bg-[var(--ig-active-bg)] transition-colors ${
                    idx < createOptions.length - 1
                      ? "border-b border-[var(--ig-elevated-separator)]/45 rounded-b-none"
                      : ""
                  }`}
                >
                  <span>{item.label}</span>
                  <span className="shrink-0 text-[var(--ig-primary-text)]">
                    {item.icon}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {!isDirect &&
        (isIOS ? (
          <IOSLiquidGlassNav
            onOpenCreate={() => {
              if (!user) {
                router.push("/login");
                return;
              }
              triggerHaptic(8);
              setActiveDrawer(null);
              setCreateSheetOpen(true);
            }}
          />
        ) : (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden fixed bottom-0 left-0 right-0 min-h-[49px] safe-pb z-40 bg-[var(--ig-primary-bg)] border-t border-[var(--ig-separator)] flex items-center justify-around"
          >
            <Link
              href="/"
              aria-label={t.nav.home}
              onClick={() => setActiveDrawer(null)}
              className="w-12 h-12 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
            >
              <HomeIcon size={24} active={isHome} />
            </Link>

            <Link
              href="/explore"
              aria-label={t.nav.search}
              onClick={() => setActiveDrawer(null)}
              className="w-12 h-12 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
            >
              <SearchIcon size={24} active={isExplore} />
            </Link>

            <button
              type="button"
              aria-label={t.nav.create}
              onClick={() => {
                if (!user) {
                  router.push("/login");
                  return;
                }
                triggerHaptic(8);
                setActiveDrawer(null);
                setCreateSheetOpen(true);
              }}
              className="w-12 h-12 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
            >
              <CreateIcon size={24} />
            </button>

            <Link
              href="/reels"
              aria-label={t.nav.reels}
              onClick={() => setActiveDrawer(null)}
              className="w-12 h-12 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
            >
              <ReelsIcon size={24} active={isReels} />
            </Link>

            <Link
              href={profileHref}
              aria-label={t.nav.profile}
              onClick={(e) => {
                if (profileHref === "#") e.preventDefault();
                setActiveDrawer(null);
              }}
              className="w-12 h-12 flex items-center justify-center active:opacity-60"
            >
              <span
                className={`rounded-full flex items-center justify-center p-[1px] ${
                  isProfile ? "ring-2 ring-[var(--ig-primary-text)]" : ""
                }`}
              >
                <UserAvatar
                  src={user?.avatarUrl || ""}
                  alt={user?.username || t.nav.profile}
                  size={24}
                />
              </span>
            </Link>
          </nav>
        ))}
    </>
  );
}
