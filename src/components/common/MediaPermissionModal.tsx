"use client";

import React, { useCallback, useState } from "react";
import { useApp } from "@/context/AppContext";

export type MediaPermissionType = "gallery" | "camera";

const STORAGE_PREFIX = "ig_media_perm_";

function hasGrantedPermission(type: MediaPermissionType): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(`${STORAGE_PREFIX}${type}`) === "granted";
  } catch {
    return false;
  }
}

function saveGrantedPermission(type: MediaPermissionType): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${type}`, "granted");
  } catch {
    // ignore storage errors
  }
}

export function useMediaPermission() {
  const [pending, setPending] = useState<{
    type: MediaPermissionType;
    onAllow: () => void;
  } | null>(null);

  const requestAccess = useCallback(
    (type: MediaPermissionType, onAllow: () => void) => {
      if (hasGrantedPermission(type)) {
        onAllow();
        return;
      }
      setPending({ type, onAllow });
    },
    []
  );

  const handleAllow = useCallback(() => {
    if (!pending) return;
    const { type, onAllow } = pending;
    saveGrantedPermission(type);
    setPending(null);
    // Run synchronously inside the click gesture so mobile WebView opens the picker cleanly
    onAllow();
  }, [pending]);

  const handleDeny = useCallback(() => {
    setPending(null);
  }, []);

  const permissionModal = pending ? (
    <MediaPermissionModal
      type={pending.type}
      onAllow={handleAllow}
      onDeny={handleDeny}
    />
  ) : null;

  return { requestAccess, permissionModal };
}

export function MediaPermissionModal({
  type,
  onAllow,
  onDeny,
}: {
  type: MediaPermissionType;
  onAllow: () => void;
  onDeny: () => void;
}) {
  const { t } = useApp();
  const isCamera = type === "camera";

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[90] bg-[var(--ig-overlay)] ig-backdrop-in flex items-center justify-center p-6"
      onClick={onDeny}
    >
      <div
        className="w-full max-w-[320px] rounded-[18px] bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)] overflow-hidden text-center ig-modal-in"
        style={{ boxShadow: "var(--ig-shadow)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 pt-6 pb-5">
          <div className="w-12 h-12 mx-auto mb-3.5 rounded-full bg-[var(--ig-secondary-bg)] flex items-center justify-center text-[var(--ig-primary-text)]">
            {isCamera ? (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
            ) : (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="3" ry="3" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <polyline points="21 15 16 10 5 21" />
              </svg>
            )}
          </div>
          <h3 className="text-[16px] font-semibold text-[var(--ig-primary-text)] mb-1.5">
            {isCamera ? t.createModal.permCameraTitle : t.createModal.permGalleryTitle}
          </h3>
          <p className="text-[13px] leading-[18px] text-[var(--ig-secondary-text)]">
            {isCamera ? t.createModal.permCameraDesc : t.createModal.permGalleryDesc}
          </p>
        </div>

        <div className="border-t border-[var(--ig-elevated-separator)] flex flex-col">
          <button
            type="button"
            onClick={onAllow}
            className="h-[46px] text-[14px] font-semibold text-[var(--ig-link-text)] hover:bg-[var(--ig-hover-bg)] active:bg-[var(--ig-highlight-hover)] transition-colors border-b border-[var(--ig-elevated-separator)]"
          >
            {t.createModal.permAllow}
          </button>
          <button
            type="button"
            onClick={onDeny}
            className="h-[46px] text-[14px] font-medium text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] active:bg-[var(--ig-highlight-hover)] transition-colors"
          >
            {t.createModal.permDeny}
          </button>
        </div>
      </div>
    </div>
  );
}
