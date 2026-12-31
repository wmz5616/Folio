"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { SettingsBackChevronIcon } from "@/components/icons/SettingsIcons";

interface NotFoundViewProps {
  title?: string;
  description?: string;
  backLabel?: string;
  showMobileHeader?: boolean;
}

export function NotFoundView({
  title,
  description,
  backLabel,
  showMobileHeader = true,
}: NotFoundViewProps) {
  const router = useRouter();
  const { isIOS, t } = useApp();

  const heading = title || t.profile.notFoundTitle;
  const desc = description || t.profile.notFoundDesc;
  const backText = backLabel || t.profile.backHome;

  return (
    <div
      className={`${
        isIOS ? "min-h-[calc(100dvh-88px)]" : "min-h-[calc(100dvh-56px)]"
      } md:min-h-screen w-full flex flex-col bg-[var(--ig-primary-bg)] text-[var(--ig-primary-text)]`}
    >
      {showMobileHeader && (
        <header className="md:hidden sticky top-0 z-20 ios-liquid-glass-header border-b border-[var(--ig-separator)]/35">
          <div className="h-[44px] px-4 flex items-center justify-between">
            <button
              type="button"
              onClick={() => router.back()}
              aria-label={t.more.back}
              className="w-8 h-8 -ml-1.5 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
            >
              <SettingsBackChevronIcon size={24} />
            </button>
            <span className="font-semibold text-[16px]">Folio</span>
            <span className="w-8" />
          </div>
        </header>
      )}

      {/* Centered Clean Not-Found Content Block */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 pb-16 pt-10 text-center">
        <div className="w-full max-w-[360px] flex flex-col items-center">
          <div className="w-[74px] h-[74px] rounded-full bg-[var(--ig-secondary-bg)] border border-[var(--ig-separator)] flex items-center justify-center mb-5 text-[var(--ig-primary-text)]">
            <svg
              width="32"
              height="32"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
              <line x1="2" y1="2" x2="22" y2="22" />
            </svg>
          </div>

          <h1 className="text-[20px] sm:text-[22px] font-bold tracking-[-0.015em] leading-[28px] mb-2">
            {heading}
          </h1>

          <p className="text-[14px] leading-[21px] text-[var(--ig-secondary-text)] max-w-[290px]">
            {desc}
          </p>

          <div className="mt-6 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => router.back()}
              className="inline-flex items-center justify-center h-[38px] px-4 rounded-full bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-[13.5px] font-semibold text-[var(--ig-primary-text)] active:scale-95 transition-all"
            >
              {t.more.back}
            </button>
            <Link
              href="/"
              className="inline-flex items-center justify-center h-[38px] px-5 rounded-full bg-[#0095F6] hover:bg-[#1877F2] text-[13.5px] font-semibold text-white active:scale-95 transition-all"
            >
              {backText}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
