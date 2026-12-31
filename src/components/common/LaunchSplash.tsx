"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";
import { InstagramGradientIcon } from "@/components/icons/InstagramIcons";

export function LaunchSplash() {
  const { authLoading } = useApp();
  const [minElapsed, setMinElapsed] = useState(false);
  const [fading, setFading] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const minTimer = window.setTimeout(() => setMinElapsed(true), 460);
    // Hard safety cap so slow networks never stall the splash screen
    const maxTimer = window.setTimeout(() => setFading(true), 1600);
    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
    };
  }, []);

  useEffect(() => {
    if (minElapsed && !authLoading) {
      setFading(true);
    }
  }, [minElapsed, authLoading]);

  useEffect(() => {
    if (!fading) return;
    const hideTimer = window.setTimeout(() => setGone(true), 260);
    return () => window.clearTimeout(hideTimer);
  }, [fading]);

  if (gone) return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[200] bg-[var(--ig-primary-bg)] flex flex-col items-center justify-between select-none transition-opacity duration-[240ms] ease-out ${
        fading ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      {/* Top spacer to keep emblem dead-center */}
      <div className="h-[84px]" />

      {/* Center Gradient Camera Emblem */}
      <div className="flex items-center justify-center">
        <InstagramGradientIcon size={72} />
      </div>

      {/* Bottom "from ∞ Folio" Brand Lockup */}
      <div
        className="flex flex-col items-center gap-0.5"
        style={{ paddingBottom: "calc(32px + env(safe-area-inset-bottom, 0px))" }}
      >
        <span className="text-[13px] font-normal tracking-[0.02em] text-[var(--ig-secondary-text)]">
          from
        </span>
        <div className="inline-flex items-center gap-1.5">
          <svg
            width="22"
            height="14"
            viewBox="0 0 36 22"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="folio-splash-grad" x1="0%" y1="50%" x2="100%" y2="50%">
                <stop offset="0%" stopColor="#FF7A00" />
                <stop offset="50%" stopColor="#FF0169" />
                <stop offset="100%" stopColor="#D300C5" />
              </linearGradient>
            </defs>
            <path
              d="M10.2 3.2C6.1 3.2 3 6.7 3 11c0 4.3 3.1 7.8 7.2 7.8 3.2 0 5.3-2.1 7.8-6.4 2.5 4.3 4.6 6.4 7.8 6.4 4.1 0 7.2-3.5 7.2-7.8 0-4.3-3.1-7.8-7.2-7.8-3.1 0-5.2 2-7.8 6.2-2.6-4.2-4.7-6.2-7.8-6.2Zm0 3.2c1.8 0 3.4 1.3 5.5 4.6-2.1 3.3-3.7 4.6-5.5 4.6-2.3 0-4-2-4-4.6 0-2.6 1.7-4.6 4-4.6Zm15.6 0c2.3 0 4 2 4 4.6 0 2.6-1.7 4.6-4 4.6-1.8 0-3.4-1.3-5.5-4.6 2.1-3.3 3.7-4.6 5.5-4.6Z"
              fill="url(#folio-splash-grad)"
            />
          </svg>
          <span className="text-[18px] font-semibold tracking-[-0.015em] leading-none bg-gradient-to-r from-[#FF7A00] via-[#FF0169] to-[#D300C5] bg-clip-text text-transparent">
            Folio
          </span>
        </div>
      </div>
    </div>
  );
}
