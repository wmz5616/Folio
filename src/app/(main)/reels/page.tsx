"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { triggerHaptic } from "@/hooks/useMobileGestures";
import { UserAvatar } from "@/components/common/UserAvatar";
import { RichCaption } from "@/components/common/RichCaption";
import { ReportModal } from "@/components/common/ReportModal";
import {
  SaveToCollectionModal,
  checkHasCustomCollections,
} from "@/components/common/SaveToCollectionModal";
import {
  HeartIcon,
  CommentIcon,
  RepostIcon,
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
import { recordImpression } from "@/lib/telemetry-client";
import { ReelsSubtitleOverlay } from "@/components/create/ReelsEditor";
import {
  startReelTrackLoop,
  type SynthPlaybackHandle,
} from "@/lib/reel-audio-synth";
import type { PostDTO } from "@/types/instagram";

function ReelItem({
  reel,
  muted,
  onToggleMute,
  onNotInterested,
}: {
  reel: PostDTO;
  muted: boolean;
  onToggleMute: () => void;
  onNotInterested?: (reel: PostDTO) => void;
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
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const [isLiked, setIsLiked] = useState(reel.isLiked);
  const [likeCount, setLikeCount] = useState(reel.likeCount);
  const [isReposted, setIsReposted] = useState(Boolean(reel.isReposted));
  const [repostCount, setRepostCount] = useState(reel.repostCount ?? 0);
  const [isBookmarked, setIsBookmarked] = useState(reel.isBookmarked);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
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
    setIsReposted(Boolean(reel.isReposted));
    setRepostCount(reel.repostCount ?? 0);
    setIsBookmarked(reel.isBookmarked);
  }, [reel.isLiked, reel.likeCount, reel.isReposted, reel.repostCount, reel.isBookmarked]);

  useEffect(() => {
    setIsFollowing(Boolean(reel.author.isFollowing));
    setIsRequested(authorIsRequested);
  }, [reel.author.isFollowing, authorIsRequested]);
  const [showTranslated, setShowTranslated] = useState(
    Boolean(user?.settingsJson?.alwaysShowCaptions)
  );
  const [showHeartBurst, setShowHeartBurst] = useState(false);
  const [heartBurstId, setHeartBurstId] = useState(0);
  const [likeAnimating, setLikeAnimating] = useState(false);
  const [isActiveInView, setIsActiveInView] = useState(false);
  const bgAudioHandleRef = useRef<SynthPlaybackHandle | null>(null);

  useEffect(() => {
    const trackKey = reel.reelOverlay?.audioTrackId || reel.audioName || "";
    const shouldPlaySynth = isActiveInView && !muted && !paused && Boolean(trackKey);
    if (shouldPlaySynth) {
      if (!bgAudioHandleRef.current) {
        bgAudioHandleRef.current = startReelTrackLoop(trackKey);
      }
    } else if (bgAudioHandleRef.current) {
      bgAudioHandleRef.current.stop();
      bgAudioHandleRef.current = null;
    }
    return () => {
      if (bgAudioHandleRef.current) {
        bgAudioHandleRef.current.stop();
        bgAudioHandleRef.current = null;
      }
    };
  }, [isActiveInView, muted, paused, reel.reelOverlay?.audioTrackId, reel.audioName]);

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
  const isVideo = media?.mediaType === "VIDEO";
  const isAuthor = user?.id === reel.author.id;

  const visibleSinceRef = useRef<number | null>(null);
  const totalDwellRef = useRef(0);
  const maxWatchRatioRef = useRef(0);
  const isActiveRef = useRef(false);

  useEffect(() => {
    totalDwellRef.current = 0;
    visibleSinceRef.current = null;
    maxWatchRatioRef.current = 0;
    isActiveRef.current = false;
  }, [reel.id]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const updateWatchMetrics = () => {
      const vid = videoRef.current;
      if (isVideo && vid && vid.duration > 0 && Number.isFinite(vid.duration)) {
        const ratio = Math.min(1, Math.max(0, vid.currentTime / vid.duration));
        maxWatchRatioRef.current = Math.max(maxWatchRatioRef.current, ratio);
      } else if (!isVideo) {
        const estimated = Math.min(1, Math.max(0, totalDwellRef.current / 5000));
        maxWatchRatioRef.current = Math.max(maxWatchRatioRef.current, estimated);
      }
    };

    const flushTelemetry = () => {
      if (visibleSinceRef.current !== null) {
        totalDwellRef.current += performance.now() - visibleSinceRef.current;
        visibleSinceRef.current = null;
      }
      updateWatchMetrics();
      const dwellMs = Math.round(totalDwellRef.current);
      const watchRatio = Math.min(1, Math.max(0, maxWatchRatioRef.current));
      const completed = watchRatio >= 0.85;
      if (dwellMs >= 300 || watchRatio > 0) {
        recordImpression({
          postId: reel.id,
          source: "reels",
          dwellMs,
          watchRatio,
          completed,
        });
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const vid = videoRef.current;
          if (entry.isIntersecting && entry.intersectionRatio > 0.65) {
            isActiveRef.current = true;
            setIsActiveInView(true);
            if (document.visibilityState === "visible" && visibleSinceRef.current === null) {
              visibleSinceRef.current = performance.now();
            }
            if (vid) {
              vid.play().catch(() => { });
              setPaused(false);
            }
          } else {
            isActiveRef.current = false;
            setIsActiveInView(false);
            if (tapTimerRef.current) {
              clearTimeout(tapTimerRef.current);
              tapTimerRef.current = null;
            }
            lastCleanTapRef.current = null;
            if (vid) {
              vid.pause();
            }
            flushTelemetry();
          }
        });
      },
      { threshold: [0.65] }
    );

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushTelemetry();
      } else if (isActiveRef.current && visibleSinceRef.current === null) {
        visibleSinceRef.current = performance.now();
      }
    };

    observer.observe(el);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      observer.disconnect();
      flushTelemetry();
    };
  }, [reel.id, isVideo]);

  const formatVideoTime = (sec: number) => {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  const seekToClientX = (clientX: number) => {
    const bar = progressBarRef.current;
    const vid = videoRef.current;
    if (!bar || !vid || !duration || !Number.isFinite(duration)) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    const nextTime = ratio * duration;
    vid.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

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

  const toggleRepost = async () => {
    if (!user) {
      router.push("/login");
      return;
    }
    triggerHaptic(12);
    const prevReposted = isReposted;
    const prevCount = repostCount;
    const nextReposted = !prevReposted;
    setIsReposted(nextReposted);
    setRepostCount(Math.max(0, prevCount + (nextReposted ? 1 : -1)));
    const res = await fetch(`/api/posts/${reel.id}/repost`, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      setIsReposted(Boolean(data.isReposted));
      setRepostCount(Number(data.repostCount ?? 0));
    } else {
      setIsReposted(prevReposted);
      setRepostCount(prevCount);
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
    const willSave = !isBookmarked;
    setIsBookmarked(willSave);
    const res = await fetch(`/api/posts/${reel.id}/bookmark`, { method: "POST" });
    if (res.ok && willSave) {
      const hasCustom = await checkHasCustomCollections();
      if (hasCustom) {
        setCollectionModalOpen(true);
      }
    }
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
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d) && d > 0) setDuration(d);
              }}
              onLoadedData={() => setVideoReady(true)}
              onPlaying={() => setVideoReady(true)}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (!videoReady && v.readyState >= 2) {
                  setVideoReady(true);
                }
                if (v.duration > 0 && Number.isFinite(v.duration)) {
                  if (!isSeeking) {
                    setDuration(v.duration);
                    setCurrentTime(v.currentTime);
                  }
                  const ratio = Math.min(1, Math.max(0, v.currentTime / v.duration));
                  if (ratio > maxWatchRatioRef.current) {
                    maxWatchRatioRef.current = ratio;
                  }
                }
              }}
              onEnded={() => {
                maxWatchRatioRef.current = 1;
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

          {reel.reelOverlay?.subtitleText && (
            <div className="pointer-events-none absolute inset-x-0 bottom-[132px] md:bottom-[86px] z-[12]">
              <ReelsSubtitleOverlay
                text={reel.reelOverlay.subtitleText}
                subtitleStyle={reel.reelOverlay.subtitleStyle}
              />
            </div>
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
              className="absolute top-[calc(58px+env(safe-area-inset-top,0px))] right-4 md:top-auto md:bottom-4 md:right-3.5 z-10 w-8 h-8 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/80"
            >
              {muted ? <AudioOffIcon size={14} /> : <AudioOnIcon size={14} />}
            </button>
          )}

          {/* Interactive Video Playback Progress Bar */}
          {media?.mediaType === "VIDEO" && (
            <div
              ref={progressBarRef}
              onClick={(e) => {
                e.stopPropagation();
                seekToClientX(e.clientX);
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                setIsSeeking(true);
                seekToClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!isSeeking) return;
                e.stopPropagation();
                seekToClientX(e.clientX);
              }}
              onPointerUp={(e) => {
                if (!isSeeking) return;
                e.stopPropagation();
                setIsSeeking(false);
              }}
              onPointerCancel={() => setIsSeeking(false)}
              className={`group/prog absolute left-0 right-0 z-[15] h-6 flex items-end cursor-pointer touch-none ${
                isIOS
                  ? "bottom-[calc(70px+env(safe-area-inset-bottom,0px))] md:bottom-0"
                  : "bottom-0"
              }`}
            >
              {isSeeking && duration > 0 && (
                <div className="absolute -top-7 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-black/75 text-white text-[11px] font-semibold tabular-nums pointer-events-none">
                  {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
                </div>
              )}
              <div
                className={`w-full bg-white/30 transition-[height] duration-150 ${
                  isSeeking ? "h-[4px]" : "h-[2px] group-hover/prog:h-[4px]"
                }`}
              >
                <div
                  className="h-full bg-white relative"
                  style={{
                    width: `${
                      duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0
                    }%`,
                  }}
                >
                  <span
                    className={`absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white shadow transition-opacity ${
                      isSeeking ? "opacity-100" : "opacity-0 group-hover/prog:opacity-100"
                    }`}
                  />
                </div>
              </div>
            </div>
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
              onClick={toggleRepost}
              aria-label="Repost"
              className={`flex flex-col items-center gap-1 active:scale-90 transition-transform ${
                isReposted ? "text-[#00ba7c]" : ""
              }`}
            >
              <RepostIcon size={26} active={isReposted} />
              <span className="text-[12px] font-semibold">
                {formatCount(repostCount, locale)}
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
              onClick={toggleRepost}
              aria-label="Repost"
              className={`flex flex-col items-center gap-1 hover:opacity-70 active:scale-90 transition-transform ${
                isReposted ? "text-[#00ba7c]" : ""
              }`}
            >
              <RepostIcon size={26} active={isReposted} />
              <span className="text-[13px] font-medium">
                {formatCount(repostCount, locale)}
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
            {!isAuthor && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  if (!user) {
                    router.push("/login");
                    return;
                  }
                  onNotInterested?.(reel);
                }}
                className="w-full h-[50px] text-[15px] hover:bg-[var(--ig-hover-bg)]"
              >
                {t.feed.notInterested}
              </button>
            )}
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

      <ReportModal
        open={reportOpen}
        targetType="REEL"
        targetId={reel.id}
        targetUserId={reel.author.id}
        targetUsername={reel.author.username}
        onClose={() => setReportOpen(false)}
        onReported={() => flashToast(t.feed.reportedNotice)}
      />

      <SaveToCollectionModal
        open={collectionModalOpen}
        postId={reel.id}
        onClose={() => setCollectionModalOpen(false)}
        onSaved={(colName) => {
          setIsBookmarked(true);
          flashToast(`已保存到「${colName === "All Posts" ? "所有帖子" : colName}」`);
        }}
      />

      {toastMsg && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[95] px-4 py-2 rounded-full bg-black/80 text-white text-[13px] font-medium shadow-lg">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default function ReelsPage() {
  const { isIOS, feedVersion, openCreateModal, t } = useApp();
  const [reelEntries, setReelEntries] = useState<Array<{ key: string; reel: PostDTO }>>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [muted, setMuted] = useState(true);
  const [feedbackUndo, setFeedbackUndo] = useState<{ reel: PostDTO; index: number } | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const basePoolRef = useRef<PostDTO[]>([]);
  const cycleRef = useRef(0);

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
      if (feedbackTimerRef.current !== null) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const handleReelNotInterested = useCallback(async (target: PostDTO) => {
    let removedIndex = -1;
    basePoolRef.current = basePoolRef.current.filter((r) => r.id !== target.id);
    setReelEntries((prev) => {
      const idx = prev.findIndex((entry) => entry.reel.id === target.id);
      if (idx === -1) return prev;
      removedIndex = idx;
      return prev.filter((entry) => entry.reel.id !== target.id);
    });

    setFeedbackUndo({ reel: target, index: Math.max(0, removedIndex) });
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      feedbackTimerRef.current = null;
      setFeedbackUndo(null);
    }, 4500);

    try {
      const res = await fetch(`/api/posts/${target.id}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "NOT_INTERESTED" }),
      });
      if (!res.ok) {
        if (feedbackTimerRef.current) {
          clearTimeout(feedbackTimerRef.current);
          feedbackTimerRef.current = null;
        }
        setFeedbackUndo(null);
        basePoolRef.current = [target, ...basePoolRef.current];
        setReelEntries((prev) => {
          if (prev.some((e) => e.reel.id === target.id)) return prev;
          const next = [...prev];
          next.splice(Math.min(Math.max(0, removedIndex), next.length), 0, {
            key: `${target.id}::restore`,
            reel: target,
          });
          return next;
        });
      }
    } catch {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
      setFeedbackUndo(null);
      basePoolRef.current = [target, ...basePoolRef.current];
      setReelEntries((prev) => {
        if (prev.some((e) => e.reel.id === target.id)) return prev;
        const next = [...prev];
        next.splice(Math.min(Math.max(0, removedIndex), next.length), 0, {
          key: `${target.id}::restore`,
          reel: target,
        });
        return next;
      });
    }
  }, []);

  const handleUndoReelFeedback = useCallback(async () => {
    const current = feedbackUndo;
    if (!current) return;
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    setFeedbackUndo(null);
    if (!basePoolRef.current.some((r) => r.id === current.reel.id)) {
      basePoolRef.current = [...basePoolRef.current, current.reel];
    }
    setReelEntries((prev) => {
      if (prev.some((e) => e.reel.id === current.reel.id)) return prev;
      const next = [...prev];
      next.splice(Math.min(current.index, next.length), 0, {
        key: `${current.reel.id}::undo`,
        reel: current.reel,
      });
      return next;
    });

    try {
      await fetch(`/api/posts/${current.reel.id}/feedback`, {
        method: "DELETE",
      });
    } catch {
      // ignore undo network failure
    }
  }, [feedbackUndo]);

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
        setReelEntries((prev) => {
          const seen = new Set(prev.map((e) => e.reel.id));
          const fresh = items.filter((r) => !seen.has(r.id));
          basePoolRef.current = [...basePoolRef.current, ...fresh];
          return [...prev, ...fresh.map((r) => ({ key: `${r.id}::c0`, reel: r }))];
        });
      } else {
        cycleRef.current = 0;
        basePoolRef.current = items;
        setReelEntries(items.map((r) => ({ key: `${r.id}::c0`, reel: r })));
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

  const appendEndlessCycle = useCallback(() => {
    const pool = basePoolRef.current;
    if (pool.length === 0) return;
    cycleRef.current += 1;
    const cycle = cycleRef.current;
    const rotated = pool.map((_, idx) => pool[(idx + cycle) % pool.length]);
    setReelEntries((prev) => {
      if (prev.length >= 120) return prev;
      return [...prev, ...rotated.map((r) => ({ key: `${r.id}::c${cycle}`, reel: r }))];
    });
  }, []);

  useEffect(() => {
    if (loading || reelEntries.length === 0) return;
    const root = scrollerRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        if (hasMore && nextCursor) {
          if (!loadingMoreRef.current) {
            void loadReels(nextCursor, false);
          }
        } else {
          appendEndlessCycle();
        }
      },
      { root, rootMargin: "600px 0px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loading, hasMore, nextCursor, reelEntries.length, loadReels, appendEndlessCycle]);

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

  if (reelEntries.length === 0) {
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
      {/* Official Mobile Top Overlay: Reels Title + Camera Create Entry */}
      <header
        className="md:hidden fixed top-0 left-0 right-0 z-20 pointer-events-none bg-gradient-to-b from-black/60 via-black/20 to-transparent px-4 pb-5 flex items-center justify-between"
        style={{ paddingTop: "calc(12px + env(safe-area-inset-top, 0px))" }}
      >
        <h1 className="text-[22px] font-bold text-white tracking-tight drop-shadow">
          {t.nav.reels}
        </h1>
        <button
          type="button"
          onClick={() => openCreateModal("post")}
          aria-label={t.nav.create}
          className="pointer-events-auto p-1.5 text-white drop-shadow active:opacity-70"
        >
          <svg
            width="25"
            height="25"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
            <circle cx="12" cy="13" r="4" />
          </svg>
        </button>
      </header>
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
        {reelEntries.map((entry) => (
          <ReelItem
            key={entry.key}
            reel={entry.reel}
            muted={muted}
            onToggleMute={handleToggleMute}
            onNotInterested={handleReelNotInterested}
          />
        ))}

        {/* Infinite scroll & endless loop sentinel */}
        <div
          ref={sentinelRef}
          className="h-16 w-full flex items-center justify-center shrink-0"
        >
          {loadingMore && (
            <div className="w-6 h-6 rounded-full border-2 border-[var(--ig-stroke)] border-t-[var(--ig-primary-text)] animate-spin" />
          )}
        </div>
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

      {feedbackUndo && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[95] flex items-center gap-3 px-4 py-2.5 rounded-full bg-black/85 text-white text-[13px] font-medium shadow-lg whitespace-nowrap">
          <span>{t.feed.notInterestedNotice}</span>
          <button
            type="button"
            onClick={handleUndoReelFeedback}
            className="font-semibold text-[#60a5fa] hover:opacity-80"
          >
            {t.feed.undo}
          </button>
        </div>
      )}
    </div>
  );
}
