"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { useModalEffect } from "@/hooks/useModalEffect";
import { UserAvatar } from "@/components/common/UserAvatar";
import {
  SearchIcon,
  CloseIcon,
  VerifiedBadgeIcon,
} from "@/components/icons/InstagramIcons";
import type { UserSummary } from "@/types/instagram";

interface SearchHistoryEntry {
  id: string;
  query: string | null;
  targetUser?: UserSummary | null;
}

interface HashtagResult {
  id: string;
  name: string;
  postCount: number;
}

export function SearchDrawer() {
  const router = useRouter();
  const { activeDrawer, setActiveDrawer, user, t, locale } = useApp();
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [hashtags, setHashtags] = useState<HashtagResult[]>([]);
  const [history, setHistory] = useState<SearchHistoryEntry[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const isOpen = activeDrawer === "search";

  useModalEffect(isOpen, () => setActiveDrawer(null));

  useEffect(() => {
    if (!isOpen) return;
    setTimeout(() => inputRef.current?.focus(), 80);
    if (!user) return;
    fetch("/api/search/history", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { history: [] }))
      .then((d) => setHistory(Array.isArray(d.history) ? d.history : []))
      .catch(() => {});
  }, [isOpen, user]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setUsers([]);
      setHashtags([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}`,
          { cache: "no-store" }
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) {
          setUsers(Array.isArray(data.users) ? data.users : []);
          setHashtags(Array.isArray(data.hashtags) ? data.hashtags : []);
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, query]);

  if (!isOpen) return null;

  const saveHistory = async (payload: { query?: string; targetUserId?: string }) => {
    if (!user) return;
    fetch("/api/search/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => {});
  };

  const handleDeleteHistory = async (id?: string) => {
    if (id) {
      setHistory((prev) => prev.filter((h) => h.id !== id));
      fetch(`/api/search/history?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      }).catch(() => {});
    } else {
      setHistory([]);
      fetch("/api/search/history", { method: "DELETE" }).catch(() => {});
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    void saveHistory({ query: trimmed });
    setActiveDrawer(null);
    router.push(`/explore?q=${encodeURIComponent(trimmed)}`);
  };

  return (
    <>
      <div
        className="hidden md:block fixed inset-0 z-30 bg-transparent"
        onClick={() => setActiveDrawer(null)}
      />
      <aside
        role="dialog"
        aria-label={t.nav.search}
        className="hidden md:flex fixed top-0 left-[72px] bottom-0 w-[397px] z-40 bg-[var(--ig-primary-bg)] border-r border-[var(--ig-separator)] rounded-r-[16px] flex-col ig-drawer-in"
        style={{ boxShadow: "4px 0 24px rgba(0, 0, 0, 0.16)" }}
      >
        {/* Header + Input */}
        <div className="px-6 pt-6 pb-5 border-b border-[var(--ig-separator)]">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-[24px] font-bold leading-[30px] text-[var(--ig-primary-text)]">
              {t.nav.search}
            </h2>
            <button
              type="button"
              onClick={() => setActiveDrawer(null)}
              aria-label={t.feed.cancel}
              className="p-1.5 rounded-full text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
            >
              <CloseIcon size={18} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="relative flex items-center">
            <SearchIcon
              size={16}
              className="absolute left-3.5 text-[var(--ig-secondary-text)] pointer-events-none"
            />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.explore.searchPlaceholder}
              className="w-full h-[40px] pl-10 pr-9 rounded-[10px] bg-[var(--ig-secondary-bg)] text-[14px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={t.feed.cancel}
                className="absolute right-3 w-4 h-4 rounded-full bg-[var(--ig-secondary-text)]/35 text-[var(--ig-primary-bg)] flex items-center justify-center hover:opacity-80"
              >
                <CloseIcon size={10} />
              </button>
            )}
          </form>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-3 py-3">
          {query.trim() ? (
            loading ? (
              <div className="space-y-3 px-3 py-2">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full ig-skeleton" />
                    <div className="flex-1 space-y-2">
                      <div className="w-28 h-3 rounded ig-skeleton" />
                      <div className="w-20 h-2.5 rounded ig-skeleton" />
                    </div>
                  </div>
                ))}
              </div>
            ) : users.length === 0 && hashtags.length === 0 ? (
              <div className="py-16 text-center text-[14px] text-[var(--ig-secondary-text)]">
                {t.explore.noResults}
              </div>
            ) : (
              <div className="space-y-1">
                {users.map((u) => (
                  <Link
                    key={u.id}
                    href={`/${encodeURIComponent(u.username)}`}
                    onClick={() => {
                      void saveHistory({ targetUserId: u.id, query: u.username });
                      setActiveDrawer(null);
                    }}
                    className="flex items-center gap-3 px-3 py-2 rounded-[10px] hover:bg-[var(--ig-hover-bg)] transition-colors"
                  >
                    <UserAvatar src={u.avatarUrl} alt={u.username} size={44} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 text-[14px] font-semibold truncate">
                        <span className="truncate">{u.username}</span>
                        {u.isVerified && <VerifiedBadgeIcon size={13} className="shrink-0" />}
                      </div>
                      <div className="text-[13px] text-[var(--ig-secondary-text)] truncate">
                        {u.fullName}
                      </div>
                    </div>
                  </Link>
                ))}

                {hashtags.map((tag) => (
                  <Link
                    key={tag.id}
                    href={`/explore?tag=${encodeURIComponent(tag.name)}`}
                    onClick={() => {
                      void saveHistory({ query: `#${tag.name}` });
                      setActiveDrawer(null);
                    }}
                    className="flex items-center gap-3 px-3 py-2 rounded-[10px] hover:bg-[var(--ig-hover-bg)] transition-colors"
                  >
                    <div className="w-11 h-11 rounded-full border border-[var(--ig-separator)] flex items-center justify-center text-[18px] font-semibold text-[var(--ig-primary-text)] shrink-0">
                      #
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-semibold truncate">#{tag.name}</div>
                      <div className="text-[13px] text-[var(--ig-secondary-text)]">
                        {tag.postCount} {locale.startsWith("zh") ? "篇帖子" : "posts"}
                      </div>
                    </div>
                  </Link>
                ))}

                <button
                  type="button"
                  onClick={() => {
                    void saveHistory({ query: query.trim() });
                    setActiveDrawer(null);
                    router.push(`/explore?q=${encodeURIComponent(query.trim())}`);
                  }}
                  className="w-full mt-2 py-2.5 px-3 rounded-[10px] text-[13px] font-semibold text-[var(--ig-link-text)] hover:bg-[var(--ig-hover-bg)] text-center transition-colors"
                >
                  {locale.startsWith("zh")
                    ? `在探索中查看「${query.trim()}」的全部结果`
                    : `See all results for "${query.trim()}"`}
                </button>
              </div>
            )
          ) : (
            <div>
              <div className="flex items-center justify-between px-3 py-2 mb-1">
                <span className="text-[15px] font-semibold text-[var(--ig-primary-text)]">
                  {t.explore.recent}
                </span>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteHistory()}
                    className="text-[13px] font-semibold text-[var(--ig-link-text)] hover:text-[var(--ig-link-hover)]"
                  >
                    {t.explore.clearAll}
                  </button>
                )}
              </div>

              {history.length === 0 ? (
                <div className="py-20 text-center text-[14px] text-[var(--ig-secondary-text)]">
                  {t.explore.noRecentSearches}
                </div>
              ) : (
                <div className="space-y-0.5">
                  {history.map((item) =>
                    item.targetUser ? (
                      <div
                        key={item.id}
                        className="flex items-center gap-2 px-3 py-2 rounded-[10px] hover:bg-[var(--ig-hover-bg)] transition-colors"
                      >
                        <Link
                          href={`/${encodeURIComponent(item.targetUser.username)}`}
                          onClick={() => setActiveDrawer(null)}
                          className="flex items-center gap-3 flex-1 min-w-0"
                        >
                          <UserAvatar
                            src={item.targetUser.avatarUrl}
                            alt={item.targetUser.username}
                            size={44}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1 text-[14px] font-semibold truncate">
                              <span className="truncate">{item.targetUser.username}</span>
                              {item.targetUser.isVerified && (
                                <VerifiedBadgeIcon size={13} className="shrink-0" />
                              )}
                            </div>
                            <div className="text-[13px] text-[var(--ig-secondary-text)] truncate">
                              {item.targetUser.fullName}
                            </div>
                          </div>
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleDeleteHistory(item.id)}
                          aria-label={t.feed.delete}
                          className="p-1.5 text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
                        >
                          <CloseIcon size={14} />
                        </button>
                      </div>
                    ) : (
                      <div
                        key={item.id}
                        className="flex items-center gap-2 px-3 py-2 rounded-[10px] hover:bg-[var(--ig-hover-bg)] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const qStr = item.query || "";
                            setQuery(qStr);
                          }}
                          className="flex items-center gap-3 flex-1 min-w-0 text-left"
                        >
                          <div className="w-11 h-11 rounded-full border border-[var(--ig-separator)] flex items-center justify-center text-[var(--ig-secondary-text)] shrink-0">
                            <SearchIcon size={18} />
                          </div>
                          <span className="text-[14px] font-medium truncate">
                            {item.query}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteHistory(item.id)}
                          aria-label={t.feed.delete}
                          className="p-1.5 text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
                        >
                          <CloseIcon size={14} />
                        </button>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
