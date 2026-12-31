"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import {
  InstagramGradientIcon,
} from "@/components/icons/InstagramIcons";
import { LanguageSelect } from "@/components/common/LanguageSelect";

export default function RegisterPage() {
  const router = useRouter();
  const { refreshMe, t, locale } = useApp();

  const [regStep, setRegStep] = useState<1 | 2 | 3>(1);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const fullNameRef = useRef<HTMLInputElement>(null);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [codeNotice, setCodeNotice] = useState("");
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
    const trimmedEmail = (emailRef.current?.value ?? email).trim();
    if (trimmedEmail !== email) setEmail(trimmedEmail);
    if (!trimmedEmail) {
      setError(t.auth.enterEmailFirst);
      return;
    }
    setSendingCode(true);
    try {
      const res = await fetch("/api/auth/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, locale }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.auth.sendCodeFailed);
        return;
      }
      setCodeNotice(t.auth.codeSentNotice);
      setCountdown(60);
    } catch {
      setError(t.auth.sendCodeFailed);
    } finally {
      setSendingCode(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const actualEmail = (emailRef.current?.value ?? email).trim();
    const actualCode = (codeRef.current?.value ?? code).replace(/\D/g, "").slice(0, 6);
    const actualFullName = (fullNameRef.current?.value ?? fullName).trim();
    const actualUsername = (usernameRef.current?.value ?? username).trim();
    const actualPassword = passwordRef.current?.value ?? password;

    if (!actualEmail) {
      setError(t.auth.enterEmailFirst);
      return;
    }
    if (actualCode.length !== 6) {
      setError(t.auth.enterVerificationCode);
      return;
    }
    if (!actualFullName || !actualUsername) {
      setError(t.auth.fillAllFields);
      return;
    }
    if (actualPassword.length < 6) {
      setError(t.auth.passwordTooShort);
      return;
    }

    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: actualEmail,
          code: actualCode,
          fullName: actualFullName,
          username: actualUsername,
          password: actualPassword,
          locale,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.auth.signUpFailed);
        return;
      }
      await refreshMe();
      router.push("/");
    } catch {
      setError(t.auth.signUpFailed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] safe-pt bg-[var(--ig-primary-bg)] text-[var(--ig-primary-text)] flex flex-col">
      {/* Mobile top bar: back button + centered language selector */}
      <div className="md:hidden w-full h-[46px] px-4 flex items-center justify-between text-[13px] text-[var(--ig-secondary-text)] shrink-0">
        <button
          type="button"
          onClick={() => {
            if (regStep > 1) {
              setError("");
              setRegStep((s) => (s === 3 ? 2 : 1));
            } else {
              router.push("/login");
            }
          }}
          aria-label={t.more.back}
          className="w-8 h-8 -ml-1.5 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>
        <LanguageSelect variant="sheet" />
        <span className="w-8" aria-hidden="true" />
      </div>

      {/* Main Content Area: natural top flow on mobile, centered elevated card on tablet/desktop */}
      <div className="flex-1 flex flex-col md:items-center md:justify-center px-5 sm:px-8 pt-6 md:py-12 pb-[calc(24px+env(safe-area-inset-bottom,0px))]">
        <div className="w-full max-w-[440px] mx-auto flex-1 md:flex-none flex flex-col md:rounded-[24px] md:border md:border-[var(--ig-separator)] md:bg-[var(--ig-elevated-bg)]/55 md:px-10 md:py-10 md:shadow-sm">
          <div className="flex flex-col items-center mb-5">
            <div className="mb-4">
              <InstagramGradientIcon size={58} />
            </div>

            <h1 className="text-[22px] font-bold tracking-[-0.015em] text-center mb-1.5">
              {t.auth.createNewAccount}
            </h1>
            <p className="text-center text-[14px] text-[var(--ig-secondary-text)] leading-[20px] max-w-[300px]">
              {t.auth.signUpHeading}
            </p>
          </div>

          {/* 3-Step Registration Progress Bar */}
          <div className="w-full flex items-center gap-2 mb-6">
            {([1, 2, 3] as const).map((s) => (
              <div
                key={s}
                className={`h-1 flex-1 rounded-full transition-colors ${
                  regStep >= s ? "bg-[#0064E0]" : "bg-[var(--ig-separator)]"
                }`}
              />
            ))}
          </div>

          <form onSubmit={handleSubmit} noValidate className="w-full space-y-3.5">
            {regStep === 1 && (
              <>
                <input
                  ref={emailRef}
                  type="email"
                  name="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onBlur={(e) => setEmail(e.currentTarget.value)}
                  placeholder={t.auth.email}
                  className="w-full h-[56px] px-4 rounded-[16px] border border-[var(--ig-stroke)] bg-[var(--ig-primary-bg)]/75 text-[15px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] transition-colors"
                />
                <div className="relative">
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
                    className="w-full h-[56px] pl-4 pr-28 rounded-[16px] border border-[var(--ig-stroke)] bg-[var(--ig-primary-bg)]/75 text-[15px] tracking-[0.12em] placeholder:tracking-normal text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={handleSendCode}
                    disabled={sendingCode || countdown > 0}
                    className="absolute right-3 top-1/2 -translate-y-1/2 h-[34px] px-3 rounded-full bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-[12.5px] font-semibold text-[#0064E0] whitespace-nowrap transition-colors disabled:opacity-45"
                  >
                    {sendingCode
                      ? t.auth.sendingCode
                      : countdown > 0
                      ? t.auth.resendCode.replace("{seconds}", String(countdown))
                      : t.auth.sendCode}
                  </button>
                </div>
                {codeNotice && (
                  <p className="text-[12.5px] text-emerald-600 dark:text-emerald-400 px-1">{codeNotice}</p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const actualEmail = (emailRef.current?.value ?? email).trim();
                    const actualCode = (codeRef.current?.value ?? code).replace(/\D/g, "").slice(0, 6);
                    if (!actualEmail) {
                      setError(t.auth.enterEmailFirst);
                      return;
                    }
                    if (actualCode.length < 6) {
                      setError(t.auth.verificationCode);
                      return;
                    }
                    setError("");
                    setRegStep(2);
                  }}
                  className="w-full h-[46px] rounded-full bg-[#0064E0] hover:bg-[#0057C2] text-white text-[15px] font-semibold active:scale-[0.99] transition-all !mt-4"
                >
                  {t.createModal.next}
                </button>
              </>
            )}

            {regStep === 2 && (
              <>
                <input
                  ref={fullNameRef}
                  type="text"
                  name="name"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  onBlur={(e) => setFullName(e.currentTarget.value)}
                  placeholder={t.auth.fullName}
                  className="w-full h-[56px] px-4 rounded-[16px] border border-[var(--ig-stroke)] bg-[var(--ig-primary-bg)]/75 text-[15px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] transition-colors"
                />
                <div className="relative">
                  <input
                    ref={passwordRef}
                    type={showPassword ? "text" : "password"}
                    name="new-password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onBlur={(e) => setPassword(e.currentTarget.value)}
                    placeholder={t.auth.passwordMin}
                    className="w-full h-[56px] pl-4 pr-16 rounded-[16px] border border-[var(--ig-stroke)] bg-[var(--ig-primary-bg)]/75 text-[15px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] transition-colors"
                  />
                  {password.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-[var(--ig-primary-text)] hover:opacity-75"
                    >
                      {showPassword ? t.auth.hidePassword : t.auth.showPassword}
                    </button>
                  )}
                </div>
                <div className="flex gap-2.5 !mt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setRegStep(1);
                    }}
                    className="w-1/3 h-[46px] rounded-full border border-[var(--ig-stroke)] hover:bg-[var(--ig-hover-bg)] text-[14px] font-semibold transition-colors"
                  >
                    {t.more.back}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!fullName.trim() || password.length < 6) {
                        setError(t.auth.passwordMin);
                        return;
                      }
                      setError("");
                      setRegStep(3);
                    }}
                    className="flex-1 h-[46px] rounded-full bg-[#0064E0] hover:bg-[#0057C2] text-white text-[15px] font-semibold active:scale-[0.99] transition-all"
                  >
                    {t.createModal.next}
                  </button>
                </div>
              </>
            )}

            {regStep === 3 && (
              <>
                <input
                  ref={usernameRef}
                  type="text"
                  name="username"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  onBlur={(e) => setUsername(e.currentTarget.value)}
                  placeholder={t.auth.username}
                  className="w-full h-[56px] px-4 rounded-[16px] border border-[var(--ig-stroke)] bg-[var(--ig-primary-bg)]/75 text-[15px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] transition-colors"
                />
                <p className="text-[12px] text-center text-[var(--ig-secondary-text)] py-1 leading-[17px]">
                  {t.auth.signUpNotice}
                </p>
                <div className="flex gap-2.5 !mt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setRegStep(2);
                    }}
                    className="w-1/3 h-[46px] rounded-full border border-[var(--ig-stroke)] hover:bg-[var(--ig-hover-bg)] text-[14px] font-semibold transition-colors"
                  >
                    {t.more.back}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 h-[46px] rounded-full bg-[#0064E0] hover:bg-[#0057C2] text-white text-[15px] font-semibold active:scale-[0.99] transition-all disabled:opacity-50"
                  >
                    {submitting ? t.auth.creatingAccount : t.auth.signUp}
                  </button>
                </div>
              </>
            )}
          </form>

          {error && (
            <div
              role="alert"
              className="mt-4 w-full flex items-start gap-2 rounded-[12px] border border-[var(--ig-destructive)]/25 bg-[var(--ig-destructive)]/8 px-3.5 py-2.5 text-[13px] leading-[1.45] text-[var(--ig-destructive)]"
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

          {/* Spacer pushes Login CTA cleanly to the bottom on mobile, compact gap on desktop */}
          <div className="flex-1 md:hidden min-h-[36px]" />

          <Link
            href="/login"
            className="w-full h-[46px] rounded-full mt-6 md:mt-8 border border-[#0064E0] text-[#0064E0] hover:bg-[#0064E0]/10 text-[15px] font-semibold flex items-center justify-center transition-colors"
          >
            {t.auth.haveAccount} {t.auth.login}
          </Link>
        </div>
      </div>

      <footer className="hidden md:block border-t border-[var(--ig-separator)] bg-[var(--ig-primary-bg)] py-5 px-4 text-[12px] text-[var(--ig-secondary-text)]">
        <div className="max-w-[1100px] mx-auto flex items-center justify-center">
          <LanguageSelect />
        </div>
      </footer>
    </div>
  );
}
