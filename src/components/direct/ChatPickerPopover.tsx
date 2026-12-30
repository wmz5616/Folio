"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useApp } from "@/context/AppContext";
import {
  CHAT_EMOJIS,
  CHAT_STICKERS,
  EMOJI_CATEGORIES,
  type EmojiCategoryId,
  type StickerCategoryId,
} from "@/lib/chat-assets";
import { SearchIcon, CloseIcon } from "@/components/icons/InstagramIcons";
import { HiFiEmoji } from "@/components/common/HiFiEmoji";
import { StickerArtwork } from "./StickerArtwork";

const RECENT_EMOJIS_KEY = "ig-recent-emojis";
const RECENT_STICKERS_KEY = "ig-recent-stickers";

export type ChatPickerTab = "emoji" | "sticker" | "gif";

interface GifSearchItem {
  id: string;
  label: string;
  url: string;
  previewUrl: string;
  source: "tenor" | "local";
}

interface ChatPickerPopoverProps {
  open: boolean;
  tab: ChatPickerTab;
  onTabChange: (tab: ChatPickerTab) => void;
  onSelectEmoji: (emoji: string) => void;
  onSelectSticker: (stickerId: string) => void;
  onSelectGif?: (gifUrl: string) => void;
  onClose: () => void;
  compact?: boolean;
}

