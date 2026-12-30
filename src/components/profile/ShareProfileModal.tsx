"use client";

import React, { useState, useMemo } from "react";
import { useApp } from "@/context/AppContext";
import { useModalEffect } from "@/hooks/useModalEffect";
import { CloseIcon } from "@/components/icons/InstagramIcons";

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
  "#dd2a7b",
  "#3b82f6",
  "#10b981",
  "#ec4899",
  "#111827",
];

/**
 * Deterministic 21x21 QR-style matrix with standard 7x7 finder patterns
 * + timing patterns + seeded data modules derived from profile URL.
 */
function buildQrMatrix(seedStr: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false)
  );
  const reserved: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false)
  );

  const drawFinder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        reserved[rr][cc] = true;
        if (r === -1 || r === 7 || c === -1 || c === 7) {
          grid[rr][cc] = false;
        } else if (
          r === 0 ||
          r === 6 ||
          c === 0 ||
          c === 6 ||
          (r >= 2 && r <= 4 && c >= 2 && c <= 4)
        ) {
          grid[rr][cc] = true;
        } else {
          grid[rr][cc] = false;
        }
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    reserved[6][i] = true;
    reserved[i][6] = true;
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }

  // Reserve center 5x5 for brand emblem
  for (let r = 8; r <= 12; r++) {
    for (let c = 8; c <= 12; c++) {
      reserved[r][c] = true;
      grid[r][c] = false;
    }
  }

  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (reserved[r][c]) continue;
      hash ^= (r * 31 + c * 17 + 7) & 0xff;
      hash = Math.imul(hash, 16777619);
      grid[r][c] = ((hash >>> 16) & 1) === 1;
    }
  }

  return grid;
}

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
      : `/${encodeURIComponent(username)}`;

  const matrix = useMemo(() => buildQrMatrix(`folio:${username.toLowerCase()}`), [username]);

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

        {/* QR Card */}
        <div className="bg-white rounded-[20px] p-5 flex flex-col items-center shadow-lg">
          <div className="relative w-[210px] h-[210px]">
            <svg
              viewBox="0 0 21 21"
              className="w-full h-full"
              shapeRendering="crispEdges"
              aria-label={`QR code for @${username}`}
            >
              <rect width="21" height="21" fill="#ffffff" />
              {matrix.map((row, r) =>
                row.map((cell, c) =>
                  cell ? (
                    <rect
                      key={`${r}-${c}`}
                      x={c}
                      y={r}
                      width={0.96}
                      height={0.96}
                      rx={0.22}
                      fill={QR_ACCENTS[themeIdx]}
                    />
                  ) : null
                )
              )}
            </svg>
            <div
              className="absolute inset-0 flex items-center justify-center pointer-events-none"
            >
              <div
                className="w-10 h-10 rounded-xl bg-white shadow flex items-center justify-center font-bold text-[18px]"
                style={{ color: QR_ACCENTS[themeIdx] }}
              >
                @
              </div>
            </div>
          </div>

          <div
            className="mt-4 text-[17px] font-bold tracking-tight truncate max-w-full"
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
