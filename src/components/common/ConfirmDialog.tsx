"use client";

import React from "react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/65 flex items-center justify-center p-4"
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[340px] rounded-[16px] bg-[var(--ig-elevated-bg)] text-[var(--ig-primary-text)] overflow-hidden shadow-2xl border border-[var(--ig-subtle-border)]"
      >
        <div className="px-6 pt-6 pb-5 text-center">
          <h3 className="text-[16px] font-semibold leading-snug">{title}</h3>
          {description && (
            <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--ig-secondary-text)]">
              {description}
            </p>
          )}
        </div>

        <div className="border-t border-[var(--ig-separator)] flex flex-col divide-y divide-[var(--ig-separator)]">
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`w-full h-[48px] text-[14px] font-semibold hover:bg-[var(--ig-hover-bg)] transition-colors disabled:opacity-50 ${
              destructive
                ? "text-[var(--ig-destructive)]"
                : "text-[var(--ig-link-text)]"
            }`}
          >
            {confirmLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="w-full h-[48px] text-[14px] font-normal text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors disabled:opacity-50"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
