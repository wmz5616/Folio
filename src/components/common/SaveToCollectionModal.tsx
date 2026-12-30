"use client";

import React, { useEffect, useState } from "react";
import { CloseIcon } from "@/components/icons/InstagramIcons";

interface CollectionItem {
  name: string;
  count: number;
  covers: string[];
  postIds: string[];
  isDefault: boolean;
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
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setNewName("");
    fetch("/api/collections", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { collections: [] }))
      .then((d) => setCollections(d.collections || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open]);

  if (!open || !postId) return null;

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

  const handleCreateAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, postId }),
      });
      if (res.ok) {
        onSaved?.(trimmed);
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[380px] rounded-t-[18px] sm:rounded-[16px] bg-[var(--ig-elevated-bg)] text-[var(--ig-primary-text)] overflow-hidden shadow-2xl border border-[var(--ig-separator)]/50 safe-pb"
      >
        <div className="flex items-center justify-between px-4 h-[48px] border-b border-[var(--ig-separator)]">
          <span className="w-6" />
          <h3 className="text-[15px] font-bold">保存到收藏夹</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-6 h-6 flex items-center justify-center text-[var(--ig-primary-text)] hover:opacity-70"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="max-h-[300px] overflow-y-auto divide-y divide-[var(--ig-separator)]/50">
          {loading ? (
            <div className="py-8 text-center text-[13px] text-[var(--ig-secondary-text)]">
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
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--ig-hover-bg)] text-left transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-[8px] bg-[var(--ig-secondary-bg)] overflow-hidden shrink-0 flex items-center justify-center">
                      {col.covers[0] ? (
                        <img
                          src={col.covers[0]}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-[16px] text-[var(--ig-secondary-text)]">★</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold truncate">
                        {col.isDefault ? "所有帖子" : col.name}
                      </div>
                      <div className="text-[12px] text-[var(--ig-secondary-text)]">
                        {col.count} 篇帖子
                      </div>
                    </div>
                  </div>
                  {contains && (
                    <span className="text-[12px] font-semibold text-[var(--ig-link-text)] shrink-0">
                      已加入
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        <form
          onSubmit={handleCreateAndSave}
          className="p-3 border-t border-[var(--ig-separator)] flex items-center gap-2"
        >
          <input
            type="text"
            maxLength={60}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="新建收藏夹名称..."
            className="flex-1 h-[36px] px-3 rounded-[8px] border border-[var(--ig-separator)] bg-transparent text-[13px] outline-none focus:border-[var(--ig-primary-text)]"
          />
          <button
            type="submit"
            disabled={!newName.trim() || saving}
            className="h-[36px] px-3.5 rounded-[8px] bg-[var(--ig-primary-button)] text-white text-[13px] font-semibold disabled:opacity-40 shrink-0"
          >
            新建并保存
          </button>
        </form>
      </div>
    </div>
  );
}
