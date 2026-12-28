"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import {
  InstagramGradientIcon,
  MetaWordmarkIcon,
} from "@/components/icons/InstagramIcons";
import { LanguageSelect } from "@/components/common/LanguageSelect";

export default function RegisterPage() {
  const router = useRouter();
  const { refreshMe, t, locale } = useApp();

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

  const footerLinks = t.settings.footerLinks;

  return (
    <div className="min-h-[100dvh] safe-pt safe-pb bg-[var(--ig-primary-bg)] text-[var(--ig-primary-text)] flex flex-col">
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12">
        <div className="w-full max-w-[380px] flex flex-col items-center">
          <div className="mb-5">
            <InstagramGradientIcon size={56} />
          </div>

          <h1 className="text-[20px] font-semibold text-center mb-2">
            {t.auth.createNewAccount}
          </h1>
          <p className="text-center text-[14px] text-[var(--ig-secondary-text)] leading-[20px] mb-7">
            {t.auth.signUpHeading}
          </p>

          <form onSubmit={handleSubmit} noValidate className="w-full space-y-3">
            <input
              ref={emailRef}
              type="email"
              name="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={(e) => setEmail(e.currentTarget.value)}
              placeholder={t.auth.email}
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
            <input
              ref={fullNameRef}
              type="text"
              name="name"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              onBlur={(e) => setFullName(e.currentTarget.value)}
              placeholder={t.auth.fullName}
              className="w-full h-[52px] px-4 rounded-[12px] border border-[var(--ig-stroke)] bg-[var(--ig-elevated-bg)]/45 text-[15px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] transition-colors"
            />
            <input
              ref={usernameRef}
              type="text"
              name="username"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              onBlur={(e) => setUsername(e.currentTarget.value)}
              placeholder={t.auth.username}
              className="w-full h-[52px] px-4 rounded-[12px] border border-[var(--ig-stroke)] bg-[var(--ig-elevated-bg)]/45 text-[15px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] transition-colors"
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
                className="w-full h-[52px] pl-4 pr-16 rounded-[12px] border border-[var(--ig-stroke)] bg-[var(--ig-elevated-bg)]/45 text-[15px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] transition-colors"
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

            <p className="text-[12px] text-center text-[var(--ig-secondary-text)] py-1.5 leading-[17px]">
              {t.auth.signUpNotice}
            </p>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-[44px] rounded-full bg-[#0064E0] hover:bg-[#0057C2] text-white text-[15px] font-semibold transition-colors disabled:opacity-50"
            >
              {submitting ? t.auth.creatingAccount : t.auth.signUp}
            </button>
          </form>

          {error && (
            <p className="mt-4 text-[13px] text-center text-[var(--ig-destructive)]">
              {error}
            </p>
          )}

          <Link
            href="/login"
            className="w-full h-[44px] rounded-full mt-7 border border-[var(--ig-primary-button)] text-[var(--ig-link-text)] hover:bg-[var(--ig-primary-button)]/10 text-[15px] font-semibold flex items-center justify-center transition-colors"
          >
            {t.auth.haveAccount} {t.auth.login}
          </Link>

          <div className="mt-5 text-[var(--ig-primary-text)]/80">
            <MetaWordmarkIcon height={13} />
          </div>
        </div>
      </div>

      <footer className="border-t border-[var(--ig-separator)] bg-[var(--ig-primary-bg)] py-6 px-4 text-[12px] text-[var(--ig-secondary-text)]">
        <div className="max-w-[1100px] mx-auto flex flex-col items-center gap-3">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5">
            {footerLinks.map((label) => (
              <span key={label} className="hover:underline cursor-default">
                {label}
              </span>
            ))}
          </div>
          <div className="flex items-center justify-center gap-4">
            <LanguageSelect />
            <span>{t.auth.footerNote}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
