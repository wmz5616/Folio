"use client";

import React, { useState, useRef, useEffect } from "react";
import { useApp } from "@/context/AppContext";
import { LOCALE_OPTIONS } from "@/i18n";
import { findOfficialLanguage } from "@/lib/settings-catalog";
import { SettingsDownChevronIcon, SettingsCheckIcon } from "@/components/icons/SettingsIcons";
import { CloseIcon } from "@/components/icons/InstagramIcons";

/**
 * Custom Prism-styled language selector (supports desktop dropdown & mobile bottom sheet)
 */
export function LanguageSelect({
  className = "",
  placement = "up",
  variant = "dropdown",
}: {
  className?: string;
  placement?: "up" | "down";
  variant?: "dropdown" | "sheet";
}) {
  const { locale, languageCode, setLanguageCode, t } = useApp();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const currentLang = findOfficialLanguage(languageCode || locale);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (variant === "dropdown" && rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, variant]);

  if (variant === "sheet") {
    return (
      <>
        <button
          type="button"
          aria-label={currentLang.nativeName}
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className={`inline-flex items-center gap-1 text-[13px] text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)] transition-colors cursor-pointer ${className}`}
        >
          <span>{currentLang.nativeName}</span>
        </button>

        {open && (
          <div
            className="fixed inset-0 z-50 bg-black/50 flex items-end justify-center"
            onClick={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[480px] max-h-[82dvh] rounded-t-[20px] bg-[var(--ig-primary-bg)] text-[var(--ig-primary-text)] flex flex-col overflow-hidden shadow-2xl"
            >
              {/* Drag Handle */}
              <div className="pt-2.5 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-[var(--ig-secondary-text)]/40" />
              </div>

              {/* Close Button & Title */}
              <div className="px-4 pt-1 pb-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close"
                  className="w-8 h-8 -ml-1 flex items-center justify-center rounded-full hover:bg-[var(--ig-hover-bg)] transition-colors"
                >
                  <CloseIcon size={20} />
                </button>
                <h2 className="mt-2 text-[22px] font-bold tracking-[-0.01em]">
                  {t.editProfile.language}
                </h2>
              </div>

              {/* Rounded Card List */}
              <div className="px-4 pb-6 overflow-y-auto flex-1">
                <div className="rounded-[14px] border border-[var(--ig-separator)] bg-[var(--ig-primary-bg)] overflow-hidden divide-y divide-[var(--ig-separator)]/50">
                  {LOCALE_OPTIONS.map((opt) => {
                    const active = (languageCode || locale) === opt.code;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          setLanguageCode(opt.code);
                          setOpen(false);
                        }}
                        className="flex items-center justify-between w-full px-4 py-3.5 text-left text-[15px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                      >
                        <span>{opt.nativeName}</span>
                        <span
                          className={`w-[20px] h-[20px] rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
                            active
                              ? "bg-[#0064E0] border-[#0064E0] text-white"
                              : "border-[var(--ig-secondary-text)]/70"
                          }`}
                        >
                          {active && (
                            <svg
                              width="12"
                              height="12"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="3.2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        aria-label={currentLang.nativeName}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 text-[12px] text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)] transition-colors cursor-pointer"
      >
        <span>{currentLang.nativeName}</span>
        <SettingsDownChevronIcon
          size={10}
          className={`transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={`absolute left-1/2 -translate-x-1/2 z-50 w-[184px] py-1.5 rounded-xl bg-[var(--ig-menu-bg)] border border-[var(--ig-subtle-border)] ${
            placement === "up" ? "bottom-full mb-2" : "top-full mt-2"
          }`}
          style={{ boxShadow: "var(--ig-shadow)" }}
        >
          {LOCALE_OPTIONS.map((opt) => {
            const active = (languageCode || locale) === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  setLanguageCode(opt.code);
                  setOpen(false);
                }}
                className="flex items-center justify-between w-full px-3.5 py-2 text-left text-[13px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
              >
                <span>{opt.nativeName}</span>
                {active && (
                  <SettingsCheckIcon size={13} className="text-[var(--ig-primary-text)] shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
