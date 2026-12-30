"use client";

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useApp } from "@/context/AppContext";
import { fmt } from "@/i18n";
import { CloseIcon } from "@/components/icons/InstagramIcons";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import type { HighlightDTO, PostDTO } from "@/types/instagram";

interface CreateHighlightModalProps {
  open: boolean;
  posts: PostDTO[];
  locale: string;
  onClose: () => void;
  onCreated: (highlight: HighlightDTO) => void;
}

export function CreateHighlightModal({
  open,
  posts,
  onClose,
  onCreated,
}: CreateHighlightModalProps) {
  const { t } = useApp();
  const h = t.highlights;
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState<Array<{ mediaUrl: string; mediaType: "IMAGE" | "VIDEO"; caption?: string | null }>>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setTitle("");
      setSelected([]);
      setError("");
    }
  }, [open]);

  if (!open) return null;

  const candidates = posts.flatMap((p) =>
    p.media.map((m) => ({
      id: m.id,
      mediaUrl: m.mediaUrl,
      thumbnailUrl: m.thumbnailUrl || m.mediaUrl,
      mediaType: m.mediaType,
      caption: p.caption,
    }))
  );

  const toggleItem = (item: { mediaUrl: string; mediaType: "IMAGE" | "VIDEO"; caption?: string | null }) => {
    setSelected((prev) => {
      const exists = prev.some((s) => s.mediaUrl === item.mediaUrl);
      if (exists) return prev.filter((s) => s.mediaUrl !== item.mediaUrl);
      if (prev.length >= 20) return prev;
      return [...prev, item];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError(h.errTitleRequired);
      return;
    }
    if (selected.length === 0) {
      setError(h.errSelectRequired);
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/highlights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmed,
          coverUrl: selected[0].mediaUrl,
          items: selected,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || h.errCreateFailed);
        return;
      }
      onCreated(data.highlight);
      onClose();
    } catch {
      setError(h.errNetwork);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[440px] max-h-[85dvh] rounded-t-[20px] sm:rounded-[16px] bg-[var(--ig-elevated-bg)] text-[var(--ig-primary-text)] flex flex-col overflow-hidden shadow-2xl border border-[var(--ig-subtle-border)]"
      >
        <div className="h-[48px] px-4 border-b border-[var(--ig-separator)] flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="text-[14px] text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
          >
            {h.cancel}
          </button>
          <h3 className="text-[15px] font-semibold">
            {h.newTitle}
          </h3>
          <button
            type="submit"
            disabled={submitting || !title.trim() || selected.length === 0}
            className="text-[14px] font-semibold text-[var(--ig-link-text)] disabled:opacity-40"
          >
            {submitting ? h.saving : h.done}
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          <div className="flex items-center gap-3">
            <div className="w-[56px] h-[56px] rounded-full overflow-hidden border border-[var(--ig-separator)] bg-[var(--ig-secondary-bg)] shrink-0 flex items-center justify-center">
              {selected[0] ? (
                <img src={selected[0].mediaUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-[20px] text-[var(--ig-secondary-text)]">+</span>
              )}
            </div>
            <input
              type="text"
              maxLength={40}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={h.namePlaceholder}
              className="flex-1 h-[42px] px-3.5 rounded-[10px] border border-[var(--ig-stroke)] bg-[var(--ig-primary-bg)] text-[14px] outline-none focus:border-[var(--ig-primary-text)]"
            />
          </div>

          {error && (
            <p className="text-[13px] text-[var(--ig-destructive)]">{error}</p>
          )}

          <div>
            <div className="text-[13px] text-[var(--ig-secondary-text)] mb-2">
              {fmt(h.selectItems, { count: selected.length })}
            </div>
            {candidates.length === 0 ? (
              <div className="py-10 text-center text-[13px] text-[var(--ig-secondary-text)]">
                {h.noPostsHint}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {candidates.map((c) => {
                  const idx = selected.findIndex((s) => s.mediaUrl === c.mediaUrl);
                  const isSel = idx !== -1;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleItem(c)}
                      className={`relative aspect-square rounded-[6px] overflow-hidden bg-[var(--ig-secondary-bg)] ${
                        isSel ? "ring-2 ring-[#0064E0]" : ""
                      }`}
                    >
                      <img src={c.thumbnailUrl} alt="" className="w-full h-full object-cover" />
                      <span
                        className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center border ${
                          isSel
                            ? "bg-[#0064E0] border-[#0064E0] text-white"
                            : "bg-black/35 border-white/80 text-transparent"
                        }`}
                      >
                        {isSel ? idx + 1 : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

interface HighlightViewerModalProps {
  highlight: HighlightDTO | null;
  isOwner: boolean;
  locale: string;
  onClose: () => void;
  onDeleted: (id: string) => void;
}

export function HighlightViewerModal({
  highlight,
  isOwner,
  onClose,
  onDeleted,
}: HighlightViewerModalProps) {
  const { t } = useApp();
  const h = t.highlights;
  const [index, setIndex] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setIndex(0);
    setConfirmDelete(false);
  }, [highlight?.id]);

  useEffect(() => {
    if (!highlight) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") {
        setIndex((i) => (i + 1 < highlight.items.length ? i + 1 : i));
      }
      if (e.key === "ArrowLeft") {
        setIndex((i) => (i > 0 ? i - 1 : 0));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [highlight, onClose]);

  if (!highlight || highlight.items.length === 0) return null;

  const current = highlight.items[Math.min(index, highlight.items.length - 1)];

  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const didSwipeRef = useRef(false);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const goPrev = () => setIndex((i) => (i > 0 ? i - 1 : 0));
  const goNext = () => {
    if (index + 1 < highlight.items.length) {
      setIndex(index + 1);
    } else {
      onClose();
    }
  };

  const handleSwipeStart = (clientX: number, clientY: number) => {
    dragStartRef.current = { x: clientX, y: clientY };
    didSwipeRef.current = false;
    setIsDragging(true);
  };

  const handleSwipeMove = (clientX: number, clientY: number) => {
    if (!dragStartRef.current) return;
    const dx = clientX - dragStartRef.current.x;
    const dy = clientY - dragStartRef.current.y;
    if (Math.hypot(dx, dy) >= 12) {
      didSwipeRef.current = true;
    }
    if (Math.abs(dx) >= Math.abs(dy)) {
      const damped =
        (index === 0 && dx > 0) || (index === highlight.items.length - 1 && dx < 0)
          ? dx * 0.35
          : dx;
      setDragOffsetX(damped);
      setDragOffsetY(0);
    } else if (dy > 0) {
      setDragOffsetY(Math.min(180, dy * 0.7));
      setDragOffsetX(0);
    }
  };

  const handleSwipeEnd = () => {
    if (!dragStartRef.current) return;
    const dx = dragOffsetX;
    const dy = dragOffsetY;
    dragStartRef.current = null;
    setIsDragging(false);
    setDragOffsetX(0);
    setDragOffsetY(0);

    if (dy > 75) {
      onClose();
      return;
    }
    if (dx < -40) {
      goNext();
    } else if (dx > 40) {
      goPrev();
    }
  };

  const handleDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/highlights/${highlight.id}`, { method: "DELETE" });
      if (res.ok) {
        setConfirmDelete(false);
        onDeleted(highlight.id);
        onClose();
      }
    } finally {
      setDeleting(false);
    }
  };

  const viewerNode = (
    <div
      className="fixed inset-0 z-[95] bg-black/95 flex items-center justify-center select-none"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          if (e.touches.length === 1) {
            handleSwipeStart(e.touches[0].clientX, e.touches[0].clientY);
          }
        }}
        onTouchMove={(e) => {
          if (e.touches.length === 1) {
            handleSwipeMove(e.touches[0].clientX, e.touches[0].clientY);
          }
        }}
        onTouchEnd={handleSwipeEnd}
        onTouchCancel={handleSwipeEnd}
        onMouseDown={(e) => {
          if (e.button === 0) handleSwipeStart(e.clientX, e.clientY);
        }}
        onMouseMove={(e) => {
          if (dragStartRef.current) handleSwipeMove(e.clientX, e.clientY);
        }}
        onMouseUp={handleSwipeEnd}
        onMouseLeave={() => {
          if (dragStartRef.current) handleSwipeEnd();
        }}
        style={{
          transform: `translate3d(${dragOffsetX}px, ${dragOffsetY}px, 0)`,
          transition: isDragging ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
          touchAction: "none",
        }}
        className="relative w-full h-full sm:w-[420px] sm:h-[86dvh] sm:rounded-[16px] overflow-hidden bg-black flex flex-col"
      >
        {/* Top Progress Bars */}
        <div className="absolute top-3 left-3 right-3 z-20 flex gap-1 safe-pt">
          {highlight.items.map((it, i) => (
            <div key={it.id} className="h-[2.5px] flex-1 rounded-full bg-white/30 overflow-hidden">
              <div
                className={`h-full bg-white transition-all duration-200 ${
                  i <= index ? "w-full" : "w-0"
                }`}
              />
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="absolute top-6 left-3 right-3 z-20 flex items-center justify-between safe-pt">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={highlight.coverUrl}
              alt={highlight.title}
              className="w-8 h-8 rounded-full object-cover border border-white/40 shrink-0"
            />
            <span className="text-[14px] font-semibold text-white truncate drop-shadow">
              {highlight.title}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {isOwner && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="px-2.5 py-1 rounded-full bg-black/45 text-[12px] font-semibold text-red-400 hover:bg-black/70"
              >
                {h.delete}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-8 h-8 rounded-full bg-black/45 flex items-center justify-center text-white hover:bg-black/70"
            >
              <CloseIcon size={18} />
            </button>
          </div>
        </div>

        {/* Media */}
        <div className="flex-1 relative flex items-center justify-center bg-black">
          {current.mediaType === "VIDEO" ? (
            <video
              src={current.mediaUrl}
              autoPlay
              playsInline
              controls
              className="w-full h-full object-contain"
            />
          ) : (
            <img
              src={current.mediaUrl}
              alt={current.caption || highlight.title}
              className="w-full h-full object-contain"
            />
          )}

          {/* Tap Left / Right Zones */}
          <button
            type="button"
            aria-label="Previous"
            onClick={() => {
              if (didSwipeRef.current) return;
              goPrev();
            }}
            className="absolute inset-y-16 left-0 w-1/3 cursor-pointer"
          />
          <button
            type="button"
            aria-label="Next"
            onClick={() => {
              if (didSwipeRef.current) return;
              goNext();
            }}
            className="absolute inset-y-16 right-0 w-2/3 cursor-pointer"
          />
        </div>

        {current.caption && (
          <div className="absolute bottom-6 left-4 right-4 z-20 text-center text-[14px] text-white drop-shadow bg-black/35 backdrop-blur-sm rounded-xl px-3.5 py-2 safe-pb">
            {current.caption}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={h.deleteConfirmTitle}
        description={h.deleteConfirmDesc}
        confirmLabel={h.delete}
        cancelLabel={h.cancel}
        destructive
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );

  return typeof document !== "undefined" ? createPortal(viewerNode, document.body) : viewerNode;
}
