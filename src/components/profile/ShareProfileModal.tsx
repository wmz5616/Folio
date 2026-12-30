"use client";

import React, { useState } from "react";
import { useApp } from "@/context/AppContext";
import { useModalEffect } from "@/hooks/useModalEffect";
import { CloseIcon } from "@/components/icons/InstagramIcons";
import { RealQrSvg } from "@/components/common/RealQrSvg";

interface ShareProfileModalProps {
  open: boolean;
  username: string;
  fullName?: string;
  avatarUrl?: string;
  onClose: () => void;
}

const QR_THEMES = [
  "from-[#f58529] via-[#dd2a7b] to-[#8134af]",
  "from-[#4f46e5] via-[#3b82f6] to-[#06b6d4]",
  "from-[#10b981] via-[#14b8a6] to-[#0ea5e9]",
  "from-[#f43f5e] via-[#ec4899] to-[#a855f7]",
  "from-[#1f2937] via-[#374151] to-[#111827]",
];

const QR_ACCENTS = [
  "#c2185b",
  "#1d4ed8",
  "#047857",
  "#be185d",
  "#0c1014",
];

export function ShareProfileModal({
  open,
  username,
  fullName,
  onClose,
}: ShareProfileModalProps) {
  const { t } = useApp();
  const [themeIdx, setThemeIdx] = useState(0);
  const [copied, setCopied] = useState(false);

  useModalEffect(open, onClose);

  const profileUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/${encodeURIComponent(username)}`
      : `https://supernanyuan.com/${encodeURIComponent(username)}`;

  if (!open) return null;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(profileUrl);
    } catch {
      // fallback ignore
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `@${username} · Folio`,
          text: fullName ? `${fullName} (@${username})` : `@${username}`,
          url: profileUrl,
        });
        return;
      } catch {
        // user cancelled or unsupported
      }
    }
    await handleCopyLink();
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 ig-backdrop-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-[360px] rounded-[24px] bg-gradient-to-br ${QR_THEMES[themeIdx]} p-6 text-white shadow-2xl ig-modal-in`}
      >
        <div className="flex items-center justify-between mb-4">
          <button
            type="button"
            onClick={() => setThemeIdx((i) => (i + 1) % QR_THEMES.length)}
            className="px-3 py-1 rounded-full bg-white/20 hover:bg-white/30 text-[12px] font-semibold backdrop-blur-sm transition-colors"
          >
            {t.profile.changeColor}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.feed.cancel}
            className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center transition-colors"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        {/* Genuine Scannable QR Card */}
        <div className="bg-white rounded-[20px] p-5 flex flex-col items-center shadow-lg">
          <RealQrSvg
            value={profileUrl}
            fgColor={QR_ACCENTS[themeIdx]}
            className="w-[210px] h-[210px]"
            ariaLabel={`QR code for @${username}`}
          />

          <div
            className="mt-3 text-[17px] font-bold tracking-tight truncate max-w-full"
            style={{ color: QR_ACCENTS[themeIdx] }}
          >
            @{username.toUpperCase()}
          </div>
          {fullName && (
            <div className="text-[12px] text-neutral-500 mt-0.5 truncate max-w-full">
              {fullName}
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleNativeShare}
            className="h-[42px] rounded-[12px] bg-white text-neutral-900 font-semibold text-[14px] hover:bg-white/90 active:scale-[0.98] transition-all"
          >
            {t.profile.shareProfile}
          </button>
          <button
            type="button"
            onClick={handleCopyLink}
            className="h-[42px] rounded-[12px] bg-white/20 hover:bg-white/30 text-white font-semibold text-[14px] backdrop-blur-sm active:scale-[0.98] transition-all"
          >
            {copied ? t.feed.profileLinkCopied : t.feed.copyProfileLink}
          </button>
        </div>
      </div>
    </div>
  );
}
