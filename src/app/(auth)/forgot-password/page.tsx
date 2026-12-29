"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import {
  InstagramGradientIcon,
} from "@/components/icons/InstagramIcons";
import { LanguageSelect } from "@/components/common/LanguageSelect";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const { t, locale } = useApp();

  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const identifierRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const newPasswordRef = useRef<HTMLInputElement>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [codeNotice, setCodeNotice] = useState("");
  const [successNotice, setSuccessNotice] = useState("");
  const [sendingCode, setSendingCode] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  const handleSendCode = async () => {
    setError("");
    setCodeNotice("");
    const trimmed = (identifierRef.current?.value ?? identifier).trim();
    if (trimmed !== identifier) setIdentifier(trimmed);
    if (!trimmed) {
      setError(t.auth.enterIdentifierFirst);
      return;
    }
    setSendingCode(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: trimmed, locale }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.auth.sendCodeFailed);
        return;
      }
      const notice = data.maskedEmail
        ? t.auth.resetCodeSentTo.replace("{email}", data.maskedEmail)
        : t.auth.codeSentNotice;
      setCodeNotice(notice);
      setCountdown(60);
    } catch {
      setError(t.auth.sendCodeFailed);
    } finally {
      setSendingCode(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const actualIdentifier = (identifierRef.current?.value ?? identifier).trim();
    const actualCode = (codeRef.current?.value ?? code).replace(/\D/g, "").slice(0, 6);
    const actualNewPassword = newPasswordRef.current?.value ?? newPassword;

    if (!actualIdentifier) {
      setError(t.auth.enterIdentifierFirst);
      return;
    }
    if (actualCode.length !== 6) {
      setError(t.auth.enterVerificationCode);
      return;
    }
    if (actualNewPassword.length < 6) {
      setError(t.auth.passwordTooShort);
      return;
    }

    setError("");
    setSuccessNotice("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: actualIdentifier,
          code: actualCode,
          newPassword: actualNewPassword,
          locale,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.auth.sendCodeFailed);
        return;
      }
      setSuccessNotice(t.auth.resetPasswordSuccess);
      setTimeout(() => {
        router.push("/login");
      }, 1500);
    } catch {
      setError(t.auth.sendCodeFailed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] safe-pt safe-pb bg-[var(--ig-primary-bg)] text-[var(--ig-primary-text)] flex flex-col">
      <div className="lg:hidden w-full flex justify-center pt-4 text-[13px] text-[var(--ig-secondary-text)]">
        <LanguageSelect variant="sheet" />
      </div>
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-8 lg:py-12">
        <div className="w-full max-w-[380px] flex flex-col items-center">
          <div className="mb-5">
            <InstagramGradientIcon size={56} />
          </div>

          <h1 className="text-[20px] font-semibold text-center mb-2">
            {t.auth.resetPasswordTitle}
          </h1>
          <p className="text-center text-[14px] text-[var(--ig-secondary-text)] leading-[20px] mb-7">
            {t.auth.resetPasswordSubtitle}
          </p>

          <form onSubmit={handleSubmit} noValidate className="w-full space-y-3">
            <input
              ref={identifierRef}
              type="text"
              name="identifier"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              onBlur={(e) => setIdentifier(e.currentTarget.value)}
              placeholder={t.auth.identifierPlaceholder}
              className="w-full h-[52px] px-4 rounded-[12px] border border-[var(--ig-stroke)] bg-[var(--ig-elevated-bg)]/45 text-[15px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] transition-colors"
            />
            <div className="flex gap-2">
              <input
                ref={codeRef}
                type="text"
                inputMode="numeric"
                maxLength={6}
                name="verification-code"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                onBlur={(e) => setCode(e.currentTarget.value.replace(/\D/g, "").slice(0, 6))}
                placeholder={t.auth.verificationCode}
                className="flex-1 min-w-0 h-[52px] px-4 rounded-[12px] border border-[var(--ig-stroke)] bg-[var(--ig-elevated-bg)]/45 text-[15px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] transition-colors"
              />
              <button
                type="button"
                onClick={handleSendCode}
                disabled={sendingCode || countdown > 0}
                className="shrink-0 h-[52px] px-3 sm:px-4 rounded-[12px] border border-[var(--ig-stroke)] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-[13px] sm:text-[14px] font-semibold text-[var(--ig-primary-text)] whitespace-nowrap transition-colors disabled:opacity-50"
              >
                {sendingCode
                  ? t.auth.sendingCode
                  : countdown > 0
                  ? t.auth.resendCode.replace("{seconds}", String(countdown))
                  : t.auth.sendCode}
              </button>
            </div>
            {codeNotice && (
              <p className="text-[12px] text-[var(--ig-link-text)] px-1">{codeNotice}</p>
            )}

            <div className="relative">
              <input
                ref={newPasswordRef}
                type={showPassword ? "text" : "password"}
                name="new-password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                onBlur={(e) => setNewPassword(e.currentTarget.value)}
                placeholder={t.auth.newPasswordPlaceholder}
                minLength={6}
                className="w-full h-[52px] pl-4 pr-16 rounded-[12px] border border-[var(--ig-stroke)] bg-[var(--ig-elevated-bg)]/45 text-[15px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] transition-colors"
              />
              {newPassword.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-[var(--ig-primary-text)] hover:opacity-75"
                >
                  {showPassword ? t.auth.hidePassword : t.auth.showPassword}
                </button>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="mt-3 w-full flex items-start gap-2 rounded-[12px] border border-[var(--ig-destructive)]/25 bg-[var(--ig-destructive)]/8 px-3.5 py-2.5 text-[13px] leading-[1.45] text-[var(--ig-destructive)]"
              >
                <svg
                  className="w-4 h-4 shrink-0 mt-[2px]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                <span className="break-words">{error}</span>
              </div>
            )}

            {successNotice && (
              <p className="text-[13px] text-center text-[var(--ig-success)] font-medium pt-1">
                {successNotice}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-[44px] rounded-full bg-[#0064E0] hover:bg-[#0057C2] text-white text-[15px] font-semibold transition-colors disabled:opacity-50 !mt-4"
            >
              {submitting ? t.auth.resettingPassword : t.auth.resetPasswordBtn}
            </button>
          </form>

          <Link
            href="/login"
            className="w-full h-[44px] rounded-full mt-4 border border-[var(--ig-primary-button)] text-[var(--ig-link-text)] hover:bg-[var(--ig-primary-button)]/10 text-[15px] font-semibold flex items-center justify-center transition-colors"
          >
            {t.auth.backToLogin}
          </Link>
        </div>
      </div>

      <footer className="hidden lg:block border-t border-[var(--ig-separator)] bg-[var(--ig-primary-bg)] py-5 px-4 text-center text-[12px] text-[var(--ig-secondary-text)]">
        <div className="max-w-[1100px] mx-auto flex items-center justify-center">
          <LanguageSelect />
        </div>
      </footer>
    </div>
  );
}
