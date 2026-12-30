"use client";

import React, { useState, useEffect } from "react";
import { useApp } from "@/context/AppContext";
import { useModalEffect } from "@/hooks/useModalEffect";
import { CloseIcon } from "@/components/icons/InstagramIcons";

export type ReportTargetKind = "POST" | "REEL" | "COMMENT" | "USER";

interface ReportModalProps {
  open: boolean;
  targetType: ReportTargetKind;
  targetId: string;
  targetUserId?: string;
  targetUsername?: string;
  onClose: () => void;
  onReported?: () => void;
  onBlockedUser?: () => void;
}

export function ReportModal({
  open,
  targetType,
  targetId,
  targetUserId,
  targetUsername,
  onClose,
  onReported,
  onBlockedUser,
}: ReportModalProps) {
  const { user, t } = useApp();
  const [selectedReason, setSelectedReason] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [blocking, setBlocking] = useState(false);
  const [blocked, setBlocked] = useState(false);

  useModalEffect(open, onClose);

  useEffect(() => {
    if (!open) {
      setSelectedReason(null);
      setDetails("");
      setSubmitting(false);
      setSubmittedId(null);
      setErrorMsg(null);
      setBlocking(false);
      setBlocked(false);
    }
  }, [open]);

  if (!open) return null;

  const reasons = [
    { key: "SPAM", label: t.feed.reportSpam },
    { key: "INAPPROPRIATE", label: t.feed.reportInappropriate },
    { key: "FRAUD", label: t.feed.reportFraud },
    { key: "HARASSMENT", label: t.feed.reportHarassment },
    { key: "MISINFORMATION", label: t.feed.reportMisinformation },
  ];

  const handleSubmit = async (reasonKey: string) => {
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          targetId,
          reason: reasonKey,
          details: details.trim() || undefined,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setErrorMsg(data?.error || t.feed.reportFailed);
        return;
      }
      const data = await res.json();
      setSubmittedId(data.report?.id || "submitted");
      onReported?.();
    } catch {
      setErrorMsg(t.feed.reportFailed);
    } finally {
      setSubmitting(false);
    }
  };

  const handleBlockUser = async () => {
    if (!targetUserId || blocking || blocked) return;
    setBlocking(true);
    try {
      const res = await fetch("/api/users/blocked", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: targetUserId }),
      });
      if (res.ok) {
        setBlocked(true);
        onBlockedUser?.();
      }
    } finally {
      setBlocking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/65 flex items-end md:items-center justify-center md:p-4 ig-backdrop-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-[400px] rounded-t-[20px] md:rounded-[16px] bg-[var(--ig-elevated-bg)] text-[var(--ig-primary-text)] overflow-hidden shadow-2xl border border-[var(--ig-subtle-border)] safe-pb ig-sheet-up md:ig-modal-in"
      >
        <div className="md:hidden flex justify-center pt-2.5 pb-1">
          <span className="w-9 h-1 rounded-full bg-[var(--ig-secondary-text)]/35" />
        </div>

        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--ig-separator)]">
          <span className="w-6" />
          <h3 className="text-[15px] font-bold">{t.feed.report}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.feed.cancel}
            className="w-6 h-6 flex items-center justify-center text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        {submittedId ? (
          <div className="px-6 py-6 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <div className="text-[16px] font-bold">{t.feed.reportSubmittedTitle}</div>
            <p className="text-[13px] leading-relaxed text-[var(--ig-secondary-text)]">
              {t.feed.reportSubmittedDesc}
            </p>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--ig-secondary-bg)] text-[12px] font-semibold text-[var(--ig-secondary-text)]">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span>{t.feed.reportStatusPending}</span>
            </div>

            <div className="pt-3 space-y-2">
              {user && targetUserId && targetUserId !== user.id && (
                <button
                  type="button"
                  disabled={blocking || blocked}
                  onClick={handleBlockUser}
                  className="w-full h-[42px] rounded-[10px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-[14px] font-semibold text-[var(--ig-destructive)] disabled:opacity-50"
                >
                  {blocked
                    ? t.feed.userBlocked
                    : targetUsername
                    ? `${t.feed.blockUser} @${targetUsername}`
                    : t.feed.blockUser}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-full h-[42px] rounded-[10px] bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-white text-[14px] font-semibold"
              >
                {t.feed.reportDone}
              </button>
            </div>
          </div>
        ) : (
          <div className="p-4 space-y-3">
            <div className="text-[14px] font-semibold px-1">{t.feed.reportTitle}</div>
            <div className="divide-y divide-[var(--ig-separator)]/60 rounded-[12px] border border-[var(--ig-separator)] overflow-hidden">
              {reasons.map((r) => {
                const active = selectedReason === r.key;
                return (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => setSelectedReason(r.key)}
                    className={`w-full px-4 py-3 text-left text-[14px] flex items-center justify-between transition-colors ${
                      active
                        ? "bg-[var(--ig-primary-button)]/10 text-[var(--ig-primary-text)] font-semibold"
                        : "hover:bg-[var(--ig-hover-bg)]"
                    }`}
                  >
                    <span>{r.label}</span>
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                        active
                          ? "border-[var(--ig-primary-button)] bg-[var(--ig-primary-button)]"
                          : "border-[var(--ig-secondary-text)]/50"
                      }`}
                    >
                      {active && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedReason && (
              <textarea
                rows={2}
                maxLength={500}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder={t.feed.reportDetailsPlaceholder}
                className="w-full rounded-[10px] border border-[var(--ig-separator)] bg-[var(--ig-secondary-bg)] px-3 py-2 text-[13px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none resize-none"
              />
            )}

            {errorMsg && (
              <div className="text-xs text-[var(--ig-destructive)] px-1">{errorMsg}</div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 h-[42px] rounded-[10px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-[14px] font-semibold"
              >
                {t.feed.cancel}
              </button>
              <button
                type="button"
                disabled={!selectedReason || submitting}
                onClick={() => selectedReason && handleSubmit(selectedReason)}
                className="flex-1 h-[42px] rounded-[10px] bg-[var(--ig-destructive)] hover:opacity-90 text-white text-[14px] font-semibold disabled:opacity-40"
              >
                {submitting ? t.feed.loading : t.feed.reportSubmit}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
