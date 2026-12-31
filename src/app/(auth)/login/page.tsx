"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import {
  InstagramGradientIcon,
  SettingsGearIcon,
  BackArrowIcon,
  CloseIcon,
  HeartIcon,
  VerifiedBadgeIcon,
} from "@/components/icons/InstagramIcons";
import { UserAvatar } from "@/components/common/UserAvatar";
import { HiFiEmoji } from "@/components/common/HiFiEmoji";
import { LanguageSelect } from "@/components/common/LanguageSelect";
import { useModalEffect } from "@/hooks/useModalEffect";
import type { UserSummary } from "@/types/instagram";

const FALLBACK_SHOWCASE = {
  cards: [
    "/images/login/card-1.jpg",
    "/images/login/card-2.jpg",
    "/images/login/card-3.jpg",
  ],
  badgeAvatar: "/images/login/avatar.jpg",
  reactions: ["😍", "✨", "🔥"],
};

export default function LoginPage() {
  const router = useRouter();
  const { refreshMe, t, locale } = useApp();

  const [savedAccounts, setSavedAccounts] = useState<UserSummary[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [mode, setMode] = useState<"saved" | "form">("form");
  const [manageOpen, setManageOpen] = useState(false);

  useModalEffect(manageOpen, () => setManageOpen(false));

  const [showcase, setShowcase] = useState<{
    cards: string[];
    badgeAvatar: string;
    reactions: string[];
  } | null>(null);

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const identifierRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [forgotNotice, setForgotNotice] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Alternative login methods (Email OTP + real OAuth providers)
  const [loginMethod, setLoginMethod] = useState<"password" | "otp">("password");
  const [otpEmail, setOtpEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSending, setOtpSending] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [oauthProviders, setOauthProviders] = useState<{
    emailOtp: boolean;
    google: boolean;
    facebook: boolean;
  }>({ emailOtp: true, google: false, facebook: false });

  useEffect(() => {
    fetch("/api/auth/providers", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setOauthProviders({
            emailOtp: Boolean(d.emailOtp),
            google: Boolean(d.google),
            facebook: Boolean(d.facebook),
          });
        }
      })
      .catch(() => {});

    if (typeof window !== "undefined") {
      const oauthErr = new URLSearchParams(window.location.search).get("oauth_error");
      if (oauthErr) {
        setError(
          locale.startsWith("zh")
            ? "第三方授权登录未完成，请重试或使用邮箱登录。"
            : "Social sign-in could not be completed. Please try again."
        );
      }
    }
  }, [locale]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setOtpCooldown((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpCooldown]);

  const handleSendOtp = async () => {
    const email = otpEmail.trim();
    if (!email || otpSending || otpCooldown > 0) return;
    setError("");
    setOtpSending(true);
    try {
      const res = await fetch("/api/auth/email-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send", email, locale }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || t.auth.invalidCredentials);
        return;
      }
      setOtpSent(true);
      setOtpCooldown(Number(data?.cooldownSec) || 60);
    } catch {
      setError(t.auth.invalidCredentials);
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = otpEmail.trim();
    const code = otpCode.trim();
    if (!email || !/^\d{6}$/.test(code) || submitting) {
      setError(locale.startsWith("zh") ? "请输入邮箱和 6 位数字验证码" : "Enter your email and 6-digit code");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/email-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify", email, code, locale }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || t.auth.invalidCredentials);
        return;
      }
      await refreshMe();
      router.push("/");
    } catch {
      setError(t.auth.invalidCredentials);
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    try {
      const cachedRaw = sessionStorage.getItem("folio-saved-accounts");
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw) as UserSummary[];
        if (Array.isArray(cached) && cached.length > 0) {
          setSavedAccounts(cached);
          setMode("saved");
          setAccountsLoading(false);
        }
      }
    } catch {
      // ignore storage errors
    }

    fetch("/api/auth/switch", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        const list: UserSummary[] = data.accounts || [];
        setSavedAccounts(list);
        try {
          sessionStorage.setItem("folio-saved-accounts", JSON.stringify(list));
        } catch {
          // ignore
        }
        if (list.length > 0) {
          setMode("saved");
        }
      })
      .catch(() => {})
      .finally(() => setAccountsLoading(false));
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) return;
    let cancelled = false;
    let prevParam = "";
    try {
      const prev = sessionStorage.getItem("ig_login_showcase_prev");
      if (prev) prevParam = `?exclude=${encodeURIComponent(prev)}`;
    } catch {
      // ignore storage errors
    }

    fetch(`/api/auth/showcase${prevParam}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data.cards) && data.cards.length > 0) {
          const mergedCards = [
            data.cards[0] || FALLBACK_SHOWCASE.cards[0],
            data.cards[1] || FALLBACK_SHOWCASE.cards[1],
            data.cards[2] || FALLBACK_SHOWCASE.cards[2],
          ];
          setShowcase({
            cards: mergedCards,
            badgeAvatar: data.badgeAvatar || FALLBACK_SHOWCASE.badgeAvatar,
            reactions: Array.isArray(data.reactions) ? data.reactions : FALLBACK_SHOWCASE.reactions,
          });
          try {
            sessionStorage.setItem("ig_login_showcase_prev", data.cards.join(","));
          } catch {
            // ignore storage errors
          }
        } else {
          setShowcase(FALLBACK_SHOWCASE);
        }
      })
      .catch(() => {
        if (!cancelled) setShowcase(FALLBACK_SHOWCASE);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const activeAccount = savedAccounts[selectedIndex] || savedAccounts[0] || null;

  const handleContinueSaved = async (username?: string) => {
    const target = username || activeAccount?.username;
    if (!target) return;
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: target }),
      });
      if (res.ok) {
        await refreshMe();
        router.push("/");
      } else {
        setError(t.auth.invalidCredentials);
      }
    } catch {
      setError(t.auth.invalidCredentials);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const actualIdentifier = (identifierRef.current?.value ?? identifier).trim();
    const actualPassword = passwordRef.current?.value ?? password;
    if (!actualIdentifier || !actualPassword) {
      setError(t.auth.invalidCredentials);
      return;
    }
    setError("");
    setForgotNotice(false);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: actualIdentifier, password: actualPassword, locale }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.auth.invalidCredentials);
        return;
      }
      await refreshMe();
      router.push("/");
    } catch {
      setError(t.auth.invalidCredentials);
    } finally {
      setSubmitting(false);
    }
  };

  const footerLinks = t.settings.footerLinks;

  return (
    <div className="min-h-[100dvh] safe-pt safe-pb bg-[var(--ig-primary-bg)] text-[var(--ig-primary-text)] flex flex-col">
      {/* Official 2026 Split-Screen Main Area */}
      <div className="flex-1 flex flex-col lg:flex-row">
        {/* Left Brand & Fanned Stories Showcase (Desktop lg+ only, pure CSS so SSR never shifts!) */}
        <section className="hidden lg:flex flex-1 flex-col relative bg-[var(--ig-primary-bg)] px-10 xl:px-16 py-10 overflow-hidden select-none">
          {/* Top-left Official 2026 Gradient Camera Glyph */}
          <div className="shrink-0">
            <InstagramGradientIcon size={66} />
          </div>

          {/* Centered Display Headline + 3-Card Fanned Stories Artwork */}
          <div className="flex-1 flex flex-col items-center justify-center -mt-4">
            <h1 className="text-[40px] xl:text-[48px] font-normal leading-[1.25] tracking-[-0.02em] text-center max-w-[560px] mb-10">
              <span>{t.auth.heroPrefix}</span>
              <span className="bg-gradient-to-r from-[#FF7A00] via-[#FF0169] to-[#D300C5] bg-clip-text text-transparent">
                {t.auth.heroHighlight}
              </span>
              <span>{t.auth.heroSuffix}</span>
              {t.auth.heroLine2 && (
                <>
                  <br />
                  <span>{t.auth.heroLine2}</span>
                </>
              )}
            </h1>

            {/* 3-Card Fanned Stories Composition (official scale) */}
            <div className="relative w-[510px] h-[436px] flex items-center justify-center">
              {/* Subtle ambient brand glow behind showcase */}
              <div className="pointer-events-none absolute inset-8 rounded-full bg-gradient-to-tr from-[#FF7A00]/12 via-[#FF0169]/10 to-[#D300C5]/12 blur-3xl" />

              {/* Left Tilted Story Card */}
              <div className="absolute left-5 top-14 w-[184px] h-[312px] rounded-[24px] overflow-hidden ring-1 ring-black/10 dark:ring-white/15 bg-[#161b22] shadow-[0_14px_36px_rgba(0,0,0,0.22)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.55)] -rotate-[8deg]">
                {showcase?.cards[0] ? (
                  <img
                    src={showcase.cards[0]}
                    alt=""
                    className="w-full h-full object-cover brightness-[0.92]"
                  />
                ) : (
                  <div className="w-full h-full ig-skeleton" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/10" />
              </div>

              {/* Floating Gradient Heart Sticker (Left) */}
              <div className="absolute left-0 bottom-24 z-20 -rotate-12 drop-shadow-[0_10px_22px_rgba(255,1,105,0.4)]">
                <svg width="56" height="56" viewBox="0 0 24 24" aria-hidden="true">
                  <defs>
                    <linearGradient id="ig-login-heart" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#FF7A00" />
                      <stop offset="55%" stopColor="#FF0169" />
                      <stop offset="100%" stopColor="#D300C5" />
                    </linearGradient>
                  </defs>
                  <path
                    fill="url(#ig-login-heart)"
                    d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
                  />
                </svg>
              </div>

              {/* Right Tilted Story Card */}
              <div className="absolute right-5 top-14 w-[184px] h-[312px] rounded-[24px] overflow-hidden ring-1 ring-black/10 dark:ring-white/15 bg-[#161b22] shadow-[0_14px_36px_rgba(0,0,0,0.22)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.55)] rotate-[8deg]">
                {showcase?.cards[2] ? (
                  <img
                    src={showcase.cards[2]}
                    alt=""
                    className="w-full h-full object-cover brightness-[0.92]"
                  />
                ) : (
                  <div className="w-full h-full ig-skeleton" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/10" />
              </div>

              {/* Floating Close Friends Green Star Pill (Right) */}
              <div className="absolute right-1 top-24 z-20 rotate-[6deg] flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-gradient-to-r from-[#22c55e] to-[#16a34a] text-white ring-1 ring-white/25 shadow-[0_10px_24px_rgba(28,209,79,0.38)]">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01L12 2z" />
                </svg>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>

              {/* Floating Circular Story Avatar Ring (Bottom-Right) */}
              <div className="absolute right-1 bottom-20 z-20 w-[68px] h-[68px] rounded-full p-[3px] bg-gradient-to-tr from-[#FFD600] via-[#FF0169] to-[#D300C5] shadow-[0_10px_26px_rgba(0,0,0,0.28)]">
                <div className="w-full h-full rounded-full overflow-hidden border-2 border-[var(--ig-primary-bg)] bg-[var(--ig-secondary-bg)]">
                  {showcase?.badgeAvatar && (
                    <img
                      src={showcase.badgeAvatar}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
              </div>

              {/* Center Upright Story Card (Front Hero) */}
              <div className="relative z-10 w-[248px] h-[418px] rounded-[28px] overflow-hidden ring-1 ring-black/10 dark:ring-white/25 bg-[#161b22] shadow-[0_20px_54px_rgba(0,0,0,0.28)] dark:shadow-[0_28px_72px_rgba(0,0,0,0.75)]">
                {showcase?.cards[1] ? (
                  <img
                    src={showcase.cards[1]}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full ig-skeleton" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/25" />

                {/* Top Story Progress Bars */}
                <div className="absolute top-4 left-4 right-4 flex gap-1.5">
                  <div className="h-[3px] flex-1 rounded-full bg-white shadow-xs" />
                  <div className="h-[3px] flex-1 rounded-full bg-white/35" />
                  <div className="h-[3px] flex-1 rounded-full bg-white/35" />
                </div>

                {/* Bottom Frosted Reply Input Pill + Heart */}
                <div className="absolute bottom-4 left-4 right-4 flex items-center gap-3">
                  <div className="flex-1 h-[36px] px-3.5 rounded-full border border-white/60 bg-black/20 backdrop-blur-md flex items-center">
                    <span className="w-16 h-[3px] rounded-full bg-white/45" />
                  </div>
                  <HeartIcon size={24} className="text-white drop-shadow shrink-0" />
                </div>
              </div>

              {/* Floating HiFi Apple Emoji Reaction Pill (Top-Left of Center Card) */}
              <div className="absolute left-14 top-4 z-20 -rotate-[6deg] bg-white/95 backdrop-blur-md ring-1 ring-black/5 rounded-full px-4 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.24)] flex items-center gap-2.5">
                {(showcase?.reactions ?? FALLBACK_SHOWCASE.reactions).map((emoji, i) => (
                  <HiFiEmoji key={`${emoji}-${i}`} emoji={emoji} size={24} />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Right Auth Panel (Official 2026 Elevated Surface) */}
        <section className="flex-1 lg:flex-none lg:w-[500px] xl:w-[640px] shrink-0 lg:border-l border-[var(--ig-separator)] bg-[var(--ig-primary-bg)] lg:bg-[var(--ig-elevated-bg)]/55 flex flex-col items-center justify-between lg:justify-center px-5 sm:px-14 pt-4 pb-6 lg:py-12 relative">
          {/* Mobile Top Language Selector */}
          <div className="lg:hidden w-full flex justify-center text-[13px] text-[var(--ig-secondary-text)]">
            <LanguageSelect variant="sheet" />
          </div>

          {accountsLoading ? (
            <div className="w-full max-w-[380px] flex-1 lg:flex-none flex flex-col items-center justify-center gap-5">
              <div className="w-[164px] h-[164px] rounded-full ig-skeleton" />
              <div className="w-32 h-5 rounded ig-skeleton" />
              <div className="w-full h-[44px] rounded-full ig-skeleton mt-2" />
              <div className="w-full h-[44px] rounded-full ig-skeleton" />
            </div>
          ) : mode === "saved" && activeAccount ? (
            <div className="w-full max-w-[380px] flex-1 lg:flex-none flex flex-col items-center justify-center">
              {/* Mobile Brand Glyph */}
              <div className="lg:hidden mb-8">
                <InstagramGradientIcon size={60} />
              </div>
              {/* Top-Right Gear Button (Manage / Switch Saved Profiles) */}
              <button
                type="button"
                onClick={() => setManageOpen(true)}
                aria-label={t.auth.manageProfiles}
                className="absolute top-6 right-6 w-9 h-9 rounded-full flex items-center justify-center text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
              >
                <SettingsGearIcon size={22} />
              </button>

              {/* Saved Profile Large Circular Avatar */}
              <button
                type="button"
                onClick={() => handleContinueSaved()}
                disabled={submitting}
                className="group relative w-[164px] h-[164px] rounded-full overflow-hidden ring-1 ring-[var(--ig-subtle-border)] shadow-lg transition-transform active:scale-[0.98]"
              >
                <UserAvatar
                  src={activeAccount.avatarUrl}
                  alt={activeAccount.username}
                  size={164}
                  className="!border-0"
                />
              </button>

              <div className="mt-5 mb-7 text-[18px] font-semibold flex items-center gap-1.5">
                <span>{activeAccount.username}</span>
                {activeAccount.isVerified && <VerifiedBadgeIcon size={15} />}
              </div>

              {error && (
                <p className="mb-4 text-xs text-center text-[var(--ig-destructive)]">
                  {error}
                </p>
              )}

              {/* Primary Pill CTA: 继续 / Continue */}
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleContinueSaved()}
                className="w-full h-[44px] rounded-full bg-[#0064E0] hover:bg-[#0057C2] text-white text-[15px] font-semibold transition-colors disabled:opacity-60"
              >
                {submitting ? t.auth.loggingIn : t.auth.continueBtn}
              </button>

              {/* Secondary Pill CTA: 使用其他主页 / Use another profile */}
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setForgotNotice(false);
                  setMode("form");
                }}
                className="w-full h-[44px] rounded-full mt-3 bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-[var(--ig-primary-text)] text-[15px] font-semibold transition-colors"
              >
                {t.auth.useAnotherProfile}
              </button>

              {/* Outlined Pill CTA: 创建新账户 / Create new account */}
              <Link
                href="/register"
                className="w-full h-[44px] rounded-full mt-auto lg:mt-8 border border-[var(--ig-primary-button)] text-[var(--ig-link-text)] hover:bg-[var(--ig-primary-button)]/10 text-[15px] font-semibold flex items-center justify-center transition-colors"
              >
                {t.auth.createNewAccount}
              </Link>
            </div>
          ) : (
            <div className="w-full max-w-[500px] flex-1 lg:flex-none flex flex-col">
              {/* Back to Saved Profile View */}
              {savedAccounts.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setForgotNotice(false);
                    setMode("saved");
                  }}
                  aria-label={t.more.back}
                  className="self-start mb-4 -ml-2 w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--ig-hover-bg)] transition-colors"
                >
                  <BackArrowIcon size={20} />
                </button>
              )}

              {/* Mobile Centered Hollow Gradient Logo */}
              <div className="lg:hidden flex-1 flex items-center justify-center min-h-[140px]">
                <InstagramGradientIcon size={60} />
              </div>

              <h2 className="hidden lg:block text-[18px] font-semibold mb-5">
                {loginMethod === "otp"
                  ? locale === "zh-TW"
                    ? "信箱驗證碼登入"
                    : locale.startsWith("zh")
                    ? "邮箱验证码登录"
                    : locale === "ja"
                    ? "メール認証コードでログイン"
                    : locale === "ko"
                    ? "이메일 인증 코드로 로그인"
                    : "Sign in with email code"
                  : t.auth.loginHeading}
              </h2>

              {loginMethod === "otp" ? (
                <form onSubmit={handleVerifyOtp} noValidate className="space-y-3">
                  <input
                    type="email"
                    autoComplete="email"
                    value={otpEmail}
                    onChange={(e) => setOtpEmail(e.target.value)}
                    placeholder={
                      locale === "zh-TW"
                        ? "輸入信箱地址"
                        : locale.startsWith("zh")
                        ? "输入邮箱地址"
                        : locale === "ja"
                        ? "メールアドレスを入力"
                        : locale === "ko"
                        ? "이메일 주소 입력"
                        : "Email address"
                    }
                    className="w-full h-[58px] px-4 rounded-[16px] border border-[var(--ig-stroke)] bg-[var(--ig-primary-bg)]/70 text-[15px] text-[var(--ig-primary-text)] placeholder:text-[#686A6E] dark:placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] transition-colors"
                  />

                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder={
                        locale === "zh-TW"
                          ? "6 位驗證碼"
                          : locale.startsWith("zh")
                          ? "6 位验证码"
                          : locale === "ja"
                          ? "6桁の確認コード"
                          : locale === "ko"
                          ? "6자리 인증 코드"
                          : "6-digit code"
                      }
                      className="w-full h-[58px] pl-4 pr-28 rounded-[16px] border border-[var(--ig-stroke)] bg-[var(--ig-primary-bg)]/70 text-[15px] tracking-[0.15em] text-[var(--ig-primary-text)] placeholder:tracking-normal placeholder:text-[#686A6E] dark:placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] transition-colors"
                    />
                    <button
                      type="button"
                      disabled={otpSending || otpCooldown > 0 || !otpEmail.trim()}
                      onClick={() => void handleSendOtp()}
                      className="absolute right-3 top-1/2 -translate-y-1/2 h-[34px] px-3 rounded-full bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-hover-bg)] text-[12.5px] font-semibold text-[#0064E0] disabled:opacity-45 transition-colors whitespace-nowrap"
                    >
                      {otpSending
                        ? t.feed.loading
                        : otpCooldown > 0
                        ? `${otpCooldown}s`
                        : locale === "zh-TW"
                        ? "獲取驗證碼"
                        : locale.startsWith("zh")
                        ? "获取验证码"
                        : locale === "ja"
                        ? "コード送信"
                        : locale === "ko"
                        ? "코드 전송"
                        : "Send code"}
                    </button>
                  </div>

                  {otpSent && !error && (
                    <p className="text-[12.5px] text-emerald-600 dark:text-emerald-400 px-1">
                      {locale.startsWith("zh")
                        ? "验证码已发送至你的邮箱，10 分钟内有效（新邮箱将自动创建账户）。"
                        : "Verification code sent to your email (valid for 10 min)."}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || !otpEmail.trim() || otpCode.length !== 6}
                    className="w-full h-[46px] rounded-full bg-[#0064E0] hover:bg-[#0057C2] text-white text-[15px] font-semibold transition-colors disabled:opacity-45 !mt-4"
                  >
                    {submitting
                      ? t.auth.loggingIn
                      : locale.startsWith("zh")
                      ? "验证并登录"
                      : "Verify & Log in"}
                  </button>
                </form>
              ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-3">
                <input
                  ref={identifierRef}
                  id="login-identifier"
                  name="username"
                  autoComplete="username"
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  onBlur={(e) => setIdentifier(e.currentTarget.value)}
                  placeholder={t.auth.usernameOrEmail}
                  className="w-full h-[58px] px-4 rounded-[16px] border border-[var(--ig-stroke)] bg-[var(--ig-primary-bg)]/70 text-[15px] text-[var(--ig-primary-text)] placeholder:text-[#686A6E] dark:placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] transition-colors"
                />

                <div className="relative">
                  <input
                    ref={passwordRef}
                    id="login-password"
                    name="password"
                    autoComplete="current-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onBlur={(e) => setPassword(e.currentTarget.value)}
                    placeholder={t.auth.password}
                    className="w-full h-[58px] pl-4 pr-16 rounded-[16px] border border-[var(--ig-stroke)] bg-[var(--ig-primary-bg)]/70 text-[15px] text-[var(--ig-primary-text)] placeholder:text-[#686A6E] dark:placeholder:text-[var(--ig-secondary-text)] outline-none focus:border-[var(--ig-primary-text)] transition-colors"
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

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-[44px] mt-1 rounded-full bg-[#0064E0] hover:bg-[#0057C2] text-white text-[15px] font-semibold transition-colors disabled:opacity-50"
                >
                  {submitting ? t.auth.loggingIn : t.auth.login}
                </button>
              </form>
              )}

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

              <Link
                href="/forgot-password"
                className="mt-5 text-[15px] font-medium text-center text-[#111112] dark:text-[var(--ig-primary-text)] hover:opacity-75"
              >
                {t.auth.forgotPassword}
              </Link>

              {/* Real Alternative Login Methods (Email OTP + Configured OAuth Providers) */}
              <div className="w-full flex items-center gap-3 my-5">
                <span className="h-px flex-1 bg-[var(--ig-separator)]" />
                <span className="text-[12px] font-semibold text-[var(--ig-secondary-text)] uppercase">
                  {t.auth.or}
                </span>
                <span className="h-px flex-1 bg-[var(--ig-separator)]" />
              </div>

              <div className="w-full space-y-2.5">
                {oauthProviders.emailOtp && (
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setLoginMethod((m) => (m === "password" ? "otp" : "password"));
                    }}
                    className="w-full h-[46px] rounded-full border border-[var(--ig-stroke)] bg-[var(--ig-secondary-bg)]/60 hover:bg-[var(--ig-hover-bg)] text-[14.5px] font-semibold text-[var(--ig-primary-text)] inline-flex items-center justify-center gap-2 outline-none active:scale-[0.99] transition-all"
                  >
                    {loginMethod === "password" ? (
                      <>
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#0064E0]">
                          <rect x="2" y="4" width="20" height="16" rx="3" />
                          <polyline points="22 6 12 13 2 6" />
                        </svg>
                        <span>
                          {locale === "zh-TW"
                            ? "使用信箱驗證碼登入"
                            : locale.startsWith("zh")
                            ? "使用邮箱验证码登录"
                            : locale === "ja"
                            ? "メール認証コードでログイン"
                            : locale === "ko"
                            ? "이메일 인증 코드로 로그인"
                            : "Log in with email code"}
                        </span>
                      </>
                    ) : (
                      <span>
                        {locale === "zh-TW"
                          ? "使用帳號密碼登入"
                          : locale.startsWith("zh")
                          ? "使用账号密码登录"
                          : locale === "ja"
                          ? "パスワードでログイン"
                          : locale === "ko"
                          ? "비밀번호로 로그인"
                          : "Log in with password"}
                      </span>
                    )}
                  </button>
                )}

                {oauthProviders.google && (
                  <a
                    href="/api/auth/oauth/google"
                    className="w-full h-[46px] rounded-full border border-[var(--ig-stroke)] bg-[var(--ig-primary-bg)] hover:bg-[var(--ig-hover-bg)] text-[14.5px] font-semibold text-[var(--ig-primary-text)] inline-flex items-center justify-center gap-2.5 outline-none active:scale-[0.99] transition-all"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                    </svg>
                    <span>{locale.startsWith("zh") ? "使用 Google 登录" : "Continue with Google"}</span>
                  </a>
                )}

                {oauthProviders.facebook && (
                  <a
                    href="/api/auth/oauth/facebook"
                    className="w-full h-[46px] rounded-full border border-[var(--ig-stroke)] bg-[var(--ig-primary-bg)] hover:bg-[var(--ig-hover-bg)] text-[14.5px] font-semibold text-[var(--ig-primary-text)] inline-flex items-center justify-center gap-2.5 outline-none active:scale-[0.99] transition-all"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="#1877F2" aria-hidden="true">
                      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                    </svg>
                    <span>{locale.startsWith("zh") ? "用 Facebook 登录" : "Log in with Facebook"}</span>
                  </a>
                )}
              </div>

              <div className="flex-1 lg:hidden min-h-[48px]" />

              <Link
                href="/register"
                className="w-full h-[44px] rounded-full mt-4 lg:mt-10 border border-[#0064E0] text-[#0064E0] hover:bg-[#0064E0]/10 text-[15px] font-medium flex items-center justify-center transition-colors"
              >
                {t.auth.createNewAccount}
              </Link>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Language Selector Footer (Desktop only; mobile has it at top) */}
      <footer className="hidden lg:block border-t border-[var(--ig-separator)] bg-[var(--ig-primary-bg)] py-5 px-4 text-[12px] text-[var(--ig-secondary-text)]">
        <div className="max-w-[1100px] mx-auto flex items-center justify-center">
          <LanguageSelect />
        </div>
      </footer>

      {/* Manage / Switch Saved Profiles Modal (triggered by Top-Right Gear Icon) */}
      {manageOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
          onClick={() => setManageOpen(false)}
        >
          <div
            className="w-full max-w-[380px] rounded-[16px] bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-[48px] px-4 border-b border-[var(--ig-separator)] flex items-center justify-between">
              <div className="w-6" />
              <h3 className="text-[15px] font-semibold">{t.auth.chooseProfile}</h3>
              <button
                type="button"
                onClick={() => setManageOpen(false)}
                aria-label={t.more.back}
                className="w-6 h-6 flex items-center justify-center hover:opacity-70"
              >
                <CloseIcon size={18} />
              </button>
            </div>

            <div className="p-2 max-h-[320px] overflow-y-auto">
              {savedAccounts.map((acc, idx) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => {
                    setSelectedIndex(idx);
                    setManageOpen(false);
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-[10px] hover:bg-[var(--ig-hover-bg)] text-left transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar src={acc.avatarUrl} alt={acc.username} size={42} />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold flex items-center gap-1 truncate">
                        <span className="truncate">{acc.username}</span>
                        {acc.isVerified && <VerifiedBadgeIcon size={12} />}
                      </div>
                      <div className="text-[12px] text-[var(--ig-secondary-text)] truncate">
                        {acc.fullName}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                      idx === selectedIndex
                        ? "bg-[#0064E0] border-[#0064E0] text-white"
                        : "border-[var(--ig-secondary-text)]"
                    }`}
                  >
                    {idx === selectedIndex && (
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
