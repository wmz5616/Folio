"use client";

import React from "react";
import { SettingsBackChevronIcon } from "@/components/icons/SettingsIcons";

interface SettingsSubViewHeaderProps {
  title: string;
  onBack: () => void;
  backLabel: string;
}

/**
 * Single-layer sub-view header for nested settings screens:
 * - Mobile (< lg): fixed top bar at z-30 that cleanly replaces SettingsShell's outer header (no double back bars).
 * - Desktop (lg+): inline back chevron + bold title.
 */
export function SettingsSubViewHeader({
  title,
  onBack,
  backLabel,
}: SettingsSubViewHeaderProps) {
  return (
    <>
      <div className="lg:hidden fixed top-0 left-0 right-0 z-30 bg-[var(--ig-primary-bg)] border-b border-[var(--ig-separator)]/35 safe-pt">
        <div className="h-[44px] px-4 flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            aria-label={backLabel}
            className="w-8 h-8 -ml-1.5 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60 cursor-pointer"
          >
            <SettingsBackChevronIcon size={24} />
          </button>
          <span className="text-[16px] font-semibold leading-[24px] truncate max-w-[70%] text-[var(--ig-primary-text)]">
            {title}
          </span>
          <span className="w-8" aria-hidden="true" />
        </div>
      </div>

      <div className="hidden lg:flex items-center gap-3 mb-6">
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          className="p-1 -ml-1.5 rounded-full hover:bg-[var(--ig-hover-bg)] text-[var(--ig-primary-text)] transition-colors cursor-pointer"
        >
          <SettingsBackChevronIcon size={22} />
        </button>
        <h2 className="text-[20px] font-bold leading-[25px] text-[var(--ig-primary-text)]">
          {title}
        </h2>
      </div>
    </>
  );
}
