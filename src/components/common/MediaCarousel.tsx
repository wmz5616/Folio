"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  AudioOnIcon,
  AudioOffIcon,
  PlayIcon,
} from "@/components/icons/InstagramIcons";
import { ImageLightbox } from "@/components/common/ImageLightbox";
import type { PostMediaDTO } from "@/types/instagram";

interface MediaCarouselProps {
  media: PostMediaDTO[];
  slideIdx: number;
  onSlideChange: (nextIdx: number) => void;
  altFallback: string;
  onDoubleTap?: () => void;
  /** "feed" renders inline autoplay video + mute button; "modal" renders native video controls */
  variant?: "feed" | "modal";
  /** Show top-right "1/N" pill badge on hover/drag */
  showCounterBadge?: boolean;
  /** Show bottom pagination dots inside the media frame (used in modal) */
  showInnerDots?: boolean;
  /** Render extra overlays (e.g. heart burst animation) */
  children?: React.ReactNode;
}

export function MediaCarousel({
  media,
  slideIdx,
  onSlideChange,
  altFallback,
  onDoubleTap,
  variant = "feed",
  showCounterBadge = false,
  showInnerDots = false,
  children,
}: MediaCarouselProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});

  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [muted, setMuted] = useState(true);
  const [pausedMap, setPausedMap] = useState<Record<string, boolean>>({});
  const [lightboxStartIdx, setLightboxStartIdx] = useState<number | null>(null);

  const dragRef = useRef<{
    active: boolean;
    pointerType: "touch" | "mouse" | null;
    startX: number;
    startY: number;
    startTime: number;
    lockedAxis: "x" | "y" | null;
    lastDx: number;
  }>({
    active: false,
    pointerType: null,
    startX: 0,
    startY: 0,
    startTime: 0,
    lockedAxis: null,
    lastDx: 0,
  });

  const didDragRef = useRef(false);
  const didDragTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelCooldownRef = useRef(0);
  const lastTouchEndTimeRef = useRef(0);
  const videoTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const imageTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchTapRef = useRef<{
    x: number;
    y: number;
    time: number;
    moved: boolean;
    ignore: boolean;
  } | null>(null);
  const lastCleanTapRef = useRef<{
    x: number;
    y: number;
    time: number;
  } | null>(null);

  const count = media.length;
  const canSwipe = count > 1;

  const clearVideoTapTimer = useCallback(() => {
    if (videoTapTimerRef.current) {
      clearTimeout(videoTapTimerRef.current);
      videoTapTimerRef.current = null;
    }
    if (imageTapTimerRef.current) {
      clearTimeout(imageTapTimerRef.current);
      imageTapTimerRef.current = null;
    }
  }, []);

  const imageSlides = media.filter((m) => m.mediaType === "IMAGE");

  const openLightboxForActiveImage = useCallback(() => {
    const activeMedia = media[slideIdx];
    if (!activeMedia || activeMedia.mediaType !== "IMAGE") return;
    const imgIdx = imageSlides.findIndex((x) => x.id === activeMedia.id);
    if (imgIdx >= 0) {
      setLightboxStartIdx(imgIdx);
    }
  }, [media, slideIdx, imageSlides]);

  const clearTapState = useCallback(() => {
    clearVideoTapTimer();
    lastCleanTapRef.current = null;
    touchTapRef.current = null;
  }, [clearVideoTapTimer]);

  const toggleVideoPlay = useCallback((videoId: string) => {
    const v = videoRefs.current[videoId];
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
      setPausedMap((prev) => ({ ...prev, [videoId]: false }));
    } else {
      v.pause();
      setPausedMap((prev) => ({ ...prev, [videoId]: true }));
    }
  }, []);

  useEffect(() => {
    return () => {
      clearVideoTapTimer();
      if (didDragTimerRef.current) {
        clearTimeout(didDragTimerRef.current);
        didDragTimerRef.current = null;
      }
    };
  }, [clearVideoTapTimer]);

  const clampIdx = useCallback(
    (idx: number) => Math.max(0, Math.min(count - 1, idx)),
    [count]
  );

  // Pause non-active video slides and clear pending tap timers when swiping
  useEffect(() => {
    clearVideoTapTimer();
    lastCleanTapRef.current = null;
    media.forEach((m, i) => {
      const v = videoRefs.current[m.id];
      if (!v) return;
      if (i !== slideIdx && !v.paused) {
        v.pause();
      }
    });
  }, [slideIdx, media, clearVideoTapTimer]);

  const applyRubberBand = useCallback(
    (dx: number) => {
      if ((slideIdx === 0 && dx > 0) || (slideIdx === count - 1 && dx < 0)) {
        return dx * 0.28;
      }
      return dx;
    },
    [slideIdx, count]
  );

  const finishDrag = useCallback(
    (dx: number) => {
      const width = containerRef.current?.clientWidth || 360;
      const elapsed = Math.max(1, Date.now() - dragRef.current.startTime);
      const velocity = Math.abs(dx) / elapsed; // px per ms
      const threshold = Math.min(width * 0.18, 90);
      const isQuickFlick = velocity > 0.35 && Math.abs(dx) > 20;

      if (Math.abs(dx) > 6) {
        didDragRef.current = true;
        if (didDragTimerRef.current) clearTimeout(didDragTimerRef.current);
        didDragTimerRef.current = setTimeout(() => {
          didDragRef.current = false;
          didDragTimerRef.current = null;
        }, 260);
      }

      clearVideoTapTimer();
      lastCleanTapRef.current = null;

      if (dx < -threshold || (isQuickFlick && dx < 0)) {
        onSlideChange(clampIdx(slideIdx + 1));
      } else if (dx > threshold || (isQuickFlick && dx > 0)) {
        onSlideChange(clampIdx(slideIdx - 1));
      }

      dragRef.current.active = false;
      dragRef.current.pointerType = null;
      dragRef.current.lockedAxis = null;
      dragRef.current.lastDx = 0;
      setIsDragging(false);
      setDragOffset(0);
    },
    [clampIdx, clearVideoTapTimer, onSlideChange, slideIdx]
  );

  // --- Touch handlers (mobile / tablet: swipe + genuine double-tap detector) ---
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) {
      touchTapRef.current = null;
      lastCleanTapRef.current = null;
      clearVideoTapTimer();
      return;
    }
    const target = e.target as HTMLElement | null;
    const isInteractive = Boolean(target?.closest("button, a"));
    const touch = e.touches[0];

    touchTapRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
      moved: false,
      ignore: isInteractive,
    };

    if (!canSwipe || isInteractive) return;

    dragRef.current = {
      active: true,
      pointerType: "touch",
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      lockedAxis: null,
      lastDx: 0,
    };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) {
      clearTapState();
      return;
    }
    const touch = e.touches[0];

    if (touchTapRef.current && !touchTapRef.current.moved) {
      const moveDist = Math.hypot(
        touch.clientX - touchTapRef.current.x,
        touch.clientY - touchTapRef.current.y
      );
      if (moveDist >= 12) {
        touchTapRef.current.moved = true;
        clearVideoTapTimer();
        lastCleanTapRef.current = null;
      }
    }

    if (!dragRef.current.active || dragRef.current.pointerType !== "touch") return;
    const dx = touch.clientX - dragRef.current.startX;
    const dy = touch.clientY - dragRef.current.startY;

    if (!dragRef.current.lockedAxis) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dx) >= Math.abs(dy)) {
        dragRef.current.lockedAxis = "x";
        // Horizontal swipe strictly cancels any pending tap / double-tap state
        if (touchTapRef.current) touchTapRef.current.moved = true;
        clearVideoTapTimer();
        lastCleanTapRef.current = null;
        setIsDragging(true);
      } else {
        dragRef.current.lockedAxis = "y";
        dragRef.current.active = false;
        return;
      }
    }

    if (dragRef.current.lockedAxis === "x") {
      if (touchTapRef.current) touchTapRef.current.moved = true;
      clearVideoTapTimer();
      lastCleanTapRef.current = null;
      dragRef.current.lastDx = dx;
      setDragOffset(applyRubberBand(dx));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const now = Date.now();
    lastTouchEndTimeRef.current = now;

    const tap = touchTapRef.current;
    touchTapRef.current = null;

    const wasHorizontalSwipe =
      dragRef.current.active &&
      dragRef.current.pointerType === "touch" &&
      dragRef.current.lockedAxis === "x";

    if (dragRef.current.active && dragRef.current.pointerType === "touch") {
      if (dragRef.current.lockedAxis === "x") {
        finishDrag(dragRef.current.lastDx);
      } else {
        dragRef.current.active = false;
        dragRef.current.pointerType = null;
        dragRef.current.lockedAxis = null;
      }
    }

    if (wasHorizontalSwipe || didDragRef.current || !tap || tap.ignore || tap.moved) {
      if (wasHorizontalSwipe) {
        clearVideoTapTimer();
        lastCleanTapRef.current = null;
      }
      return;
    }

    const endTouch = e.changedTouches[0];
    const endX = endTouch ? endTouch.clientX : tap.x;
    const endY = endTouch ? endTouch.clientY : tap.y;
    const moveDist = Math.hypot(endX - tap.x, endY - tap.y);
    const elapsed = now - tap.time;

    if (moveDist >= 12 || elapsed >= 350) {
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
      clearVideoTapTimer();
      onDoubleTap?.();
      return;
    }

    lastCleanTapRef.current = { x: endX, y: endY, time: now };

    const activeMedia = media[slideIdx];
    if (activeMedia?.mediaType === "VIDEO") {
      clearVideoTapTimer();
      const activeId = activeMedia.id;
      videoTapTimerRef.current = setTimeout(() => {
        videoTapTimerRef.current = null;
        toggleVideoPlay(activeId);
      }, 260);
    } else if (activeMedia?.mediaType === "IMAGE") {
      clearVideoTapTimer();
      imageTapTimerRef.current = setTimeout(() => {
        imageTapTimerRef.current = null;
        openLightboxForActiveImage();
      }, 260);
    }
  };

  const handleTouchCancel = () => {
    clearTapState();
    if (dragRef.current.active && dragRef.current.pointerType === "touch") {
      if (dragRef.current.lockedAxis === "x") {
        finishDrag(dragRef.current.lastDx);
      } else {
        dragRef.current.active = false;
        dragRef.current.pointerType = null;
        dragRef.current.lockedAxis = null;
      }
    }
  };

  // --- Mouse drag handlers (desktop) ---
  const handleMouseDown = (e: React.MouseEvent) => {
    if (!canSwipe || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, a")) return;

    dragRef.current = {
      active: true,
      pointerType: "mouse",
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      lockedAxis: "x",
      lastDx: 0,
    };
    setIsDragging(true);
  };

  useEffect(() => {
    if (!isDragging || dragRef.current.pointerType !== "mouse") return;

    const onMouseMove = (e: MouseEvent) => {
      if (!dragRef.current.active || dragRef.current.pointerType !== "mouse") return;
      const dx = e.clientX - dragRef.current.startX;
      dragRef.current.lastDx = dx;
      setDragOffset(applyRubberBand(dx));
    };

    const onMouseUp = () => {
      if (!dragRef.current.active || dragRef.current.pointerType !== "mouse") return;
      finishDrag(dragRef.current.lastDx);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [isDragging, applyRubberBand, finishDrag]);

  // --- Horizontal trackpad / shift-wheel swipe ---
  const handleWheel = (e: React.WheelEvent) => {
    if (!canSwipe) return;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 24) return;

    const now = Date.now();
    if (now - wheelCooldownRef.current < 380) return;
    wheelCooldownRef.current = now;

    if (e.deltaX > 0 && slideIdx < count - 1) {
      onSlideChange(slideIdx + 1);
    } else if (e.deltaX < 0 && slideIdx > 0) {
      onSlideChange(slideIdx - 1);
    }
  };

  const lastClickTapRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (didDragRef.current) return;
    if (Date.now() - lastTouchEndTimeRef.current <= 600) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, a")) return;
    lastClickTapRef.current = null;
    clearVideoTapTimer();
    onDoubleTap?.();
  };

  const handleContainerClick = (e: React.MouseEvent) => {
    if (didDragRef.current) return;
    if (Date.now() - lastTouchEndTimeRef.current <= 600) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, a")) return;
    const now = Date.now();
    const prev = lastClickTapRef.current;
    if (
      prev &&
      now - prev.time <= 320 &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 48
    ) {
      lastClickTapRef.current = null;
      clearVideoTapTimer();
      onDoubleTap?.();
      return;
    }
    lastClickTapRef.current = { x: e.clientX, y: e.clientY, time: now };

    const activeMedia = media[slideIdx];
    if (activeMedia?.mediaType === "IMAGE") {
      clearVideoTapTimer();
      imageTapTimerRef.current = setTimeout(() => {
        imageTapTimerRef.current = null;
        openLightboxForActiveImage();
      }, 260);
    }
  };

  return (
    <div
      ref={containerRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      onMouseDown={handleMouseDown}
      onWheel={handleWheel}
      onClick={handleContainerClick}
      onDoubleClick={handleDoubleClick}
      className={`group/carousel relative w-full h-full overflow-hidden bg-black select-none ${
        canSwipe ? (isDragging ? "cursor-grabbing" : "cursor-grab") : ""
      }`}
      style={{ touchAction: canSwipe ? "pan-y" : "manipulation" }}
    >
      {/* Horizontal Sliding Track */}
      <div
        className={`flex w-full h-full will-change-transform ${
          isDragging
            ? "transition-none"
            : "transition-transform duration-300 ease-[cubic-bezier(0.25,1,0.5,1)]"
        }`}
        style={{
          transform: `translate3d(calc(-${slideIdx * 100}% + ${dragOffset}px), 0, 0)`,
        }}
      >
        {media.map((m) => {
          const isLandscapeVideo = m.mediaType === "VIDEO" && m.width > m.height;
          const isPaused = Boolean(pausedMap[m.id]);
          return (
          <div key={m.id} className="relative w-full h-full shrink-0">
            {m.mediaType === "VIDEO" ? (
              <>
                <video
                  ref={(el) => {
                    videoRefs.current[m.id] = el;
                  }}
                  src={m.mediaUrl}
                  poster={m.thumbnailUrl || undefined}
                  muted={muted}
                  loop
                  autoPlay={media[slideIdx]?.id === m.id}
                  playsInline
                  onPlay={() =>
                    setPausedMap((prev) => (prev[m.id] ? { ...prev, [m.id]: false } : prev))
                  }
                  onPause={() =>
                    setPausedMap((prev) => (!prev[m.id] ? { ...prev, [m.id]: true } : prev))
                  }
                  onClick={() => {
                    if (didDragRef.current) return;
                    if (Date.now() - lastTouchEndTimeRef.current <= 600) return;
                    clearVideoTapTimer();
                    const videoId = m.id;
                    videoTapTimerRef.current = setTimeout(() => {
                      videoTapTimerRef.current = null;
                      toggleVideoPlay(videoId);
                    }, 260);
                  }}
                  className={`w-full h-full ${
                    isLandscapeVideo ? "object-contain bg-black" : "object-cover"
                  } cursor-pointer`}
                  style={{ filter: m.filterCss || undefined }}
                />

                {isPaused && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/15">
                    <div className="w-16 h-16 rounded-full bg-black/55 text-white flex items-center justify-center">
                      <PlayIcon size={28} />
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  aria-label={muted ? "Unmute" : "Mute"}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setMuted((prev) => !prev);
                  }}
                  className="absolute bottom-3.5 right-3.5 z-10 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black/85"
                >
                  {muted ? <AudioOffIcon size={13} /> : <AudioOnIcon size={13} />}
                </button>
              </>
            ) : (
              <img
                src={m.mediaUrl}
                alt={m.altText || altFallback}
                className="w-full h-full object-cover pointer-events-none"
                style={{ filter: m.filterCss || undefined }}
                draggable={false}
              />
            )}
          </div>
          );
        })}
      </div>

      {/* Extra overlays (e.g. double-tap heart burst) */}
      {children}

      {/* Carousel Controls & Badges */}
      {canSwipe && (
        <>
          {showCounterBadge && (
            <div className="absolute top-3 right-3 z-10 px-2.5 py-1 rounded-full bg-black/70 text-white text-[12px] font-medium pointer-events-none">
              {slideIdx + 1}/{count}
            </div>
          )}

          {slideIdx > 0 && (
            <button
              type="button"
              aria-label="Previous"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onSlideChange(slideIdx - 1);
              }}
              className={`hidden md:flex absolute left-3 top-1/2 -translate-y-1/2 z-10 ${
                variant === "modal" ? "w-8 h-8" : "w-7 h-7"
              } rounded-full bg-white/85 text-black shadow items-center justify-center hover:bg-white transition-opacity`}
            >
              <ChevronLeftIcon size={16} />
            </button>
          )}

          {slideIdx < count - 1 && (
            <button
              type="button"
              aria-label="Next"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onSlideChange(slideIdx + 1);
              }}
              className={`hidden md:flex absolute right-3 top-1/2 -translate-y-1/2 z-10 ${
                variant === "modal" ? "w-8 h-8" : "w-7 h-7"
              } rounded-full bg-white/85 text-black shadow items-center justify-center hover:bg-white transition-opacity`}
            >
              <ChevronRightIcon size={16} />
            </button>
          )}

          {showInnerDots && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex gap-1.5">
              {media.map((m, idx) => (
                <button
                  key={m.id}
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSlideChange(idx);
                  }}
                  aria-label={`Slide ${idx + 1}`}
                  className={`w-1.5 h-1.5 rounded-full transition-colors ${
                    idx === slideIdx ? "bg-white" : "bg-white/40 hover:bg-white/70"
                  }`}
                />
              ))}
            </div>
          )}
        </>
      )}

      {lightboxStartIdx !== null && imageSlides.length > 0 && (
        <ImageLightbox
          images={imageSlides.map((img) => ({
            id: img.id,
            url: img.mediaUrl,
            alt: img.altText || altFallback,
            filterCss: img.filterCss,
          }))}
          initialIndex={lightboxStartIdx}
          onClose={() => setLightboxStartIdx(null)}
        />
      )}
    </div>
  );
}
