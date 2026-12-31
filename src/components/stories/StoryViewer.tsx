"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { fmt } from "@/i18n";
import { UserAvatar } from "@/components/common/UserAvatar";
import { HiFiEmoji, EmojiText } from "@/components/common/HiFiEmoji";
import { HiFiEmojiInput } from "@/components/common/HiFiEmojiInput";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { StoryOverlayLayer } from "@/components/stories/StoryOverlayLayer";
import {
  InstagramWordmark,
  CloseIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  HeartIcon,
  ShareIcon,
  VerifiedBadgeIcon,
  AudioOnIcon,
  AudioOffIcon,
} from "@/components/icons/InstagramIcons";
import { formatRelativeTime } from "@/lib/format";
import type { StoryGroupDTO } from "@/types/instagram";

interface StoryViewerProps {
  groups: StoryGroupDTO[];
  initialGroupIndex: number;
  onClose: () => void;
  onStoryUpdated: () => void;
}

interface StoryViewerItem {
  user: {
    id: string;
    username: string;
    fullName: string;
    avatarUrl: string;
    isVerified: boolean;
  };
  liked: boolean;
  viewedAt: string;
}

interface FloatingReaction {
  id: number;
  emoji: string;
  offsetX: number;
  delayMs: number;
}

const QUICK_REACTIONS = ["❤️", "😂", "😮", "😍", "👏", "🔥"];