export function ChatPickerPopover({
  open,
  tab,
  onTabChange,
  onSelectEmoji,
  onSelectSticker,
  onSelectGif,
  onClose,
  compact = false,
}: ChatPickerPopoverProps) {
  const { t } = useApp();
  const [query, setQuery] = useState("");
  const [emojiCategory, setEmojiCategory] = useState<EmojiCategoryId>("smileys");
  const [stickerCategory, setStickerCategory] = useState<StickerCategoryId>("all");
  const [recentEmojis, setRecentEmojis] = useState<string[]>([]);
  const [recentStickers, setRecentStickers] = useState<string[]>([]);
  const [gifItems, setGifItems] = useState<GifSearchItem[]>([]);
  const [gifLoading, setGifLoading] = useState(false);
  const [brokenGifIds, setBrokenGifIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open || tab !== "gif") return;
    let cancelled = false;
    setGifLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/gifs/search?q=${encodeURIComponent(query.trim())}`,
          { cache: "no-store" }
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data.items)) {
          setGifItems(data.items);
          setBrokenGifIds({});
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setGifLoading(false);
      }
    }, query.trim() ? 220 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, tab, query]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    try {
      const rawE = localStorage.getItem(RECENT_EMOJIS_KEY);
      if (rawE) {
        const parsed = JSON.parse(rawE);
        if (Array.isArray(parsed)) setRecentEmojis(parsed.slice(0, 16));
      }
      const rawS = localStorage.getItem(RECENT_STICKERS_KEY);
      if (rawS) {
        const parsed = JSON.parse(rawS);
        if (Array.isArray(parsed)) setRecentStickers(parsed.slice(0, 6));
      }
    } catch {
      // ignore storage errors
    }
  }, [open]);

  const recordRecentEmoji = (emoji: string) => {
    setRecentEmojis((prev) => {
      const next = [emoji, ...prev.filter((e) => e !== emoji)].slice(0, 16);
      try {
        localStorage.setItem(RECENT_EMOJIS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    onSelectEmoji(emoji);
  };

  const recordRecentSticker = (stickerId: string) => {
    setRecentStickers((prev) => {
      const next = [stickerId, ...prev.filter((id) => id !== stickerId)].slice(0, 6);
      try {
        localStorage.setItem(RECENT_STICKERS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    onSelectSticker(stickerId);
  };

  const q = query.trim().toLowerCase();

  const filteredEmojis = useMemo(() => {
    if (q) {
      return CHAT_EMOJIS.filter(
        (e) => e.char.includes(q) || e.keywords.toLowerCase().includes(q)
      );
    }
    return CHAT_EMOJIS.filter((e) => e.category === emojiCategory);
  }, [q, emojiCategory]);

  const filteredStickers = useMemo(() => {
    return CHAT_STICKERS.filter((s) => {
      if (q) {
        return (
          s.label.toLowerCase().includes(q) ||
          s.keywords.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q)
        );
      }
      if (stickerCategory === "all") return true;
      return s.category === stickerCategory;
    });
  }, [q, stickerCategory]);

  const visibleGifs = useMemo(
    () => gifItems.filter((g) => !brokenGifIds[g.id]),
    [gifItems, brokenGifIds]
  );

  if (!open) return null;

  const stickerCats: Array<{ id: StickerCategoryId; label: string }> = [
    { id: "all", label: t.direct.stickerCatAll },
    { id: "popular", label: t.direct.stickerCatPopular },
    { id: "cute", label: t.direct.stickerCatCute },
    { id: "mood", label: t.direct.stickerCatMood },
    { id: "vibe", label: t.direct.stickerCatVibe },
  ];

  return (
    <div
      role="dialog"
      aria-label={tab === "emoji" ? t.direct.emojiTab : t.direct.stickerTab}
      className={`absolute ${
        compact
          ? "bottom-[54px] left-2 right-2 h-[min(310px,46dvh)]"
          : "bottom-[64px] inset-x-2 sm:inset-x-3 md:inset-x-auto md:left-5 md:w-[348px] h-[min(360px,48dvh)]"
      } rounded-[18px] bg-[var(--ig-menu-bg)] border border-[var(--ig-subtle-border)] flex flex-col overflow-hidden z-30`}
      style={{ boxShadow: "var(--ig-shadow)" }}
    >
      {/* Top Tab Bar: Emoji | Stickers + Close */}
      <div className="h-[42px] px-2 border-b border-[var(--ig-elevated-separator)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1 flex-1">
          <button
            type="button"
            onClick={() => {
              onTabChange("emoji");
              setQuery("");
            }}
            className={`flex-1 h-[32px] rounded-[10px] text-[13px] font-semibold transition-colors ${
              tab === "emoji"
                ? "bg-[var(--ig-secondary-bg)] text-[var(--ig-primary-text)]"
                : "text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
            }`}
          >
            {t.direct.emojiTab}
          </button>
          <button
            type="button"
            onClick={() => {
              onTabChange("sticker");
              setQuery("");
            }}
            className={`flex-1 h-[32px] rounded-[10px] text-[13px] font-semibold transition-colors ${
              tab === "sticker"
                ? "bg-[var(--ig-secondary-bg)] text-[var(--ig-primary-text)]"
                : "text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
            }`}
          >
            {t.direct.stickerTab}
          </button>
          {onSelectGif && (
            <button
              type="button"
              onClick={() => {
                onTabChange("gif");
                setQuery("");
              }}
              className={`flex-1 h-[32px] rounded-[10px] text-[13px] font-semibold transition-colors ${
                tab === "gif"
                  ? "bg-[var(--ig-secondary-bg)] text-[var(--ig-primary-text)]"
                  : "text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
              }`}
            >
              GIF
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.feed.cancel}
          className="w-7 h-7 ml-1 rounded-full flex items-center justify-center text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
        >
          <CloseIcon size={14} />
        </button>
      </div>

      {/* Search Input */}
      <div className="px-2.5 pt-2 pb-1.5 shrink-0">
        <div className="h-[34px] rounded-[10px] bg-[var(--ig-secondary-bg)] px-2.5 flex items-center gap-2">
          <SearchIcon size={14} className="text-[var(--ig-secondary-text)] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              tab === "emoji"
                ? t.direct.searchEmoji
                : tab === "gif"
                ? t.direct.searchGif
                : t.direct.searchSticker
            }
            className="w-full bg-transparent text-[13px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t.feed.cancel}
              className="text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
            >
              <CloseIcon size={11} />
            </button>
          )}
        </div>
      </div>

      {tab === "emoji" ? (
        <>
          {/* Emoji Grid */}
          <div className="flex-1 overflow-y-auto px-2.5 py-1.5 space-y-2.5">
            {!q && recentEmojis.length > 0 && (
              <div>
                <div className="text-[11px] font-semibold text-[var(--ig-secondary-text)] px-1 mb-1">
                  {t.direct.recentUsed}
                </div>
                <div className="grid grid-cols-7 sm:grid-cols-8 gap-0.5">
                  {recentEmojis.map((em) => (
                    <button
                      key={`rec-${em}`}
                      type="button"
                      onClick={() => recordRecentEmoji(em)}
                      className="h-9 rounded-[8px] hover:bg-[var(--ig-hover-bg)] active:scale-90 flex items-center justify-center transition-transform"
                    >
                      <HiFiEmoji emoji={em} size={23} />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {filteredEmojis.length === 0 ? (
              <div className="py-12 text-center text-[13px] text-[var(--ig-secondary-text)]">
                {t.explore.noResults}
              </div>
            ) : (
              <div className="grid grid-cols-7 sm:grid-cols-8 gap-0.5">
                {filteredEmojis.map((item) => (
                  <button
                    key={`${item.category}-${item.char}`}
                    type="button"
                    onClick={() => recordRecentEmoji(item.char)}
                    className="h-9 rounded-[8px] hover:bg-[var(--ig-hover-bg)] active:scale-90 flex items-center justify-center transition-transform"
                  >
                    <HiFiEmoji emoji={item.char} size={23} />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Emoji Category Dock */}
          {!q && (
            <div className="h-[38px] px-2 border-t border-[var(--ig-elevated-separator)] grid grid-cols-6 items-center shrink-0">
              {EMOJI_CATEGORIES.map((cat) => {
                const active = emojiCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setEmojiCategory(cat.id)}
                    className={`h-[30px] rounded-[8px] flex items-center justify-center transition-colors ${
                      active
                        ? "bg-[var(--ig-secondary-bg)]"
                        : "opacity-60 hover:opacity-100 hover:bg-[var(--ig-hover-bg)]"
                    }`}
                  >
                    <HiFiEmoji emoji={cat.icon} size={18} />
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : tab === "gif" ? (
        <div className="flex-1 overflow-y-auto px-2.5 py-1.5">
          {gifLoading && visibleGifs.length === 0 ? (
            <div className="grid grid-cols-2 gap-2 pb-2">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="aspect-[4/3] rounded-[12px] ig-skeleton" />
              ))}
            </div>
          ) : visibleGifs.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-[var(--ig-secondary-text)]">
              {t.explore.noResults}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 pb-2">
              {visibleGifs.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    onSelectGif?.(g.url);
                    onClose();
                  }}
                  className="relative aspect-[4/3] rounded-[12px] overflow-hidden bg-[var(--ig-secondary-bg)] hover:opacity-90 active:scale-95 transition-transform"
                >
                  <img
                    src={g.previewUrl || g.url}
                    alt={g.label}
                    loading="lazy"
                    onError={() =>
                      setBrokenGifIds((prev) => ({ ...prev, [g.id]: true }))
                    }
                    className="w-full h-full object-cover"
                  />
                  {g.source === "tenor" && (
                    <span className="absolute bottom-1 left-1.5 px-1.5 py-0.5 rounded bg-black/55 text-white text-[10px] font-semibold max-w-[85%] truncate">
                      {g.label}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Sticker Category Filter Pills */}
          {!q && (
            <div
              onWheel={(e) => {
                if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                  e.currentTarget.scrollLeft += e.deltaY;
                }
              }}
              className="px-2.5 pb-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0"
            >
              {stickerCats.map((c) => {
                const active = stickerCategory === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setStickerCategory(c.id)}
                    className={`h-[26px] px-2.5 rounded-full text-[12px] font-semibold shrink-0 transition-colors ${
                      active
                        ? "bg-[var(--ig-primary-text)] text-[var(--ig-primary-bg)]"
                        : "bg-[var(--ig-secondary-bg)] text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Sticker Grid */}
          <div className="flex-1 overflow-y-auto px-2.5 py-1.5 space-y-3">
            {!q && stickerCategory === "all" && recentStickers.length > 0 && (
              <div>
                <div className="text-[11px] font-semibold text-[var(--ig-secondary-text)] px-1 mb-1.5">
                  {t.direct.recentUsed}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {recentStickers.map((sid) => (
                    <button
                      key={`rec-stk-${sid}`}
                      type="button"
                      onClick={() => recordRecentSticker(sid)}
                      className="p-2 rounded-[14px] hover:bg-[var(--ig-hover-bg)] active:scale-95 flex items-center justify-center transition-transform"
                    >
                      <StickerArtwork stickerId={sid} size={compact ? 64 : 74} />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {filteredStickers.length === 0 ? (
              <div className="py-12 text-center text-[13px] text-[var(--ig-secondary-text)]">
                {t.explore.noResults}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 pb-2">
                {filteredStickers.map((stk) => (
                  <button
                    key={stk.id}
                    type="button"
                    onClick={() => recordRecentSticker(stk.id)}
                    title={stk.label}
                    className="p-2 rounded-[14px] hover:bg-[var(--ig-hover-bg)] active:scale-95 flex flex-col items-center justify-center gap-1 transition-transform"
                  >
                    <StickerArtwork stickerId={stk.id} size={compact ? 64 : 74} />
                    <span className="text-[11px] text-[var(--ig-secondary-text)] truncate max-w-full">
                      {stk.label}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
