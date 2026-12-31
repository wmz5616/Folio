"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
} from "@/components/icons/InstagramIcons";

export interface LightboxImageItem {
  id: string;
  url: string;
  alt: string;
  filterCss?: string | null;
}

interface ImageLightboxProps {
  images: LightboxImageItem[];
  initialIndex: number;
  onClose: () => void;
}

export function ImageLightbox({
  images,
  initialIndex,
  onClose,
}: ImageLightboxProps) {
  const [index, setIndex] = useState(() =>
    Math.max(0, Math.min(images.length - 1, initialIndex))
  );
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const pinchStartRef = useRef<{ dist: number; scale: number } | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastTapRef = useRef<number>(0);

  const current = images[index];

  const resetZoom = () => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  };

  const go = (delta: number) => {
    if (images.length <= 1) return;
    setIndex((i) => Math.max(0, Math.min(images.length - 1, i + delta)));
    resetZoom();
  };

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, images.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!current || typeof document === "undefined") return null;

  const clampScale = (s: number) => Math.max(1, Math.min(3.5, s));

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setScale((prev) => {
      const next = clampScale(Number((prev + delta).toFixed(2)));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const toggleDoubleTapZoom = () => {
    if (scale > 1.05) {
      resetZoom();
    } else {
      setScale(2.2);
      setPan({ x: 0, y: 0 });
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[120] bg-black/95 backdrop-blur-md flex flex-col select-none ig-backdrop-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onWheel={handleWheel}
    >
      {/* Top Controls Bar */}
      <div className="relative z-20 safe-pt px-4 pt-3 pb-2 flex items-center justify-between text-white">
        <div className="min-w-[64px]">
          {images.length > 1 && (
            <span className="px-2.5 py-1 rounded-full bg-white/12 text-[12.5px] font-semibold tabular-nums">
              {index + 1} / {images.length}
            </span>
          )}
        </div>

        <div className="hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-full bg-white/10 backdrop-blur-md">
          <button
            type="button"
            onClick={() =>
              setScale((s) => {
                const n = clampScale(Number((s - 0.4).toFixed(2)));
                if (n <= 1) setPan({ x: 0, y: 0 });
                return n;
              })
            }
            disabled={scale <= 1}
            className="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center text-[16px] disabled:opacity-35"
            aria-label="Zoom out"
          >
            −
          </button>
          <button
            type="button"
            onClick={resetZoom}
            className="px-2 text-[12px] font-semibold tabular-nums hover:opacity-80"
          >
            {Math.round(scale * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setScale((s) => clampScale(Number((s + 0.4).toFixed(2))))}
            disabled={scale >= 3.5}
            className="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center text-[16px] disabled:opacity-35"
            aria-label="Zoom in"
          >
            +
          </button>
        </div>

        <div className="min-w-[64px] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-white/12 hover:bg-white/22 flex items-center justify-center text-white active:scale-95 transition-all"
          >
            <CloseIcon size={20} />
          </button>
        </div>
      </div>

      {/* Main Zoomable Image Stage */}
      <div
        className="relative flex-1 flex items-center justify-center overflow-hidden touch-none"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        onMouseDown={(e) => {
          if (scale <= 1 || e.button !== 0) return;
          e.preventDefault();
          setDragging(true);
          dragStartRef.current = {
            x: e.clientX,
            y: e.clientY,
            panX: pan.x,
            panY: pan.y,
          };
        }}
        onMouseMove={(e) => {
          if (!dragging || !dragStartRef.current) return;
          const dx = e.clientX - dragStartRef.current.x;
          const dy = e.clientY - dragStartRef.current.y;
          setPan({
            x: dragStartRef.current.panX + dx,
            y: dragStartRef.current.panY + dy,
          });
        }}
        onMouseUp={() => {
          setDragging(false);
          dragStartRef.current = null;
        }}
        onMouseLeave={() => {
          setDragging(false);
          dragStartRef.current = null;
        }}
        onTouchStart={(e) => {
          if (e.touches.length === 2) {
            const dist = Math.hypot(
              e.touches[0].clientX - e.touches[1].clientX,
              e.touches[0].clientY - e.touches[1].clientY
            );
            pinchStartRef.current = { dist, scale };
            swipeStartRef.current = null;
            dragStartRef.current = null;
          } else if (e.touches.length === 1) {
            const t0 = e.touches[0];
            if (scale > 1) {
              setDragging(true);
              dragStartRef.current = {
                x: t0.clientX,
                y: t0.clientY,
                panX: pan.x,
                panY: pan.y,
              };
            } else {
              swipeStartRef.current = { x: t0.clientX, y: t0.clientY };
            }
          }
        }}
        onTouchMove={(e) => {
          if (e.touches.length === 2 && pinchStartRef.current) {
            const dist = Math.hypot(
              e.touches[0].clientX - e.touches[1].clientX,
              e.touches[0].clientY - e.touches[1].clientY
            );
            const ratio = dist / Math.max(1, pinchStartRef.current.dist);
            const nextScale = clampScale(pinchStartRef.current.scale * ratio);
            setScale(nextScale);
            if (nextScale <= 1) setPan({ x: 0, y: 0 });
          } else if (e.touches.length === 1 && dragging && dragStartRef.current) {
            const t0 = e.touches[0];
            setPan({
              x: dragStartRef.current.panX + (t0.clientX - dragStartRef.current.x),
              y: dragStartRef.current.panY + (t0.clientY - dragStartRef.current.y),
            });
          }
        }}
        onTouchEnd={(e) => {
          pinchStartRef.current = null;
          setDragging(false);
          dragStartRef.current = null;
          if (swipeStartRef.current && scale <= 1 && e.changedTouches.length === 1) {
            const t0 = e.changedTouches[0];
            const dx = t0.clientX - swipeStartRef.current.x;
            const dy = t0.clientY - swipeStartRef.current.y;
            swipeStartRef.current = null;
            if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.2) {
              if (dx < 0) go(1);
              else go(-1);
            } else if (dy > 95 && Math.abs(dy) > Math.abs(dx) * 1.3) {
              onClose();
            }
          }
        }}
      >
        <img
          src={current.url}
          alt={current.alt}
          draggable={false}
          onDoubleClick={(e) => {
            e.stopPropagation();
            toggleDoubleTapZoom();
          }}
          onClick={(e) => {
            e.stopPropagation();
            const now = Date.now();
            if (now - lastTapRef.current < 280) {
              lastTapRef.current = 0;
              toggleDoubleTapZoom();
            } else {
              lastTapRef.current = now;
            }
          }}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
            filter: current.filterCss || undefined,
          }}
          className={`max-w-[96vw] max-h-[86dvh] object-contain ${
            dragging ? "transition-none cursor-grabbing" : "transition-transform duration-200 ease-out"
          } ${scale > 1 ? "cursor-grab" : "cursor-zoom-in"}`}
        />

        {/* Desktop Prev / Next Arrows */}
        {images.length > 1 && index > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              go(-1);
            }}
            aria-label="Previous image"
            className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center backdrop-blur-md transition-colors"
          >
            <ChevronLeftIcon size={20} />
          </button>
        )}
        {images.length > 1 && index < images.length - 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              go(1);
            }}
            aria-label="Next image"
            className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center backdrop-blur-md transition-colors"
          >
            <ChevronRightIcon size={20} />
          </button>
        )}
      </div>

      {/* Bottom pagination dots for multi-image carousels */}
      {images.length > 1 && (
        <div className="pb-[calc(18px+env(safe-area-inset-bottom,0px))] pt-2 flex items-center justify-center gap-1.5">
          {images.map((img, i) => (
            <button
              key={img.id}
              type="button"
              onClick={() => {
                setIndex(i);
                resetZoom();
              }}
              aria-label={`Image ${i + 1}`}
              className={`h-1.5 rounded-full transition-all ${
                i === index ? "w-4 bg-white" : "w-1.5 bg-white/40 hover:bg-white/70"
              }`}
            />
          ))}
        </div>
      )}
    </div>,
    document.body
  );
}
