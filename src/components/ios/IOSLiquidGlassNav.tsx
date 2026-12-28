"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { triggerHaptic } from "@/hooks/useMobileGestures";
import {
  HomeIcon,
  ReelsIcon,
  CreateIcon,
  CreatePostGridIcon,
  CreateStoryDashedIcon,
  MessengerIcon,
  SearchIcon,
} from "@/components/icons/InstagramIcons";
import { UserAvatar } from "@/components/common/UserAvatar";

/**
 * Apple iOS 26 Liquid Glass Floating Tab Bar & Detached Action Orb for iPhone / iOS.
 * Follows Apple Liquid Glass HIG:
 * - Floating glass navigation layer above scrollable content (content peeks behind glass)
 * - Gliding active Liquid Glass lens capsule with spring easing
 * - Touch/pointer-tracked specular rim glare & elastic press lensing
 * - Scroll-aware subtle condensation on downward scroll, instant expansion on upward scroll
 * - Detached circular Liquid Glass Create (+) orb with Liquid Glass popover
 */
export function IOSLiquidGlassNav() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    authLoading,
    unreadMessages,
    setActiveDrawer,
    openCreateModal,
    t,
  } = useApp();

  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [pressingPill, setPressingPill] = useState(false);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [pendingTabIndex, setPendingTabIndex] = useState<number | null>(null);

  const pillRef = useRef<HTMLElement>(null);
  const createRef = useRef<HTMLDivElement>(null);
  const lastScrollYRef = useRef(0);
  const scrollRafRef = useRef<number | null>(null);
  const scrubStartXRef = useRef<number | null>(null);
  const didScrubRef = useRef(false);

  const isHome = pathname === "/";
  const isExplore = pathname.startsWith("/explore");
  const isReels = pathname.startsWith("/reels");
  const isDirect = pathname.startsWith("/direct");
  const isProfile = Boolean(user && pathname === `/${user.username}`);
  const profileHref = user ? `/${user.username}` : authLoading ? "#" : "/login";

  const activeTabIndex = isHome
    ? 0
    : isExplore
    ? 1
    : isReels
    ? 2
    : isDirect
    ? 3
    : isProfile
    ? 4
    : -1;

  // Close Create Liquid Glass popover & clear optimistic tab state on route change
  useEffect(() => {
    setCreateMenuOpen(false);
    setPendingTabIndex(null);
  }, [pathname]);

  useEffect(() => {
    if (!createMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (createRef.current && !createRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCreateMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [createMenuOpen]);

  // Apple HIG: Minimizing tab bar subtly on downward scroll, expanding on upward scroll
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
        } else if (delta > 14 && !createMenuOpen) {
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
  }, [isReels, createMenuOpen]);

  const tabHrefs = ["/", "/explore", "/reels", "/direct/inbox", profileHref];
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

  const handleSelectCreate = (mode: "post" | "story") => {
    setCreateMenuOpen(false);
    if (!user) {
      router.push("/login");
      return;
    }
    setActiveDrawer(null);
    openCreateModal(mode);
  };

  const iconToneClass = "text-[var(--ig-primary-text)]";

  const condensedClass = minimized
    ? "translate-y-[4px] scale-[0.95]"
    : "translate-y-0 scale-100";

  return (
    <>
      {/* Apple HIG Materials: Soft bottom scroll-edge fade beneath floating Liquid Glass */}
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
      <div className="w-full max-w-[404px] flex items-center justify-center gap-2.5">
        {/* Main Floating Liquid Glass Tab Bar Pill (5 Navigation Slots + Gliding Active Lens) */}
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
          className={`pointer-events-auto ios-liquid-glass-surface flex-1 h-[58px] rounded-full px-1.5 grid grid-cols-5 items-center overflow-hidden select-none touch-none ${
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
            href="/explore"
            prefetch={true}
            aria-label={t.nav.search}
            onClick={() => {
              setPendingTabIndex(1);
              triggerHaptic(6);
              setActiveDrawer(null);
            }}
            className={`relative z-10 h-full flex items-center justify-center ${iconToneClass} active:scale-90 transition-transform duration-150`}
          >
            <SearchIcon size={24} active={displayLensIndex === 1} />
          </Link>

          <Link
            href="/reels"
            prefetch={true}
            aria-label={t.nav.reels}
            onClick={() => {
              setPendingTabIndex(2);
              triggerHaptic(6);
              setActiveDrawer(null);
            }}
            className={`relative z-10 h-full flex items-center justify-center ${iconToneClass} active:scale-90 transition-transform duration-150`}
          >
            <ReelsIcon size={24} active={displayLensIndex === 2} />
          </Link>

          <Link
            href="/direct/inbox"
            prefetch={true}
            aria-label={t.nav.messages}
            onClick={() => {
              setPendingTabIndex(3);
              triggerHaptic(6);
              setActiveDrawer(null);
            }}
            className={`relative z-10 h-full flex items-center justify-center ${iconToneClass} active:scale-90 transition-transform duration-150`}
          >
            <span className="relative flex items-center justify-center">
              <MessengerIcon size={24} active={displayLensIndex === 3} />
              {unreadMessages > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[var(--ig-badge-red)] text-white text-[10px] font-bold flex items-center justify-center leading-none shadow-sm">
                  {unreadMessages > 9 ? "9+" : unreadMessages}
                </span>
              )}
            </span>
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

        {/* Detached Circular Liquid Glass Create (+) Orb — iOS 26 HIG Signature */}
        <div ref={createRef} className="relative w-[58px] h-[58px] pointer-events-auto shrink-0">
          {createMenuOpen && (
            <div
              role="menu"
              className="ios-liquid-glass-popover absolute right-0 bottom-[calc(100%+12px)] min-w-[144px] rounded-[20px] overflow-hidden divide-y divide-[var(--ig-separator)]/60 text-[var(--ig-primary-text)]"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelectCreate("post")}
                className="relative z-10 flex items-center justify-between gap-3 w-full h-[46px] px-4 text-[16px] leading-[20px] font-medium whitespace-nowrap transition-colors hover:bg-[var(--ig-hover-bg)] active:bg-[var(--ig-highlight-hover)]"
              >
                <span>{t.createModal.postShort}</span>
                <CreatePostGridIcon size={21} className="shrink-0" />
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelectCreate("story")}
                className="relative z-10 flex items-center justify-between gap-3 w-full h-[46px] px-4 text-[16px] leading-[20px] font-medium whitespace-nowrap transition-colors hover:bg-[var(--ig-hover-bg)] active:bg-[var(--ig-highlight-hover)]"
              >
                <span>{t.createModal.storyShort}</span>
                <CreateStoryDashedIcon size={21} className="shrink-0" />
              </button>
            </div>
          )}

          <button
            type="button"
            aria-label={t.nav.create}
            aria-haspopup="menu"
            aria-expanded={createMenuOpen}
            onClick={() => {
              triggerHaptic(10);
              setMinimized(false);
              setCreateMenuOpen((o) => !o);
            }}
            className={`ios-liquid-glass-surface w-[58px] h-[58px] rounded-full flex items-center justify-center ${iconToneClass} ${condensedClass} active:scale-92`}
          >
            <span
              className={`relative z-10 flex items-center justify-center transition-transform duration-200 ${
                createMenuOpen ? "rotate-45" : "rotate-0"
              }`}
            >
              <CreateIcon size={24} />
            </span>
          </button>
        </div>
      </div>
      </div>
    </>
  );
}
