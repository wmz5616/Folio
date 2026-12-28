"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { triggerHaptic } from "@/hooks/useMobileGestures";
import {
  HomeIcon,
  ReelsIcon,
  MessengerIcon,
  SearchIcon,
} from "@/components/icons/InstagramIcons";
import { UserAvatar } from "@/components/common/UserAvatar";

/**
 * Floating Liquid Glass 5-Tab Bar matching latest Android Instagram tab order:
 * Home | Reels | Direct | Search/Explore | Profile
 */
export function IOSLiquidGlassNav() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    authLoading,
    unreadMessages,
    setActiveDrawer,
    t,
  } = useApp();

  const [minimized, setMinimized] = useState(false);
  const [pressingPill, setPressingPill] = useState(false);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [pendingTabIndex, setPendingTabIndex] = useState<number | null>(null);

  const pillRef = useRef<HTMLElement>(null);
  const lastScrollYRef = useRef(0);
  const scrollRafRef = useRef<number | null>(null);
  const scrubStartXRef = useRef<number | null>(null);
  const didScrubRef = useRef(false);

  const isHome = pathname === "/";
  const isReels = pathname.startsWith("/reels");
  const isDirect = pathname.startsWith("/direct");
  const isExplore = pathname.startsWith("/explore");
  const isProfile = Boolean(user && pathname === `/${user.username}`);
  const profileHref = user ? `/${user.username}` : authLoading ? "#" : "/login";

  const activeTabIndex = isHome
    ? 0
    : isReels
    ? 1
    : isDirect
    ? 2
    : isExplore
    ? 3
    : isProfile
    ? 4
    : -1;

  // Clear optimistic tab state on route change
  useEffect(() => {
    setPendingTabIndex(null);
  }, [pathname]);

  // Minimizing tab bar subtly on downward scroll, expanding on upward scroll
  useEffect(() => {
    if (isReels) {
      setMinimized(false);
      return;
    }
    lastScrollYRef.current = window.scrollY;
    const onScroll = () => {
      if (scrollRafRef.current !== null) return;
      scrollRafRef.current = window.requestAnimationFrame(() => {
        scrollRafRef.current = null;
        const y = window.scrollY;
        const delta = y - lastScrollYRef.current;
        if (y < 60) {
          setMinimized((prev) => (prev ? false : prev));
        } else if (delta > 14) {
          setMinimized((prev) => (prev ? prev : true));
        } else if (delta < -8) {
          setMinimized((prev) => (prev ? false : prev));
        }
        lastScrollYRef.current = y;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, [isReels]);

  const tabHrefs = ["/", "/reels", "/direct/inbox", "/explore", profileHref];
  const displayLensIndex =
    scrubIndex !== null
      ? scrubIndex
      : pendingTabIndex !== null
      ? pendingTabIndex
      : activeTabIndex;

  const computeSlotFromClientX = (clientX: number): number | null => {
    const el = pillRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const rel = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
    return Math.min(4, Math.floor((rel / rect.width) * 5));
  };

  const handlePillPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const el = pillRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    el.style.setProperty("--glass-x", `${xPct.toFixed(1)}%`);
    el.style.setProperty("--glass-y", `${yPct.toFixed(1)}%`);
    el.style.setProperty("--glass-glare-opacity", "1");

    if (pressingPill && scrubStartXRef.current !== null) {
      if (Math.abs(e.clientX - scrubStartXRef.current) > 10) {
        didScrubRef.current = true;
        const slot = computeSlotFromClientX(e.clientX);
        if (slot !== null && slot !== scrubIndex) {
          setScrubIndex(slot);
          triggerHaptic(6);
        }
      }
    }
  };

  const handlePillPointerLeave = () => {
    setPressingPill(false);
    setScrubIndex(null);
    scrubStartXRef.current = null;
    const el = pillRef.current;
    if (el) {
      el.style.setProperty("--glass-glare-opacity", "0");
    }
  };

  const iconToneClass = "text-[var(--ig-primary-text)]";

  const condensedClass = minimized
    ? "translate-y-[4px] scale-[0.95]"
    : "translate-y-0 scale-100";

  return (
    <>
      {/* Soft bottom scroll-edge fade beneath floating Liquid Glass */}
      <div
        aria-hidden="true"
        className="md:hidden pointer-events-none fixed inset-x-0 bottom-0 z-[39] ios-scroll-edge-bottom"
        style={{ height: "calc(84px + env(safe-area-inset-bottom, 0px))" }}
      />

      <div
        data-ios-liquid-glass="true"
        className="md:hidden fixed inset-x-0 z-40 pointer-events-none flex justify-center px-3.5"
        style={{
          bottom: "calc(10px + env(safe-area-inset-bottom, 0px))",
        }}
      >
        <div className="w-full max-w-[360px] flex items-center justify-center">
          {/* Single Centered 5-Tab Floating Liquid Glass Pill (Home | Reels | Direct | Search | Profile) */}
          <nav
            ref={pillRef}
            aria-label="Mobile navigation"
            onPointerMove={handlePillPointerMove}
            onPointerDown={(e) => {
              setPressingPill(true);
              setMinimized(false);
              scrubStartXRef.current = e.clientX;
              didScrubRef.current = false;
              handlePillPointerMove(e);
            }}
            onPointerUp={() => {
              const targetIdx = scrubIndex;
              const scrubbed = didScrubRef.current;
              setPressingPill(false);
              setScrubIndex(null);
              scrubStartXRef.current = null;
              if (scrubbed && targetIdx !== null) {
                const targetHref = tabHrefs[targetIdx];
                if (targetHref && targetHref !== "#") {
                  setPendingTabIndex(targetIdx);
                  setActiveDrawer(null);
                  router.push(targetHref);
                }
                setTimeout(() => {
                  didScrubRef.current = false;
                }, 80);
              }
            }}
            onClickCapture={(e) => {
              if (didScrubRef.current) {
                e.preventDefault();
                e.stopPropagation();
                didScrubRef.current = false;
              }
            }}
            onPointerCancel={handlePillPointerLeave}
            onPointerLeave={handlePillPointerLeave}
            className={`pointer-events-auto ios-liquid-glass-surface w-full h-[58px] rounded-full px-1.5 grid grid-cols-5 items-center overflow-hidden select-none touch-none ${
              pressingPill ? "translate-y-0 scale-[1.024]" : condensedClass
            }`}
          >
            {/* Gliding Liquid Glass Active Lens */}
            {displayLensIndex >= 0 && (
              <span
                aria-hidden="true"
                className="ios-liquid-glass-lens"
                style={{
                  width: "calc((100% - 12px) / 5)",
                  left: "6px",
                  transform: `translate3d(${displayLensIndex * 100}%, 0, 0) scale(${
                    pressingPill ? 1.08 : 1
                  })`,
                }}
              />
            )}

            <Link
              href="/"
              prefetch={true}
              aria-label={t.nav.home}
              onClick={() => {
                setPendingTabIndex(0);
                triggerHaptic(6);
                setActiveDrawer(null);
              }}
              className={`relative z-10 h-full flex items-center justify-center ${iconToneClass} active:scale-90 transition-transform duration-150`}
            >
              <HomeIcon size={24} active={displayLensIndex === 0} />
            </Link>

            <Link
              href="/reels"
              prefetch={true}
              aria-label={t.nav.reels}
              onClick={() => {
                setPendingTabIndex(1);
                triggerHaptic(6);
                setActiveDrawer(null);
              }}
              className={`relative z-10 h-full flex items-center justify-center ${iconToneClass} active:scale-90 transition-transform duration-150`}
            >
              <ReelsIcon size={24} active={displayLensIndex === 1} />
            </Link>

            <Link
              href="/direct/inbox"
              prefetch={true}
              aria-label={t.nav.messages}
              onClick={() => {
                setPendingTabIndex(2);
                triggerHaptic(6);
                setActiveDrawer(null);
              }}
              className={`relative z-10 h-full flex items-center justify-center ${iconToneClass} active:scale-90 transition-transform duration-150`}
            >
              <span className="relative flex items-center justify-center">
                <MessengerIcon size={24} active={displayLensIndex === 2} />
                {unreadMessages > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[var(--ig-badge-red)] text-white text-[10px] font-bold flex items-center justify-center leading-none shadow-sm">
                    {unreadMessages > 9 ? "9+" : unreadMessages}
                  </span>
                )}
              </span>
            </Link>

            <Link
              href="/explore"
              prefetch={true}
              aria-label={t.nav.search}
              onClick={() => {
                setPendingTabIndex(3);
                triggerHaptic(6);
                setActiveDrawer(null);
              }}
              className={`relative z-10 h-full flex items-center justify-center ${iconToneClass} active:scale-90 transition-transform duration-150`}
            >
              <SearchIcon size={24} active={displayLensIndex === 3} />
            </Link>

            <Link
              href={profileHref}
              prefetch={true}
              aria-label={t.nav.profile}
              onClick={(e) => {
                if (profileHref === "#") {
                  e.preventDefault();
                  return;
                }
                setPendingTabIndex(4);
                triggerHaptic(6);
                setActiveDrawer(null);
              }}
              className="relative z-10 h-full flex items-center justify-center active:scale-90 transition-transform duration-150"
            >
              <span className="rounded-full flex items-center justify-center">
                <UserAvatar
                  src={user?.avatarUrl || ""}
                  alt={user?.username || t.nav.profile}
                  size={24}
                />
              </span>
            </Link>
          </nav>
        </div>
      </div>
    </>
  );
}
