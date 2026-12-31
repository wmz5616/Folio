"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { useModalEffect } from "@/hooks/useModalEffect";
import { CloseIcon, ChevronLeftIcon } from "@/components/icons/InstagramIcons";

interface ReportProblemModalProps {
  open: boolean;
  onClose: () => void;
}

const FEEDBACK_EMAIL = "3406333240@qq.com";

export function ReportProblemModal({ open, onClose }: ReportProblemModalProps) {
  const { user, locale, t } = useApp();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [text, setText] = useState("");
  const [lastSubmittedText, setLastSubmittedText] = useState("");
  const [sending, setSending] = useState(false);
  const [submittedTicketId, setSubmittedTicketId] = useState<string | null>(null);
  const [emailDispatched, setEmailDispatched] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStep(1);
      setIncludeDiagnostics(true);
      setText("");
      setLastSubmittedText("");
      setSubmittedTicketId(null);
      setEmailDispatched(false);
      setErrorMsg(null);
    }
  }, [open]);

  useModalEffect(open, onClose);

  if (!open || typeof document === "undefined") return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !text.trim() || sending) return;
    setSending(true);
    setErrorMsg(null);
    try {
      const diagnostics = includeDiagnostics
        ? {
            pathname: typeof window !== "undefined" ? window.location.pathname : "",
            viewport:
              typeof window !== "undefined"
                ? `${window.innerWidth}x${window.innerHeight}`
                : "",
            userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
            locale,
            capturedAt: new Date().toISOString(),
          }
        : undefined;

      const res = await fetch("/api/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "BUG",
          description: text.trim(),
          includeDiagnostics,
          diagnostics,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setErrorMsg(data?.error || t.reportModal.submitFailed);
        return;
      }

      const data = await res.json();
      setLastSubmittedText(text.trim());
      setSubmittedTicketId(data.ticket?.id || "submitted");
      setEmailDispatched(Boolean(data.emailDispatched));
      setText("");
    } catch {
      setErrorMsg(t.reportModal.submitFailed);
    } finally {
      setSending(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[95] bg-[var(--ig-overlay)] ig-backdrop-in flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[548px] rounded-[24px] bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)] overflow-hidden text-[var(--ig-primary-text)] ig-modal-in"
        style={{ boxShadow: "var(--ig-shadow)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative h-[56px] px-5 flex items-center justify-center">
          {step === 1 || submittedTicketId ? (
            <button
              type="button"
              onClick={onClose}
              aria-label={t.feed.cancel}
              className="absolute left-5 p-1 text-[var(--ig-primary-text)] hover:opacity-70"
            >
              <CloseIcon size={20} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStep(step === 3 ? 2 : 1)}
              aria-label={t.more.back}
              className="absolute left-5 p-1 text-[var(--ig-primary-text)] hover:opacity-70"
            >
              <ChevronLeftIcon size={22} />
            </button>
          )}
          <h3 className="text-[16px] font-bold">
            {step === 1 ? t.reportModal.feedbackTitle : t.more.reportProblem}
          </h3>
        </div>

        {step === 1 ? (
          <div className="px-6 pt-2 pb-6 space-y-4">
            <p className="text-[14px] leading-[20px] text-[var(--ig-primary-text)]">
              <strong className="font-semibold">{t.reportModal.lookingForSupport}</strong>{" "}
              {t.reportModal.helpCenterIntroPrefix}
              <Link
                href="/accounts/help"
                onClick={onClose}
                className="text-[var(--ig-link-text)] hover:underline"
              >
                {t.reportModal.helpCenterLink}
              </Link>
              {t.reportModal.helpCenterIntroSuffix}
            </p>
            <p className="text-[14px] leading-[20px] text-[var(--ig-primary-text)]">
              {locale === "zh-TW"
                ? "官方回饋信箱："
                : locale.startsWith("zh")
                ? "官方反馈邮箱："
                : locale === "ja"
                ? "公式フィードバック先："
                : locale === "ko"
                ? "공식 피드백 이메일: "
                : "Official feedback email: "}
              <a
                href={`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent("Folio 问题反馈")}`}
                className="text-[var(--ig-link-text)] hover:underline font-medium"
              >
                {FEEDBACK_EMAIL}
              </a>
            </p>
            <p className="text-[14px] leading-[20px] text-[var(--ig-secondary-text)]">
              {t.reportModal.bugReportHint}
            </p>

            <div className="pt-2 space-y-3">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="w-full h-[44px] rounded-[12px] bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-white text-[15px] font-semibold transition-colors"
              >
                {t.reportModal.continueToReport}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-1.5 text-[14px] font-semibold text-[var(--ig-link-text)] hover:text-[var(--ig-link-hover)]"
              >
                {t.feed.cancel}
              </button>
            </div>
          </div>
        ) : step === 2 ? (
          <div className="px-6 pt-2 pb-6 space-y-4">
            <h4 className="text-[16px] font-semibold text-[var(--ig-primary-text)]">
              {t.reportModal.diagnosticsHeading}
            </h4>
            <p className="text-[14px] leading-[20px] text-[var(--ig-secondary-text)]">
              {t.reportModal.diagnosticsDesc}
            </p>

            <div className="pt-2 space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setIncludeDiagnostics(true);
                  setStep(3);
                }}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-[12px] bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-white text-[15px] leading-snug font-semibold flex items-center justify-center text-center transition-colors"
              >
                {t.reportModal.includeAndContinue}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIncludeDiagnostics(false);
                  setStep(3);
                }}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-[12px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-[var(--ig-primary-text)] text-[15px] leading-snug font-semibold flex items-center justify-center text-center transition-colors"
              >
                {t.reportModal.excludeAndContinue}
              </button>
            </div>
          </div>
        ) : !user ? (
          <div className="px-6 pt-4 pb-6 text-center space-y-4">
            <p className="text-[14px] leading-[20px] text-[var(--ig-secondary-text)]">
              {t.reportModal.loginRequired}
            </p>
            <div className="space-y-2.5">
              <Link
                href="/login"
                onClick={onClose}
                className="w-full h-[44px] rounded-[12px] bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-white text-[15px] font-semibold flex items-center justify-center transition-colors"
              >
                {t.more.login}
              </Link>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-1.5 text-[14px] font-semibold text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
              >
                {t.feed.cancel}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="px-6 pt-2 pb-6 space-y-4">
            {submittedTicketId ? (
              <div className="py-4 text-center space-y-3">
                <div className="w-12 h-12 mx-auto rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </div>
                <p className="text-[15px] font-semibold text-[var(--ig-primary-text)]">
                  {t.settings.generic.reportSuccess}
                </p>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--ig-secondary-bg)] text-[12px] font-medium text-[var(--ig-secondary-text)]">
                  <span>
                    {t.reportModal.ticketNumber}: #{submittedTicketId.slice(-6).toUpperCase()}
                  </span>
                  <span>·</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    {t.reportModal.ticketStatusOpen}
                  </span>
                </div>
                <p className="text-[12.5px] text-[var(--ig-secondary-text)]">
                  {emailDispatched
                    ? locale.startsWith("zh")
                      ? `已同步邮件通知至 ${FEEDBACK_EMAIL}`
                      : `Email dispatched to ${FEEDBACK_EMAIL}`
                    : locale.startsWith("zh")
                    ? `工单已入库，反馈邮箱：${FEEDBACK_EMAIL}`
                    : `Ticket saved · Support email: ${FEEDBACK_EMAIL}`}
                </p>
                <div className="pt-2 space-y-2.5">
                  <a
                    href={`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(
                      `[Folio 反馈 #${submittedTicketId.slice(-6).toUpperCase()}] @${user?.username || ""}`
                    )}&body=${encodeURIComponent(lastSubmittedText)}`}
                    className="w-full h-[42px] rounded-[12px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-[var(--ig-link-text)] text-[14px] font-semibold flex items-center justify-center transition-colors"
                  >
                    {locale.startsWith("zh")
                      ? `同时通过邮件发送至 ${FEEDBACK_EMAIL}`
                      : `Send via email to ${FEEDBACK_EMAIL}`}
                  </a>
                  <Link
                    href="/accounts/help?view=requests"
                    onClick={onClose}
                    className="w-full h-[42px] rounded-[12px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-[var(--ig-primary-text)] text-[14px] font-semibold flex items-center justify-center transition-colors"
                  >
                    {t.reportModal.viewInHelp}
                  </Link>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full h-[44px] rounded-[12px] bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-white text-[15px] font-semibold transition-colors"
                  >
                    {t.settings.edit.done}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <textarea
                  rows={5}
                  required
                  maxLength={2000}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={t.settings.generic.reportPlaceholder}
                  className="w-full p-3.5 rounded-[12px] border border-[var(--ig-elevated-separator)] bg-[var(--ig-primary-bg)] text-[14px] leading-[20px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] resize-none"
                />
                {errorMsg && (
                  <p className="text-xs text-[var(--ig-destructive)]">{errorMsg}</p>
                )}
                <button
                  type="submit"
                  disabled={sending || !text.trim()}
                  className="w-full h-[44px] rounded-[12px] bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] disabled:opacity-40 text-white text-[15px] font-semibold transition-colors"
                >
                  {sending ? t.feed.loading : t.settings.generic.reportSubmit}
                </button>
              </>
            )}
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}
