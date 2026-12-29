"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { triggerHaptic } from "@/hooks/useMobileGestures";
import { UserAvatar } from "@/components/common/UserAvatar";
import { RichCaption } from "@/components/common/RichCaption";
import {
  HeartIcon,
  CommentIcon,
  ShareIcon,
  BookmarkIcon,
  EllipsisIcon,
  AudioOnIcon,
  AudioOffIcon,
  PlayIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  VerifiedBadgeIcon,
} from "@/components/icons/InstagramIcons";
import { formatCount } from "@/lib/format";
import type { PostDTO } from "@/types/instagram";

function ReelItem({
  reel,
  muted,
  onToggleMute,
}: {
  reel: PostDTO;
  muted: boolean;
  onToggleMute: () => void;
}) {
  const router = useRouter();
  const { user, isIOS, openPostModal, openShareModal, t, locale } = useApp();
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const likeAnimTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTouchEndTimeRef = useRef(0);
  const touchStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    moved: boolean;
  } | null>(null);
  const lastCleanTapRef = useRef<{
    x: number;
    y: number;
    time: number;
  } | null>(null);

  const [paused, setPaused] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [isLiked, setIsLiked] = useState(reel.isLiked);
  const [likeCount, setLikeCount] = useState(reel.likeCount);
  const [isBookmarked, setIsBookmarked] = useState(reel.isBookmarked);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const flashToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 2000);
  };
  const authorIsRequested = Boolean(
    (reel.author as { isRequested?: boolean }).isRequested
  );
  const [isFollowing, setIsFollowing] = useState(Boolean(reel.author.isFollowing));
  const [isRequested, setIsRequested] = useState(authorIsRequested);

  useEffect(() => {
    setIsLiked(reel.isLiked);
    setLikeCount(reel.likeCount);
    setIsBookmarked(reel.isBookmarked);
  }, [reel.isLiked, reel.likeCount, reel.isBookmarked]);

  useEffect(() => {
    setIsFollowing(Boolean(reel.author.isFollowing));
    setIsRequested(authorIsRequested);
  }, [reel.author.isFollowing, authorIsRequested]);
  const [showTranslated, setShowTranslated] = useState(false);
  const [showHeartBurst, setShowHeartBurst] = useState(false);
  const [heartBurstId, setHeartBurstId] = useState(0);
  const [likeAnimating, setLikeAnimating] = useState(false);

  useEffect(() => {
    return () => {
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      if (heartTimerRef.current) clearTimeout(heartTimerRef.current);
      if (likeAnimTimerRef.current) clearTimeout(likeAnimTimerRef.current);
    };
  }, []);

  const shareCount = reel.shareCount ?? 0;

  const media = reel.media[0];
  const isLandscape = Boolean(media && media.width > media.height);

  useEffect(() => {
    const el = containerRef.current;
    const vid = videoRef.current;
    if (!el || !vid) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio > 0.65) {
            vid.play().catch(() => { });
            setPaused(false);
          } else {
            if (tapTimerRef.current) {
              clearTimeout(tapTimerRef.current);
              tapTimerRef.current = null;
            }
            lastCleanTapRef.current = null;
            vid.pause();
          }
        });
      },
      { threshold: [0.65] }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().catch(() => { });
      setPaused(false);
    } else {
      vid.pause();
      setPaused(true);
    }
  };

  const toggleLike = async (forceLike = false) => {
    if (!user) {
      router.push("/login");
      return;
    }
    if (forceLike && isLiked) return;
    const next = forceLike ? true : !isLiked;
    if (!forceLike) {
      triggerHaptic(12);
    }
    setIsLiked(next);
    setLikeCount((c) => Math.max(0, c + (next ? 1 : -1)));
    setLikeAnimating(true);
    if (likeAnimTimerRef.current) clearTimeout(likeAnimTimerRef.current);
    likeAnimTimerRef.current = setTimeout(() => {
      setLikeAnimating(false);
      likeAnimTimerRef.current = null;
    }, 350);
    const res = await fetch(`/api/posts/${reel.id}/like`, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      setIsLiked(data.isLiked);
      setLikeCount(data.likeCount);
    }
  };

  const handleDoubleTapLike = () => {
    triggerHaptic(15);
    setHeartBurstId((id) => id + 1);
    setShowHeartBurst(true);
    if (heartTimerRef.current) clearTimeout(heartTimerRef.current);
    heartTimerRef.current = setTimeout(() => {
      setShowHeartBurst(false);
      heartTimerRef.current = null;
    }, 850);
    if (!isLiked) {
      void toggleLike(true);
    }
  };

  const handleMediaTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) {
      touchStartRef.current = null;
      lastCleanTapRef.current = null;
      if (tapTimerRef.current) {
        clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      return;
    }
    const touch = e.touches[0];
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
      moved: false,
    };
  };

  const handleMediaTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dist = Math.hypot(
      touch.clientX - touchStartRef.current.x,
      touch.clientY - touchStartRef.current.y
    );
    if (dist >= 12) {
      touchStartRef.current.moved = true;
      lastCleanTapRef.current = null;
      if (tapTimerRef.current) {
        clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
    }
  };

  const handleMediaTouchEnd = (e: React.TouchEvent) => {
    const now = Date.now();
    lastTouchEndTimeRef.current = now;
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || start.moved) {
      lastCleanTapRef.current = null;
      return;
    }

    const endTouch = e.changedTouches[0];
    const endX = endTouch ? endTouch.clientX : start.x;
    const endY = endTouch ? endTouch.clientY : start.y;
    const dist = Math.hypot(endX - start.x, endY - start.y);
    const elapsed = now - start.time;
    if (dist >= 12 || elapsed >= 350) {
      lastCleanTapRef.current = null;
      return;
    }

    const prevTap = lastCleanTapRef.current;
    if (
      prevTap &&
      now - prevTap.time <= 300 &&
      Math.hypot(endX - prevTap.x, endY - prevTap.y) < 48
    ) {
      lastCleanTapRef.current = null;
      if (tapTimerRef.current) {
        clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      handleDoubleTapLike();
      return;
    }

    lastCleanTapRef.current = { x: endX, y: endY, time: now };
    if (media?.mediaType === "VIDEO") {
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      tapTimerRef.current = setTimeout(() => {
        tapTimerRef.current = null;
        togglePlay();
      }, 260);
    }
  };

  const handleMediaTouchCancel = () => {
    touchStartRef.current = null;
    lastCleanTapRef.current = null;
    if (tapTimerRef.current) {
      clearTimeout(tapTimerRef.current);
      tapTimerRef.current = null;
    }
  };

  const handleMediaTap = () => {
    // Guard against synthesized mouse click after touch
    if (Date.now() - lastTouchEndTimeRef.current <= 600) return;
    if (tapTimerRef.current) {
      clearTimeout(tapTimerRef.current);
      tapTimerRef.current = null;
      handleDoubleTapLike();
      return;
    }
    if (media?.mediaType === "VIDEO") {
      tapTimerRef.current = setTimeout(() => {
        tapTimerRef.current = null;
        togglePlay();
      }, 260);
    } else {
      tapTimerRef.current = setTimeout(() => {
        tapTimerRef.current = null;
      }, 260);
    }
  };

  const toggleBookmark = async () => {
    if (!user) {
      router.push("/login");
      return;
    }
    triggerHaptic(10);
    setIsBookmarked((b) => !b);
    await fetch(`/api/posts/${reel.id}/bookmark`, { method: "POST" });
  };

  const toggleFollow = async () => {
    if (!user) {
      router.push("/login");
      return;
    }
    const wasFollowing = isFollowing;
    const wasRequested = isRequested;
    if (reel.author.isPrivate && !wasFollowing) {
      setIsRequested(!wasRequested);
    } else {
      setIsFollowing(!wasFollowing);
      setIsRequested(false);
    }
    const res = await fetch(`/api/users/${encodeURIComponent(reel.author.username)}/follow`, {
      method: "POST",
    });
    if (res.ok) {
      const data = await res.json();
      setIsFollowing(Boolean(data.isFollowing));
      setIsRequested(Boolean(data.isRequested));
    } else {
      setIsFollowing(wasFollowing);
      setIsRequested(wasRequested);
    }
  };

  return (
    <div
      ref={containerRef}
      className={`snap-start ${
        isIOS ? "h-[100dvh]" : "h-[calc(100dvh-49px)]"
      } md:h-screen flex items-center justify-center p-0 md:py-4 md:px-4`}
    >
      <div className="flex items-end justify-center md:gap-6 h-full md:max-h-[865px] w-full md:max-w-[1100px]">
        {/* Desktop Left Info Column */}
        <div className="hidden lg:flex flex-col justify-end w-[260px] pb-3 shrink-0 text-left">
          <div className="flex items-center gap-2.5 mb-2.5">
            <Link href={`/${encodeURIComponent(reel.author.username)}`}>
              <UserAvatar
                src={reel.author.avatarUrl}
                alt={reel.author.username}
                size={32}
              />
            </Link>
            <Link
              href={`/${encodeURIComponent(reel.author.username)}`}
              className="font-semibold text-[15px] leading-[20px] flex items-center gap-1 hover:opacity-80 truncate"
            >
              <span className="truncate">{reel.author.username}</span>
              {reel.author.isVerified && <VerifiedBadgeIcon size={14} />}
            </Link>
            {user && user.id !== reel.author.id && (
              <button
                type="button"
                onClick={toggleFollow}
                className={`text-[14px] font-semibold shrink-0 ml-1 ${
                  isFollowing || isRequested
                    ? "text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
                    : "text-[var(--ig-link-text)] hover:text-[var(--ig-link-hover)]"
                }`}
              >
                {isFollowing
                  ? t.feed.following
                  : isRequested
                  ? t.auth.requested
                  : t.feed.follow}
              </button>
            )}
          </div>

          {reel.caption && (
            <div className="mb-2 space-y-1.5">
              <p
                className={`text-[15px] leading-[20px] ${
                  showTranslated ? "" : "line-clamp-3"
                } text-[var(--ig-primary-text)] break-words`}
              >
                <RichCaption text={reel.caption} />
              </p>
              {reel.caption.length > 60 && (
                <button
                  type="button"
                  onClick={() => setShowTranslated((s) => !s)}
                  className="text-[12px] font-semibold text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
                >
                  {showTranslated ? t.postModal.hideReplies : t.feed.more}
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-1.5 text-[13px] leading-[18px] text-[var(--ig-secondary-text)] truncate">
            <span>♫</span>
            <span className="truncate">
              {reel.audioName || `${reel.author.username} · ${t.reels.originalAudio}`}
            </span>
          </div>
        </div>

        {/* Video Canvas: Full-bleed edge-to-edge on mobile, 9:16 rounded-5px on desktop */}
        <div className="relative w-full h-full md:w-auto md:aspect-[9/16] md:max-w-[485px] rounded-none md:rounded-[5px] overflow-hidden bg-black md:shadow-[0_12px_48px_rgba(0,0,0,0.45)] select-none shrink-0">
          {/* Ambient blurred backdrop for horizontal Reels so no harsh black bars appear */}
          {media?.thumbnailUrl && isLandscape && (
            <img
              src={media.thumbnailUrl}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-40 scale-110 pointer-events-none"
            />
          )}
          {/* Crisp poster behind video so there is NEVER a blank loading frame */}
          {media?.thumbnailUrl && (
            <img
              src={media.thumbnailUrl}
              alt={reel.caption || reel.author.username}
              className={`absolute inset-0 w-full h-full ${isLandscape ? "object-contain" : "object-cover"
                }`}
            />
          )}
          {media?.mediaType === "VIDEO" ? (
            <video
              ref={videoRef}
              src={media.mediaUrl}
              poster={media.thumbnailUrl || undefined}
              muted={muted}
              loop
              playsInline
              preload="metadata"
              onLoadedData={() => setVideoReady(true)}
              onPlaying={() => setVideoReady(true)}
              onTimeUpdate={(e) => {
                if (!videoReady && e.currentTarget.readyState >= 2) {
                  setVideoReady(true);
                }
              }}
              onTouchStart={handleMediaTouchStart}
              onTouchMove={handleMediaTouchMove}
              onTouchEnd={handleMediaTouchEnd}
              onTouchCancel={handleMediaTouchCancel}
              onClick={handleMediaTap}
              style={{ touchAction: "pan-y" }}
              className={`relative z-[1] w-full h-full ${isLandscape ? "object-contain" : "object-cover"
                } cursor-pointer transition-opacity duration-200 ${videoReady ? "opacity-100" : "opacity-0"
                }`}
            />
          ) : (
            <img
              src={media?.mediaUrl}
              alt={reel.caption || reel.author.username}
              onTouchStart={handleMediaTouchStart}
              onTouchMove={handleMediaTouchMove}
              onTouchEnd={handleMediaTouchEnd}
              onTouchCancel={handleMediaTouchCancel}
              onClick={handleMediaTap}
              style={{ touchAction: "pan-y" }}
              className="relative z-[1] w-full h-full object-cover cursor-pointer"
            />
          )}

          {showHeartBurst && (
            <div
              key={heartBurstId}
              className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
            >
              <div className="relative animate-ig-heart-burst">
                <HeartIcon
                  size={104}
                  active
                  className="text-[#ff4d8d]/50 blur-[8px] scale-110"
                />
                <HeartIcon
                  size={96}
                  active
                  className="absolute inset-0 m-auto text-white drop-shadow-[0_6px_22px_rgba(255,48,108,0.85)]"
                />
              </div>
            </div>
          )}

          {paused && media?.mediaType === "VIDEO" && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/15">
              <div className="w-16 h-16 rounded-full bg-black/55 text-white flex items-center justify-center">
                <PlayIcon size={28} />
              </div>
            </div>
          )}

          {media?.mediaType === "VIDEO" && (
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? "Unmute" : "Mute"}
              className="absolute top-[calc(16px+env(safe-area-inset-top,0px))] right-4 md:top-auto md:bottom-3.5 md:right-3.5 z-10 w-8 h-8 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/80"
            >
              {muted ? <AudioOffIcon size={14} /> : <AudioOnIcon size={14} />}
            </button>
          )}

          {/* Official Mobile / Tablet Bottom-Left Info Overlay */}
          <div
            className={`lg:hidden absolute bottom-0 left-0 right-0 pt-24 ${
              isIOS
                ? "pb-[calc(86px+env(safe-area-inset-bottom,0px))] md:pb-4"
                : "pb-4"
            } pl-4 pr-16 bg-gradient-to-t from-black/80 via-black/30 to-transparent text-white z-[5] pointer-events-none`}
          >
            <div className="flex items-center gap-2.5 mb-2 pointer-events-auto">
              <Link href={`/${encodeURIComponent(reel.author.username)}`}>
                <UserAvatar src={reel.author.avatarUrl} alt={reel.author.username} size={32} />
              </Link>
              <Link
                href={`/${encodeURIComponent(reel.author.username)}`}
                className="font-semibold text-[15px] flex items-center gap-1 truncate"
              >
                <span className="truncate">{reel.author.username}</span>
                {reel.author.isVerified && <VerifiedBadgeIcon size={12} />}
              </Link>
              {user && user.id !== reel.author.id && (
                <button
                  type="button"
                  onClick={toggleFollow}
                  className="h-[30px] px-3.5 rounded-[8px] border border-white/55 text-[14px] font-semibold text-white hover:bg-white/10 shrink-0 ml-1"
                >
                  {isFollowing
                    ? t.feed.following
                    : isRequested
                    ? t.auth.requested
                    : t.feed.follow}
                </button>
              )}
            </div>
            {reel.caption && (
              <div className="space-y-1 pointer-events-auto">
                <p
                  className={`text-[14px] leading-[20px] ${
                    showTranslated ? "" : "line-clamp-2"
                  } text-white/95 break-words`}
                >
                  <RichCaption text={reel.caption} />
                </p>
                {reel.caption.length > 50 && (
                  <button
                    type="button"
                    onClick={() => setShowTranslated((s) => !s)}
                    className="text-[12px] font-semibold text-white/80 active:opacity-60"
                  >
                    {showTranslated ? t.postModal.hideReplies : t.feed.more}
                  </button>
                )}
              </div>
            )}
            <div className="flex items-center gap-1.5 text-[12px] text-white/80 truncate mt-1.5">
              <span>♫</span>
              <span className="truncate">
                {reel.audioName || `${reel.author.username} · ${t.reels.originalAudio}`}
              </span>
            </div>
          </div>

          {/* Official Mobile Right Floating Action Column (inside video frame) */}
          <div
            className={`md:hidden absolute right-3 ${
              isIOS ? "bottom-[calc(86px+env(safe-area-inset-bottom,0px))]" : "bottom-5"
            } z-10 flex flex-col items-center gap-4 text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]`}
          >
            <button
              type="button"
              onClick={() => toggleLike(false)}
              className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
            >
              <span className={likeAnimating ? "animate-ig-like-bounce inline-flex" : "inline-flex"}>
                <HeartIcon size={26} active={isLiked} red={isLiked} />
              </span>
              <span className="text-[12px] font-semibold">
                {formatCount(likeCount, locale)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openPostModal(reel.id, { commentsOnly: true })}
              className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
            >
              <CommentIcon size={26} />
              <span className="text-[12px] font-semibold">
                {formatCount(reel.commentCount, locale)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openShareModal(reel)}
              className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
            >
              <ShareIcon size={26} />
              <span className="text-[12px] font-semibold">
                {formatCount(shareCount, locale)}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleBookmark}
              className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
            >
              <BookmarkIcon size={24} active={isBookmarked} />
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label={t.feed.more}
              className="active:scale-90 transition-transform"
            >
              <EllipsisIcon size={22} />
            </button>

            <Link
              href={`/${encodeURIComponent(reel.author.username)}`}
              className="w-6 h-6 rounded-[4px] overflow-hidden border border-white/75 flex items-center justify-center bg-white/15"
            >
              {reel.author.avatarUrl ? (
                <img
                  src={reel.author.avatarUrl}
                  alt={reel.author.username}
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserAvatar src="" alt={reel.author.username} size={24} className="!rounded-[4px] !border-0" />
              )}
            </Link>
          </div>
        </div>

        {/* Desktop External Right Action Bar */}
        <div className="hidden md:flex lg:w-[260px] justify-start shrink-0">
          <div className="flex flex-col items-center gap-5 pb-3 text-[var(--ig-primary-text)] shrink-0">
            <button
              type="button"
              onClick={() => toggleLike(false)}
              className="flex flex-col items-center gap-1 hover:opacity-70 active:scale-90 transition-transform"
            >
              <span className={likeAnimating ? "animate-ig-like-bounce inline-flex" : "inline-flex"}>
                <HeartIcon size={26} active={isLiked} red={isLiked} />
              </span>
              <span className="text-[13px] font-medium">
                {formatCount(likeCount, locale)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openPostModal(reel.id)}
              className="flex flex-col items-center gap-1 hover:opacity-70"
            >
              <CommentIcon size={26} />
              <span className="text-[13px] font-medium">
                {formatCount(reel.commentCount, locale)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openShareModal(reel)}
              className="flex flex-col items-center gap-1 hover:opacity-70"
            >
              <ShareIcon size={26} />
              <span className="text-[13px] font-medium">
                {formatCount(shareCount, locale)}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleBookmark}
              className="flex flex-col items-center gap-1 hover:opacity-70"
            >
              <BookmarkIcon size={26} active={isBookmarked} />
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label={t.feed.more}
              className="hover:opacity-70"
            >
              <EllipsisIcon size={26} />
            </button>

            <Link
              href={`/${encodeURIComponent(reel.author.username)}`}
              className="w-6 h-6 rounded-[4px] overflow-hidden border border-[var(--ig-primary-text)]/60 flex items-center justify-center bg-[var(--ig-secondary-bg)]"
            >
              {reel.author.avatarUrl ? (
                <img
                  src={reel.author.avatarUrl}
                  alt={reel.author.username}
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserAvatar src="" alt={reel.author.username} size={24} className="!rounded-[4px] !border-0" />
              )}
            </Link>
          </div>
        </div>
      </div>

      {/* Reels Options Bottom Sheet */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 flex items-end md:items-center justify-center p-0 md:p-4"
          onClick={() => setMenuOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full md:max-w-[360px] rounded-t-[20px] md:rounded-[16px] bg-[var(--ig-elevated-bg)] text-[var(--ig-primary-text)] overflow-hidden shadow-2xl safe-pb divide-y divide-[var(--ig-separator)]"
          >
            <div className="md:hidden flex justify-center pt-2.5 pb-1">
              <span className="w-10 h-1 rounded-full bg-[var(--ig-secondary-text)]/40" />
            </div>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setReportOpen(true);
              }}
              className="w-full h-[50px] text-[15px] font-semibold text-[var(--ig-destructive)] hover:bg-[var(--ig-hover-bg)]"
            >
              {t.feed.report}
            </button>
            <button
              type="button"
              onClick={async () => {
                const next = !isBookmarked;
                await toggleBookmark();
                setMenuOpen(false);
                flashToast(next ? t.feed.addedToFavorites : t.feed.removedFromFavorites);
              }}
              className="w-full h-[50px] text-[15px] hover:bg-[var(--ig-hover-bg)]"
            >
              {isBookmarked ? t.feed.removeFromFavorites : t.feed.addToFavorites}
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                openPostModal(reel.id);
              }}
              className="w-full h-[50px] text-[15px] hover:bg-[var(--ig-hover-bg)]"
            >
              {t.feed.goToPost}
            </button>
            <button
              type="button"
              onClick={() => {
                const url = `${window.location.origin}/p/${reel.id}`;
                navigator.clipboard?.writeText(url);
                setMenuOpen(false);
                flashToast(t.feed.linkCopied);
              }}
              className="w-full h-[50px] text-[15px] hover:bg-[var(--ig-hover-bg)]"
            >
              {t.feed.copyLink}
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                openShareModal(reel);
              }}
              className="w-full h-[50px] text-[15px] hover:bg-[var(--ig-hover-bg)]"
            >
              {t.feed.shareTo}
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              className="w-full h-[50px] text-[15px] text-[var(--ig-secondary-text)] hover:bg-[var(--ig-hover-bg)]"
            >
              {t.feed.cancel}
            </button>
          </div>
        </div>
      )}

      {reportOpen && (
        <div
          className="fixed inset-0 z-[85] bg-black/60 flex items-end md:items-center justify-center p-0 md:p-4"
          onClick={() => setReportOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full md:max-w-[360px] rounded-t-[20px] md:rounded-[16px] bg-[var(--ig-elevated-bg)] text-[var(--ig-primary-text)] overflow-hidden shadow-2xl safe-pb divide-y divide-[var(--ig-separator)]"
          >
            <div className="py-3.5 px-4 text-center font-semibold text-[15px]">
              {t.feed.reportTitle}
            </div>
            {[t.feed.reportSpam, t.feed.reportInappropriate, t.feed.reportFraud].map((reason) => (
              <button
                key={reason}
                type="button"
                onClick={() => {
                  setReportOpen(false);
                  flashToast(t.feed.reportedNotice);
                }}
                className="w-full h-[48px] px-4 text-[14px] text-left hover:bg-[var(--ig-hover-bg)]"
              >
                {reason}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              className="w-full h-[48px] text-[14px] text-[var(--ig-secondary-text)] hover:bg-[var(--ig-hover-bg)]"
            >
              {t.feed.cancel}
            </button>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[95] px-4 py-2 rounded-full bg-black/80 text-white text-[13px] font-medium shadow-lg">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default function ReelsPage() {
  const { isIOS, feedVersion, t } = useApp();
  const [reels, setReels] = useState<PostDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [muted, setMuted] = useState(true);

  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const loadingMoreRef = useRef(false);
  const pullStartYRef = useRef<number | null>(null);
  const pullingRef = useRef(false);
  const pullDistanceRef = useRef(0);
  const pullRafRef = useRef<number | null>(null);

  const PULL_THRESHOLD = 68;
  const PULL_MAX = 110;

  useEffect(() => {
    try {
      const saved = localStorage.getItem("ig-reels-muted");
      if (saved === "0") setMuted(false);
      else if (saved === "1") setMuted(true);
    } catch {
      // ignore storage errors
    }
    return () => {
      if (pullRafRef.current !== null) cancelAnimationFrame(pullRafRef.current);
    };
  }, []);

  const handleToggleMute = () => {
    setMuted((m) => {
      const next = !m;
      try {
        localStorage.setItem("ig-reels-muted", next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const loadReels = useCallback(async (cursor?: string | null, replace = false) => {
    if (cursor && !replace) {
      if (loadingMoreRef.current) return;
      loadingMoreRef.current = true;
      setLoadingMore(true);
    }

    try {
      const params = new URLSearchParams({ limit: "10" });
      if (cursor && !replace) params.set("cursor", cursor);
      const res = await fetch(`/api/reels?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const items: PostDTO[] = Array.isArray(data.reels) ? data.reels : [];
      const nc: string | null = typeof data.nextCursor === "string" ? data.nextCursor : null;
      const hm = Boolean(data.hasMore && nc);

      if (cursor && !replace) {
        setReels((prev) => {
          const seen = new Set(prev.map((r) => r.id));
          return [...prev, ...items.filter((r) => !seen.has(r.id))];
        });
      } else {
        setReels(items);
      }
      setNextCursor(nc);
      setHasMore(hm);
    } finally {
      if (cursor && !replace) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setLoading(true);
    loadReels(null, true).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [feedVersion, loadReels]);

  useEffect(() => {
    if (loading || !hasMore || !nextCursor) return;
    const root = scrollerRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !loadingMoreRef.current) {
          void loadReels(nextCursor, false);
        }
      },
      { root, rootMargin: "600px 0px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loading, hasMore, nextCursor, loadReels]);

  const schedulePullDistance = (next: number) => {
    pullDistanceRef.current = next;
    if (pullRafRef.current !== null) return;
    pullRafRef.current = requestAnimationFrame(() => {
      pullRafRef.current = null;
      setPullDistance(pullDistanceRef.current);
    });
  };

  const handlePullTouchStart = (e: React.TouchEvent) => {
    if (refreshing || e.touches.length !== 1) return;
    if ((scrollerRef.current?.scrollTop ?? 0) > 2) return;
    pullStartYRef.current = e.touches[0].clientY;
    pullingRef.current = true;
  };

  const handlePullTouchMove = (e: React.TouchEvent) => {
    if (!pullingRef.current || pullStartYRef.current === null) return;
    if ((scrollerRef.current?.scrollTop ?? 0) > 2) {
      pullingRef.current = false;
      pullStartYRef.current = null;
      schedulePullDistance(0);
      return;
    }
    const dy = e.touches[0].clientY - pullStartYRef.current;
    if (dy <= 0) {
      schedulePullDistance(0);
      return;
    }
    schedulePullDistance(Math.min(PULL_MAX, dy * 0.48));
  };

  const handlePullTouchEnd = async () => {
    if (!pullingRef.current) return;
    pullingRef.current = false;
    pullStartYRef.current = null;

    if (pullDistanceRef.current >= PULL_THRESHOLD) {
      triggerHaptic(15);
      setRefreshing(true);
      if (pullRafRef.current !== null) {
        cancelAnimationFrame(pullRafRef.current);
        pullRafRef.current = null;
      }
      pullDistanceRef.current = 48;
      setPullDistance(48);
      try {
        await loadReels(null, true);
        scrollerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      } finally {
        setRefreshing(false);
        pullDistanceRef.current = 0;
        setPullDistance(0);
      }
    } else {
      schedulePullDistance(0);
    }
  };

  const scrollReel = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ top: dir * el.clientHeight, behavior: "smooth" });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        scrollReel(1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        scrollReel(-1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (loading) {
    return (
      <div className="h-[100dvh] md:h-screen flex items-center justify-center px-4">
        <div className="w-full max-w-[420px] h-[82vh] rounded-[8px] ig-skeleton" />
      </div>
    );
  }

  if (reels.length === 0) {
    return (
      <div className="h-screen flex flex-col items-center justify-center text-center px-6">
        <p className="text-lg font-semibold mb-1">{t.reels.emptyTitle}</p>
        <p className="text-sm text-[var(--ig-secondary-text)]">
          {t.reels.emptyDesc}
        </p>
      </div>
    );
  }

  const showPullIndicator = pullDistance > 4 || refreshing;
  const pullReady = pullDistance >= PULL_THRESHOLD;

  return (
    <div className="relative">
      {showPullIndicator && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-1/2 top-[calc(12px+env(safe-area-inset-top,0px))] z-30 transition-opacity duration-150"
          style={{
            transform: `translate(-50%, ${Math.min(56, pullDistance * 0.72)}px)`,
            opacity: refreshing ? 1 : Math.min(1, pullDistance / 36),
          }}
        >
          <div className="w-9 h-9 rounded-full bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)] shadow-lg flex items-center justify-center">
            <div
              className={`w-5 h-5 rounded-full border-2 border-[var(--ig-stroke)] ${
                refreshing
                  ? "border-t-[var(--ig-primary-text)] animate-spin"
                  : pullReady
                  ? "border-t-[var(--ig-link-text)]"
                  : "border-t-[var(--ig-primary-text)]"
              }`}
              style={
                refreshing
                  ? undefined
                  : { transform: `rotate(${Math.round(pullDistance * 4)}deg)` }
              }
            />
          </div>
        </div>
      )}

      <div
        ref={scrollerRef}
        onTouchStart={handlePullTouchStart}
        onTouchMove={handlePullTouchMove}
        onTouchEnd={handlePullTouchEnd}
        onTouchCancel={handlePullTouchEnd}
        className={`${
          isIOS ? "h-[100dvh]" : "h-[calc(100dvh-49px)]"
        } md:h-screen overflow-y-scroll snap-y snap-mandatory no-scrollbar`}
      >
        {reels.map((reel) => (
          <ReelItem
            key={reel.id}
            reel={reel}
            muted={muted}
            onToggleMute={handleToggleMute}
          />
        ))}

        {/* Infinite scroll sentinel & bottom loader */}
        {hasMore && (
          <div
            ref={sentinelRef}
            className="h-16 w-full flex items-center justify-center shrink-0"
          >
            {loadingMore && (
              <div className="w-6 h-6 rounded-full border-2 border-[var(--ig-stroke)] border-t-[var(--ig-primary-text)] animate-spin" />
            )}
          </div>
        )}
      </div>

      <div className="hidden md:flex flex-col gap-4 fixed right-8 top-1/2 -translate-y-1/2 z-20">
        <button
          type="button"
          onClick={() => scrollReel(-1)}
          aria-label={t.reels.prevReel}
          className="w-[44px] h-[44px] rounded-full bg-[var(--ig-elevated-bg)] hover:bg-[var(--ig-highlight-hover)] border border-[var(--ig-subtle-border)] flex items-center justify-center shadow-lg transition-colors"
        >
          <ChevronUpIcon size={20} />
        </button>
        <button
          type="button"
          onClick={() => scrollReel(1)}
          aria-label={t.reels.nextReel}
          className="w-[44px] h-[44px] rounded-full bg-[var(--ig-elevated-bg)] hover:bg-[var(--ig-highlight-hover)] border border-[var(--ig-subtle-border)] flex items-center justify-center shadow-lg transition-colors"
        >
          <ChevronDownIcon size={20} />
        </button>
      </div>
    </div>
  );
}