export function StoryViewer({
  groups,
  initialGroupIndex,
  onClose,
  onStoryUpdated,
}: StoryViewerProps) {
  const { user, t, locale } = useApp();
  const [groupIdx, setGroupIdx] = useState(initialGroupIndex);
  const [storyIdx, setStoryIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [overlayInteracting, setOverlayInteracting] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [showQuickReactions, setShowQuickReactions] = useState(false);
  const [muted, setMuted] = useState(true);
  const [replyText, setReplyText] = useState("");
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [deletingStory, setDeletingStory] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [manualPaused, setManualPaused] = useState(false);
  const [swipeX, setSwipeX] = useState(0);
  const [swipeY, setSwipeY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);

  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewersLoading, setViewersLoading] = useState(false);
  const [viewersCache, setViewersCache] = useState<
    Record<string, { viewCount: number; viewers: StoryViewerItem[] }>
  >({});

  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mouseHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mouseHeldRef = useRef(false);
  const suppressNextClickRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reactionIdRef = useRef(0);
  const touchStartRef = useRef<{
    x: number;
    y: number;
    held: boolean;
    moved: boolean;
    axis: "x" | "y" | null;
  } | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const currentGroup = groups[groupIdx];
  const currentStory = currentGroup?.stories[storyIdx];
  const isOwnStory = Boolean(user && currentGroup && currentGroup.user.id === user.id);

  const isLiked = currentStory
    ? likedMap[currentStory.id] ?? currentStory.isLiked
    : false;

  const effectivePaused =
    manualPaused ||
    isHolding ||
    overlayInteracting ||
    inputFocused ||
    showQuickReactions ||
    viewersOpen ||
    deleteConfirmOpen ||
    isDragging;

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 2000);
  }, []);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (mouseHoldTimerRef.current) clearTimeout(mouseHoldTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const goNext = useCallback(() => {
    if (!currentGroup) return;
    setShowQuickReactions(false);
    setViewersOpen(false);
    if (storyIdx < currentGroup.stories.length - 1) {
      setStoryIdx((i) => i + 1);
      setProgress(0);
    } else if (groupIdx < groups.length - 1) {
      setGroupIdx((g) => g + 1);
      setStoryIdx(0);
      setProgress(0);
    } else {
      onClose();
    }
  }, [currentGroup, storyIdx, groupIdx, groups.length, onClose]);

  const goPrev = useCallback(() => {
    setShowQuickReactions(false);
    setViewersOpen(false);
    if (storyIdx > 0) {
      setStoryIdx((i) => i - 1);
      setProgress(0);
    } else if (groupIdx > 0) {
      const prevGroup = groups[groupIdx - 1];
      setGroupIdx((g) => g - 1);
      setStoryIdx(Math.max(0, prevGroup.stories.length - 1));
      setProgress(0);
    }
  }, [storyIdx, groupIdx, groups]);

  const switchGroup = useCallback(
    (delta: number) => {
      const targetIdx = groupIdx + delta;
      setShowQuickReactions(false);
      setViewersOpen(false);
      if (targetIdx >= 0 && targetIdx < groups.length) {
        setGroupIdx(targetIdx);
        setStoryIdx(0);
        setProgress(0);
      } else if (targetIdx >= groups.length) {
        onClose();
      }
    },
    [groupIdx, groups.length, onClose]
  );

  useEffect(() => {
    if (!currentStory || !user) return;
    fetch(`/api/stories/${currentStory.id}/view`, { method: "POST" })
      .then(() => onStoryUpdated())
      .catch(() => {});
  }, [currentStory?.id, user]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = muted;
    if (effectivePaused) {
      vid.pause();
    } else {
      vid.play().catch(() => {});
    }
  }, [effectivePaused, muted, currentStory?.id]);

  useEffect(() => {
    if (effectivePaused || !currentStory) return;
    // Video stories sync progress directly from <video> timeupdate & ended events
    if (currentStory.mediaType === "VIDEO") return;
    const stepMs = 50;
    const increment = (stepMs / 5500) * 100;
    const timer = setInterval(() => {
      setProgress((prev) => {
        if (prev + increment >= 100) {
          goNext();
          return 0;
        }
        return prev + increment;
      });
    }, stepMs);
    return () => clearInterval(timer);
  }, [effectivePaused, currentStory, goNext]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (deleteConfirmOpen) return;
      if (e.key === "Escape") {
        if (viewersOpen) {
          setViewersOpen(false);
        } else {
          onClose();
        }
      }
      if (!inputFocused && !viewersOpen) {
        if (e.key === "ArrowRight") goNext();
        if (e.key === "ArrowLeft") goPrev();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, goNext, goPrev, inputFocused, viewersOpen, deleteConfirmOpen]);

  const loadViewers = useCallback(async (storyId: string) => {
    setViewersLoading(true);
    try {
      const res = await fetch(`/api/stories/${storyId}/viewers`);
      if (res.ok) {
        const data = await res.json();
        setViewersCache((prev) => ({
          ...prev,
          [storyId]: {
            viewCount: typeof data.viewCount === "number" ? data.viewCount : 0,
            viewers: Array.isArray(data.viewers) ? data.viewers : [],
          },
        }));
      }
    } catch {
      // ignore network error
    } finally {
      setViewersLoading(false);
    }
  }, []);

  const openViewersSheet = () => {
    if (!currentStory || !isOwnStory) return;
    setViewersOpen(true);
    loadViewers(currentStory.id);
  };

  const toggleLike = async () => {
    if (!currentStory || !user) return;
    const next = !isLiked;
    setLikedMap((prev) => ({ ...prev, [currentStory.id]: next }));
    await fetch(`/api/stories/${currentStory.id}/view`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ toggleLike: true }),
    }).catch(() => {});
  };

  const sendStoryMessage = async (content: string) => {
    if (!user || !currentGroup || !currentStory || isOwnStory) return false;
    const convRes = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetUserId: currentGroup.user.id }),
    });
    if (!convRes.ok) return false;
    const { conversationId } = await convRes.json();
    const msgRes = await fetch(`/api/conversations/${conversationId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content,
        storyId: currentStory.id,
        messageType: "STORY_REPLY",
      }),
    });
    return msgRes.ok;
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replyText.trim();
    if (!trimmed || !user || !currentGroup || !currentStory || isOwnStory) return;

    const ok = await sendStoryMessage(trimmed);
    if (ok) {
      setReplyText("");
      setShowQuickReactions(false);
      showToast(fmt(t.stories.replySent, { username: currentGroup.user.username }));
    }
  };

  const triggerFloatingEmoji = (emoji: string) => {
    const batch: FloatingReaction[] = [
      { id: ++reactionIdRef.current, emoji, offsetX: -28, delayMs: 0 },
      { id: ++reactionIdRef.current, emoji, offsetX: 4, delayMs: 70 },
      { id: ++reactionIdRef.current, emoji, offsetX: 30, delayMs: 140 },
    ];
    setFloatingReactions((prev) => [...prev, ...batch]);
    setTimeout(() => {
      const ids = new Set(batch.map((b) => b.id));
      setFloatingReactions((prev) => prev.filter((item) => !ids.has(item.id)));
    }, 1150);
  };

  const handleQuickReaction = async (emoji: string) => {
    if (!user || !currentGroup || !currentStory || isOwnStory) return;
    triggerFloatingEmoji(emoji);
    setShowQuickReactions(false);

    if (emoji === "❤️" && !isLiked) {
      toggleLike();
    }

    const ok = await sendStoryMessage(emoji);
    if (ok) {
      showToast(
        fmt(t.stories.reactionSent, {
          username: currentGroup.user.username,
          emoji,
        })
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!currentStory || deletingStory) return;
    setDeletingStory(true);
    try {
      const res = await fetch(`/api/stories/${currentStory.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setDeleteConfirmOpen(false);
        onStoryUpdated();
        goNext();
      }
    } finally {
      setDeletingStory(false);
    }
  };

  if (!currentGroup || !currentStory) return null;

  const prevGroup = groupIdx > 0 ? groups[groupIdx - 1] : null;
  const nextGroup = groupIdx < groups.length - 1 ? groups[groupIdx + 1] : null;
  const cachedViewers = viewersCache[currentStory.id];
  const displayViewCount = cachedViewers?.viewCount ?? currentStory.viewCount;
  const previewViewers = cachedViewers?.viewers.slice(0, 3) ?? [];

  const cardTransform =
    swipeY > 0
      ? {
          transform: `translateY(${swipeY}px) scale(${Math.max(0.88, 1 - swipeY / 1000)})`,
          borderRadius: "16px",
        }
      : swipeX !== 0
        ? {
            transform: `translateX(${swipeX}px) scale(${Math.max(0.94, 1 - Math.abs(swipeX) / 2400)})`,
            borderRadius: "12px",
          }
        : undefined;

  const viewerContent = (
    <div className="fixed inset-0 z-[95] bg-[#1a1a1a] ig-backdrop-in flex items-center justify-center select-none">
      <style>{`
        @keyframes igStoryFloatUp {
          0% {
            opacity: 0;
            transform: translate(-50%, 0) scale(0.6);
          }
          18% {
            opacity: 1;
            transform: translate(-50%, -26px) scale(1.22);
          }
          100% {
            opacity: 0;
            transform: translate(-50%, -190px) scale(0.95);
          }
        }
      `}</style>

      <div className="hidden md:block fixed top-5 left-6 text-white z-20">
        <InstagramWordmark height={30} />
      </div>

      <button
        type="button"
        onClick={onClose}
        aria-label={t.feed.cancel}
        className="hidden md:block fixed top-5 right-6 text-white/90 hover:text-white p-2 z-20"
      >
        <CloseIcon size={26} />
      </button>

      <div className="flex items-center justify-center md:gap-8 w-full max-w-[1200px] px-0 md:px-4 h-full md:h-auto">
        <div className="hidden lg:flex w-[190px] justify-end">
          {prevGroup && (
            <button
              type="button"
              onClick={() => switchGroup(-1)}
              className="relative w-[170px] h-[300px] rounded-xl overflow-hidden opacity-60 hover:opacity-80 transition-opacity"
            >
              {prevGroup.stories[0]?.mediaType === "VIDEO" ? (
                <video
                  src={prevGroup.stories[0]?.mediaUrl}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover"
                />
              ) : (
                <img
                  src={prevGroup.stories[0]?.mediaUrl}
                  alt={prevGroup.user.username}
                  className="w-full h-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-black/45 flex flex-col items-center justify-center gap-2 text-white">
                <UserAvatar
                  src={prevGroup.user.avatarUrl}
                  alt={prevGroup.user.username}
                  size={48}
                  hasStory
                  hasUnreadStory={prevGroup.hasUnread}
                />
                <span className="text-xs font-semibold truncate max-w-[140px]">
                  {prevGroup.user.username}
                </span>
              </div>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={goPrev}
          disabled={groupIdx === 0 && storyIdx === 0}
          className="hidden sm:flex w-8 h-8 rounded-full bg-white/25 hover:bg-white/40 text-white items-center justify-center disabled:opacity-20 shrink-0"
        >
          <ChevronLeftIcon size={18} />
        </button>

        <div
          onTouchStart={(e) => {
            const target = e.target as HTMLElement | null;
            if (viewersOpen || target?.closest("button, a, input, form, [data-story-interactive]")) {
              return;
            }
            const t0 = e.touches[0];
            touchStartRef.current = {
              x: t0.clientX,
              y: t0.clientY,
              held: false,
              moved: false,
              axis: null,
            };
            holdTimerRef.current = setTimeout(() => {
              if (touchStartRef.current && !touchStartRef.current.moved) {
                touchStartRef.current.held = true;
                setIsHolding(true);
              }
            }, 180);
          }}
          onTouchMove={(e) => {
            const start = touchStartRef.current;
            if (!start) return;
            const t0 = e.touches[0];
            const dx = t0.clientX - start.x;
            const dy = t0.clientY - start.y;
            if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
              start.moved = true;
              if (holdTimerRef.current) {
                clearTimeout(holdTimerRef.current);
                holdTimerRef.current = null;
              }
            }
            if (start.held) return;

            if (!start.axis) {
              if (dy > 14 && Math.abs(dy) > Math.abs(dx) * 1.15) {
                start.axis = "y";
                setIsDragging(true);
              } else if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.15) {
                start.axis = "x";
                setIsDragging(true);
              }
            }

            if (start.axis === "y" && dy > 0) {
              setSwipeY(Math.min(240, dy));
              setSwipeX(0);
            } else if (start.axis === "x") {
              const resisted = dx > 0 && groupIdx === 0 ? dx * 0.28 : dx;
              setSwipeX(Math.max(-180, Math.min(180, resisted)));
              setSwipeY(0);
            }
          }}
          onTouchEnd={(e) => {
            if (holdTimerRef.current) {
              clearTimeout(holdTimerRef.current);
              holdTimerRef.current = null;
            }
            const start = touchStartRef.current;
            touchStartRef.current = null;
            setIsDragging(false);
            if (!start) return;

            if (start.held) {
              setIsHolding(false);
              suppressNextClickRef.current = true;
              setSwipeX(0);
              setSwipeY(0);
              return;
            }

            const t0 = e.changedTouches[0];
            const dx = t0.clientX - start.x;
            const dy = t0.clientY - start.y;
            setSwipeX(0);
            setSwipeY(0);

            if (start.axis === "y" && dy > 90 && Math.abs(dy) > Math.abs(dx)) {
              suppressNextClickRef.current = true;
              onClose();
              return;
            }
            if (start.axis === "x") {
              suppressNextClickRef.current = true;
              if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy)) {
                if (dx < 0) {
                  switchGroup(1);
                } else if (groupIdx > 0) {
                  switchGroup(-1);
                }
              }
            }
          }}
          onTouchCancel={() => {
            if (holdTimerRef.current) {
              clearTimeout(holdTimerRef.current);
              holdTimerRef.current = null;
            }
            touchStartRef.current = null;
            setIsHolding(false);
            setIsDragging(false);
            setSwipeX(0);
            setSwipeY(0);
          }}
          onMouseDown={(e) => {
            if (e.button !== 0 || viewersOpen) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest("button, a, input, form, [data-story-interactive]")) return;
            mouseHeldRef.current = false;
            mouseHoldTimerRef.current = setTimeout(() => {
              mouseHeldRef.current = true;
              setIsHolding(true);
            }, 180);
          }}
          onMouseUp={() => {
            if (mouseHoldTimerRef.current) {
              clearTimeout(mouseHoldTimerRef.current);
              mouseHoldTimerRef.current = null;
            }
            if (mouseHeldRef.current) {
              mouseHeldRef.current = false;
              suppressNextClickRef.current = true;
              setIsHolding(false);
            }
          }}
          onMouseLeave={() => {
            if (mouseHoldTimerRef.current) {
              clearTimeout(mouseHoldTimerRef.current);
              mouseHoldTimerRef.current = null;
            }
            if (mouseHeldRef.current) {
              mouseHeldRef.current = false;
              setIsHolding(false);
            }
          }}
          style={cardTransform}
          className={`relative w-full md:max-w-[420px] h-[100dvh] md:h-[92vh] md:max-h-[780px] rounded-none md:rounded-xl overflow-hidden bg-black shadow-2xl flex flex-col ig-modal-in ${
            isDragging ? "" : "transition-transform duration-200 ease-out"
          }`}
        >
          {currentStory.mediaType === "VIDEO" ? (
            <video
              ref={videoRef}
              src={currentStory.mediaUrl}
              autoPlay
              muted={muted}
              playsInline
              onTimeUpdate={(e) => {
                const vid = e.currentTarget;
                if (vid.duration && Number.isFinite(vid.duration) && vid.duration > 0) {
                  setProgress(Math.min(100, (vid.currentTime / vid.duration) * 100));
                }
              }}
              onEnded={() => {
                setProgress(100);
                goNext();
              }}
              style={{ filter: currentStory.overlays?.filterCss || undefined }}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <img
              src={currentStory.mediaUrl}
              alt={currentStory.caption || currentGroup.user.username}
              style={{ filter: currentStory.overlays?.filterCss || undefined }}
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}

          {currentStory.overlays && (
            <StoryOverlayLayer
              storyId={currentStory.id}
              overlays={currentStory.overlays}
              interactions={currentStory.interactions}
              isOwnStory={isOwnStory}
              onCloseViewer={onClose}
              onInteractingChange={setOverlayInteracting}
              onNotify={showToast}
            />
          )}

          {/* Top bar (fades out while holding to view cleanly) */}
          <div
            className={`absolute top-0 left-0 right-0 px-3.5 pb-3.5 bg-gradient-to-b from-black/70 via-black/30 to-transparent z-20 transition-opacity duration-200 ${
              isHolding ? "opacity-0 pointer-events-none" : "opacity-100"
            }`}
            style={{ paddingTop: "calc(14px + env(safe-area-inset-top, 0px))" }}
          >
            <div className="flex gap-1 mb-3">
              {currentGroup.stories.map((st, idx) => (
                <div
                  key={st.id}
                  className="h-[2.5px] flex-1 rounded-full bg-white/35 overflow-hidden"
                >
                  <div
                    className="h-full bg-white transition-[width] duration-75"
                    style={{
                      width:
                        idx < storyIdx
                          ? "100%"
                          : idx === storyIdx
                            ? `${progress}%`
                            : "0%",
                    }}
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between text-white">
              <Link
                href={`/${encodeURIComponent(currentGroup.user.username)}`}
                onClick={onClose}
                className="flex items-center gap-2.5 min-w-0"
              >
                <UserAvatar
                  src={currentGroup.user.avatarUrl}
                  alt={currentGroup.user.username}
                  size={32}
                />
                <span className="text-sm font-semibold truncate">
                  {currentGroup.user.username}
                </span>
                {currentGroup.user.isVerified && <VerifiedBadgeIcon size={13} />}
                <span className="text-xs text-white/75">
                  {formatRelativeTime(currentStory.createdAt, locale)}
                </span>
              </Link>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setManualPaused((p) => !p)}
                  aria-label={manualPaused ? "Play" : "Pause"}
                  className="w-8 h-8 rounded-full hover:bg-white/15 active:scale-95 text-white/95 flex items-center justify-center transition-all drop-shadow"
                >
                  {manualPaused ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                      <polygon points="6 4 20 12 6 20 6 4" />
                    </svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="6" y="4" width="4" height="16" rx="1" />
                      <rect x="14" y="4" width="4" height="16" rx="1" />
                    </svg>
                  )}
                </button>
                {currentStory.mediaType === "VIDEO" && (
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    aria-label={muted ? "Unmute" : "Mute"}
                    className="w-8 h-8 rounded-full hover:bg-white/15 active:scale-95 text-white/95 flex items-center justify-center transition-all drop-shadow"
                  >
                    {muted ? <AudioOffIcon size={16} /> : <AudioOnIcon size={16} />}
                  </button>
                )}
                {isOwnStory && (
                  <button
                    type="button"
                    disabled={deletingStory}
                    onClick={() => setDeleteConfirmOpen(true)}
                    aria-label={t.auth.deleteStory}
                    className="w-8 h-8 rounded-full hover:bg-white/15 active:scale-95 text-white/95 flex items-center justify-center disabled:opacity-50 transition-all drop-shadow"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <circle cx="5" cy="12" r="2" />
                      <circle cx="12" cy="12" r="2" />
                      <circle cx="19" cy="12" r="2" />
                    </svg>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t.feed.cancel}
                  className="md:hidden w-8 h-8 rounded-full hover:bg-white/15 active:opacity-60 text-white/95 flex items-center justify-center drop-shadow"
                >
                  <CloseIcon size={20} />
                </button>
              </div>
            </div>
          </div>

          {/* Left 30% / Right 70% tap zones (hold anywhere pauses without tap conflict) */}
          <div className="absolute inset-y-20 inset-x-0 flex z-10">
            <div
              className="w-[30%] h-full cursor-pointer"
              onClick={() => {
                if (suppressNextClickRef.current) {
                  suppressNextClickRef.current = false;
                  return;
                }
                if (showQuickReactions) {
                  setShowQuickReactions(false);
                  return;
                }
                goPrev();
              }}
            />
            <div
              className="w-[70%] h-full cursor-pointer"
              onClick={() => {
                if (suppressNextClickRef.current) {
                  suppressNextClickRef.current = false;
                  return;
                }
                if (showQuickReactions) {
                  setShowQuickReactions(false);
                  return;
                }
                goNext();
              }}
            />
          </div>

          {/* Floating quick reaction particles */}
          <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
            {floatingReactions.map((item) => (
              <span
                key={item.id}
                className="absolute bottom-24 text-[34px] select-none"
                style={{
                  left: `calc(50% + ${item.offsetX}px)`,
                  animation: `igStoryFloatUp 1s ease-out ${item.delayMs}ms forwards`,
                  opacity: 0,
                }}
              >
                {item.emoji}
              </span>
            ))}
          </div>

          {/* Bottom bar (fades out while holding) */}
          <div
            data-story-interactive
            className={`absolute bottom-0 left-0 right-0 px-4 pt-12 bg-gradient-to-t from-black/85 via-black/40 to-transparent z-20 transition-opacity duration-200 ${
              isHolding ? "opacity-0 pointer-events-none" : "opacity-100"
            }`}
            style={{ paddingBottom: "calc(18px + env(safe-area-inset-bottom, 0px))" }}
          >
            {currentStory.caption && (
              <p className="text-white/95 text-[14px] leading-[20px] text-center mb-3.5 px-2 drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
                {currentStory.caption}
              </p>
            )}

            {toastMessage && (
              <div className="text-center text-xs text-emerald-300 font-medium mb-2 drop-shadow">
                {toastMessage}
              </div>
            )}

            {user && !isOwnStory ? (
              <div className="flex flex-col gap-2.5">
                {(inputFocused || showQuickReactions) && (
                  <div
                    className="flex flex-col items-center gap-1.5 pb-1"
                    onMouseDown={(e) => e.preventDefault()}
                  >
                    <span className="text-[11px] font-medium text-white/70">
                      {t.stories.quickReactions}
                    </span>
                    <div className="flex items-center justify-center gap-2.5 px-3 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/15">
                      {QUICK_REACTIONS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => handleQuickReaction(emoji)}
                          className="leading-none hover:scale-125 active:scale-95 transition-transform p-1 flex items-center justify-center"
                          aria-label={emoji}
                        >
                          <HiFiEmoji emoji={emoji} size={26} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <form onSubmit={handleReply} className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setShowQuickReactions((v) => !v)}
                    aria-label={t.stories.quickReactions}
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                      showQuickReactions
                        ? "bg-white/25"
                        : "bg-white/10 hover:bg-white/20"
                    }`}
                  >
                    <HiFiEmoji emoji="😊" size={20} />
                  </button>
                  <div className="flex-1 min-w-0 h-[42px] rounded-full border border-white/60 bg-black/25 px-3.5 flex items-center focus-within:border-white">
                    <HiFiEmojiInput
                      value={replyText}
                      onChange={setReplyText}
                      onFocus={() => setInputFocused(true)}
                      onBlur={() => setInputFocused(false)}
                      onSubmit={() => {
                        if (replyText.trim()) {
                          void handleReply({
                            preventDefault: () => {},
                          } as React.FormEvent);
                        }
                      }}
                      placeholder={fmt(t.stories.replyPlaceholder, {
                        username: currentGroup.user.username,
                      })}
                      emojiSize={19}
                      className="text-sm text-white"
                      placeholderClassName="text-sm !text-white/75"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={toggleLike}
                    className="text-white hover:scale-110 transition-transform shrink-0"
                  >
                    <HeartIcon size={24} active={isLiked} red={isLiked} />
                  </button>
                  <button
                    type="submit"
                    className="text-white hover:opacity-80 disabled:opacity-40 shrink-0"
                    disabled={!replyText.trim()}
                  >
                    <ShareIcon size={22} />
                  </button>
                </form>
              </div>
            ) : (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={openViewersSheet}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-black/40 hover:bg-black/55 backdrop-blur-md border border-white/15 active:scale-95 text-white text-[13px] font-medium transition-all"
                >
                  {previewViewers.length > 0 ? (
                    <span className="flex -space-x-1.5">
                      {previewViewers.map((v) => (
                        <img
                          key={v.user.id}
                          src={v.user.avatarUrl}
                          alt={v.user.username}
                          className="w-5 h-5 rounded-full object-cover ring-1 ring-black/60"
                        />
                      ))}
                    </span>
                  ) : (
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                  <span className="text-xs font-semibold">
                    {fmt(t.stories.seenBy, { count: displayViewCount })}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Owner Viewers Bottom Sheet */}
          {viewersOpen && isOwnStory && (
            <div
              data-story-interactive
              className="absolute inset-0 z-30 bg-black/55 flex flex-col justify-end"
              onClick={() => setViewersOpen(false)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-h-[65%] bg-[var(--ig-elevated-bg)] text-[var(--ig-primary-text)] rounded-t-2xl flex flex-col overflow-hidden shadow-2xl"
              >
                <div className="flex justify-center pt-2.5 pb-1">
                  <div className="w-9 h-1 rounded-full bg-[var(--ig-secondary-text)]/35" />
                </div>
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--ig-separator)]">
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-semibold">
                      {t.stories.viewersTitle}
                    </span>
                    <span className="text-xs text-[var(--ig-secondary-text)]">
                      {displayViewCount}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewersOpen(false)}
                    aria-label={t.feed.cancel}
                    className="p-1 text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
                  >
                    <CloseIcon size={18} />
                  </button>
                </div>

                <div
                  className="flex-1 overflow-y-auto px-4 py-2"
                  style={{
                    paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))",
                  }}
                >
                  {viewersLoading && !cachedViewers ? (
                    <div className="py-10 flex justify-center">
                      <div className="w-6 h-6 rounded-full border-2 border-[var(--ig-secondary-text)]/30 border-t-[var(--ig-primary-text)] animate-spin" />
                    </div>
                  ) : !cachedViewers || cachedViewers.viewers.length === 0 ? (
                    <div className="py-10 text-center text-sm text-[var(--ig-secondary-text)]">
                      {t.stories.noViewersYet}
                    </div>
                  ) : (
                    <ul className="divide-y divide-[var(--ig-separator)]/50">
                      {cachedViewers.viewers.map((v) => (
                        <li key={v.user.id}>
                          <Link
                            href={`/${encodeURIComponent(v.user.username)}`}
                            onClick={onClose}
                            className="flex items-center justify-between py-2.5 gap-3 hover:opacity-85"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="relative shrink-0">
                                <UserAvatar
                                  src={v.user.avatarUrl}
                                  alt={v.user.username}
                                  size={40}
                                />
                                {v.liked && (
                                  <span className="absolute -bottom-0.5 -right-0.5 w-[18px] h-[18px] rounded-full bg-[var(--ig-elevated-bg)] flex items-center justify-center shadow">
                                    <HeartIcon size={11} active red />
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1">
                                  <span className="text-sm font-semibold truncate">
                                    {v.user.username}
                                  </span>
                                  {v.user.isVerified && <VerifiedBadgeIcon size={12} />}
                                </div>
                                {v.user.fullName && (
                                  <p className="text-xs text-[var(--ig-secondary-text)] truncate">
                                    {v.user.fullName}
                                  </p>
                                )}
                              </div>
                            </div>
                            <span className="text-xs text-[var(--ig-secondary-text)] shrink-0">
                              {formatRelativeTime(v.viewedAt, locale)}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={goNext}
          className="hidden sm:flex w-8 h-8 rounded-full bg-white/25 hover:bg-white/40 text-white items-center justify-center shrink-0"
        >
          <ChevronRightIcon size={18} />
        </button>

        <div className="hidden lg:flex w-[190px] justify-start">
          {nextGroup && (
            <button
              type="button"
              onClick={() => switchGroup(1)}
              className="relative w-[170px] h-[300px] rounded-xl overflow-hidden opacity-60 hover:opacity-80 transition-opacity"
            >
              {nextGroup.stories[0]?.mediaType === "VIDEO" ? (
                <video
                  src={nextGroup.stories[0]?.mediaUrl}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover"
                />
              ) : (
                <img
                  src={nextGroup.stories[0]?.mediaUrl}
                  alt={nextGroup.user.username}
                  className="w-full h-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-black/45 flex flex-col items-center justify-center gap-2 text-white">
                <UserAvatar
                  src={nextGroup.user.avatarUrl}
                  alt={nextGroup.user.username}
                  size={48}
                  hasStory
                  hasUnreadStory={nextGroup.hasUnread}
                />
                <span className="text-xs font-semibold truncate max-w-[140px]">
                  {nextGroup.user.username}
                </span>
              </div>
            </button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={deleteConfirmOpen}
        title={t.auth.deleteStory}
        confirmLabel={t.feed.delete}
        cancelLabel={t.feed.cancel}
        destructive
        loading={deletingStory}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </div>
  );

  return typeof document !== "undefined"
    ? createPortal(viewerContent, document.body)
    : viewerContent;
}
