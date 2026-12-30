"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BookmarkIcon, CloseIcon } from "@/components/icons/InstagramIcons";

export interface CollectionItem {
  name: string;
  count: number;
  covers: string[];
  postIds: string[];
  isDefault: boolean;
}

let cachedCollections: CollectionItem[] | null = null;

/**
 * Fetches user's collections and returns true ONLY if at least one
 * user-created (non-default) collection exists.
 */
export async function checkHasCustomCollections(): Promise<boolean> {
  try {
    const res = await fetch("/api/collections", { cache: "no-store" });
    if (!res.ok) return false;
    const data = await res.json();
    const list: CollectionItem[] = Array.isArray(data.collections) ? data.collections : [];
    cachedCollections = list;
    return list.some((c) => !c.isDefault);
  } catch {
    return false;
  }
}

interface SaveToCollectionModalProps {
  open: boolean;
  postId: string | null;
  onClose: () => void;
  onSaved?: (collectionName: string) => void;
}

export function SaveToCollectionModal({
  open,
  postId,
  onClose,
  onSaved,
}: SaveToCollectionModalProps) {
  const [collections, setCollections] = useState<CollectionItem[]>(cachedCollections || []);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (cachedCollections && cachedCollections.length > 0) {
      setCollections(cachedCollections);
      setLoading(false);
    } else {
      setLoading(true);
    }
    fetch("/api/collections", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { collections: [] }))
      .then((d) => {
        const list: CollectionItem[] = Array.isArray(d.collections) ? d.collections : [];
        cachedCollections = list;
        setCollections(list);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open]);

  if (!open || !postId || typeof document === "undefined") return null;

  const saveToCollection = async (collectionName: string) => {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/posts/${encodeURIComponent(postId)}/bookmark`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collectionName, forceSave: true }),
      });
      if (res.ok) {
        onSaved?.(collectionName);
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[95] bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[300px] rounded-t-[18px] sm:rounded-[16px] bg-[var(--ig-elevated-bg)] text-[var(--ig-primary-text)] overflow-hidden shadow-2xl border border-[var(--ig-separator)]/60 safe-pb"
      >
        <div className="flex items-center justify-between px-4 h-[44px] border-b border-[var(--ig-separator)]/70">
          <span className="w-5" />
          <h3 className="text-[14px] font-bold">保存到</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-5 h-5 flex items-center justify-center text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
          >
            <CloseIcon size={15} />
          </button>
        </div>

        <div className="max-h-[260px] overflow-y-auto py-1">
          {loading ? (
            <div className="py-6 text-center text-[12px] text-[var(--ig-secondary-text)]">
              加载中...
            </div>
          ) : (
            collections.map((col) => {
              const contains = col.postIds.includes(postId);
              return (
                <button
                  key={col.name}
                  type="button"
                  disabled={saving}
                  onClick={() => void saveToCollection(col.name)}
                  className="w-full px-3.5 py-2 flex items-center justify-between gap-2.5 hover:bg-[var(--ig-hover-bg)] active:bg-[var(--ig-active-bg)] text-left transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-[8px] bg-[var(--ig-secondary-bg)] overflow-hidden shrink-0 flex items-center justify-center text-[var(--ig-secondary-text)]">
                      {col.covers[0] ? (
                        <img
                          src={col.covers[0]}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <BookmarkIcon size={16} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold leading-[18px] truncate">
                        {col.isDefault ? "所有帖子" : col.name}
                      </div>
                      <div className="text-[11px] text-[var(--ig-secondary-text)]">
                        {col.count} 篇帖子
                      </div>
                    </div>
                  </div>
                  {contains && (
                    <span className="text-[11.5px] font-semibold text-[var(--ig-link-text)] shrink-0">
                      ✓
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
