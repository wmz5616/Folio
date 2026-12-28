"use client";

import React, { useState, useEffect, useCallback, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { usePullToRefresh } from "@/hooks/useMobileGestures";
import { fmt } from "@/i18n";
import { UserAvatar } from "@/components/common/UserAvatar";
import { LanguageSelect } from "@/components/common/LanguageSelect";
import {
  HeartIcon,
  CommentIcon,
  CarouselIcon,
  ReelsIcon,
  CloseIcon,
  SearchIcon,
  ChevronLeftIcon,
  VerifiedBadgeIcon,
} from "@/components/icons/InstagramIcons";
import { formatCount } from "@/lib/format";
import { getCached, setCached } from "@/lib/client-cache";
import type { PostDTO } from "@/types/instagram";

interface SearchUser {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string;
  isVerified: boolean;
  isFollowing?: boolean;
}

interface SearchHashtag {
  id: string;
  name: string;
  postCount: number;
}

interface HistoryEntry {
  id: string;
  query: string;
  type: string;
  user: SearchUser | null;
}

function ExploreContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { openPostModal, feedVersion, user, isIOS, t, locale } = useApp();

  const activeTag = searchParams.get("tag");
  const exploreCacheKey = `explore:${activeTag || "all"}`;
  const cachedExplore = getCached<{ posts: PostDTO[]; nextCursor: string | null }>(exploreCacheKey);
  const [posts, setPosts] = useState<PostDTO[]>(() => cachedExplore?.posts ?? []);
  const [nextCursor, setNextCursor] = useState<string | null>(() => cachedExplore?.nextCursor ?? null);
  const [loading, setLoading] = useState(() => !cachedExplore);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const requestIdRef = useRef(0);

  const [searchFocused, setSearchFocused] = useState(false);
  const [query, setQuery] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchUsers, setSearchUsers] = useState<SearchUser[]>([]);
  const [searchTags, setSearchTags] = useState<SearchHashtag[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const loadExplore = useCallback(
    async (cursor?: string | null, silent = false) => {
      const isInitial = !cursor;
      let reqId = requestIdRef.current;

      if (isInitial) {
        reqId = ++requestIdRef.current;
        loadingMoreRef.current = false;
        setLoadingMore(false);
        if (!silent) setLoading(true);
      } else {
        if (loadingMoreRef.current) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
      }

      try {
        const params = new URLSearchParams({ limit: "24" });
        if (activeTag) params.set("tag", activeTag);
        if (cursor) params.set("cursor", cursor);

        const res = await fetch(`/api/explore?${params.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (reqId !== requestIdRef.current) return;

        const nextPosts: PostDTO[] = data.posts || [];
        const cursorVal: string | null = data.nextCursor ?? null;

        if (isInitial) {
          setPosts(nextPosts);
          setNextCursor(cursorVal);
          setCached(exploreCacheKey, { posts: nextPosts, nextCursor: cursorVal });
        } else {
          setPosts((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            const fresh = nextPosts.filter((p) => !seen.has(p.id));
            return [...prev, ...fresh];
          });
          setNextCursor(cursorVal);
        }
      } finally {
        if (reqId === requestIdRef.current) {
          if (isInitial) {
            setLoading(false);
          } else {
            loadingMoreRef.current = false;
            setLoadingMore(false);
          }
        }
      }
    },
    [activeTag, exploreCacheKey]
  );

  useEffect(() => {
    const hit = getCached<{ posts: PostDTO[]; nextCursor: string | null }>(exploreCacheKey);
    if (hit && feedVersion === 0) {
      setPosts(hit.posts);
      setNextCursor(hit.nextCursor);
      setLoading(false);
      void loadExplore(null, true);
    } else {
      void loadExplore(null, false);
    }
  }, [loadExplore, exploreCacheKey, feedVersion]);

  useEffect(() => {
    if (searchFocused) return;
    const el = sentinelRef.current;
    if (!el || !nextCursor || loading) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loadingMoreRef.current) {
          void loadExplore(nextCursor);
        }
      },
      { rootMargin: "400px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [nextCursor, loading, searchFocused, loadExplore]);

  const { pullDistance, refreshing, pullHandlers } = usePullToRefresh(async () => {
    await loadExplore(null, true);
  });

  useEffect(() => {
    if (!searchFocused || !user) return;
    fetch("/api/search/history")
      .then((r) => r.json())
      .then((data) => setHistory(data.history || []))
      .catch(() => {});
  }, [searchFocused, user]);

  useEffect(() => {
    if (!searchFocused) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchUsers([]);
      setSearchTags([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
        if (res.ok) {
          const data = await res.json();
          setSearchUsers(data.users || []);
          setSearchTags(data.hashtags || []);
        }
      } finally {
        setSearchLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query, searchFocused]);

  const recordHistory = (q: string, type: "user" | "hashtag", targetId?: string) => {
    if (!user) return;
    fetch("/api/search/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: q, type, targetId }),
    }).catch(() => {});
  };

  const removeHistoryItem = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setHistory((prev) => prev.filter((h) => h.id !== id));
    await fetch(`/api/search/history?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  };

  const clearAllHistory = async () => {
    setHistory([]);
    await fetch("/api/search/history", { method: "DELETE" });
  };

  const searchBarControls = (
    <>
      {searchFocused && (
        <button
          type="button"
          onClick={() => {
            setSearchFocused(false);
            setQuery("");
          }}
          className="p-1.5 rounded-full hover:bg-[var(--ig-hover-bg)] shrink-0"
          aria-label={t.explore.backToExplore}
        >
          <ChevronLeftIcon size={22} />
        </button>
      )}

      <div className="relative flex-1 flex items-center">
        <span className="absolute left-4 text-[var(--ig-secondary-text)] pointer-events-none">
          <SearchIcon size={17} />
        </span>
        <input
          type="text"
          name="explore-search"
          value={query}
          onFocus={() => setSearchFocused(true)}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.explore.searchPlaceholder}
          className="w-full h-[36px] md:h-[40px] pl-11 pr-10 rounded-[25px] bg-[var(--ig-secondary-bg)] text-[16px] md:text-[17px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none"
        />
        {(query || searchFocused) && (
          <button
            type="button"
            onClick={() => {
              if (query) setQuery("");
              else setSearchFocused(false);
            }}
            className="absolute right-3.5 w-4 h-4 rounded-full bg-[var(--ig-secondary-text)] text-[var(--ig-primary-bg)] flex items-center justify-center hover:opacity-80"
          >
            <CloseIcon size={10} />
          </button>
        )}
      </div>
    </>
  );

  return (
    <div
      className={`w-full max-w-[1440px] mx-auto px-0 md:px-6 pt-0 md:pt-6 ${
        isIOS ? "pb-12 md:pb-20" : "pb-8 md:pb-20"
      }`}
    >
      {/* Mobile Sticky Search Header (Liquid Glass on iOS + safe-area top padding) */}
      <header
        className={`md:hidden sticky top-0 z-20 border-b border-[var(--ig-separator)]/35 mb-2 ${
          isIOS
            ? "ios-liquid-glass-header"
            : "safe-pt bg-[var(--ig-primary-bg)]/95 backdrop-blur-md"
        }`}
      >
        <div className="px-4 py-2.5 flex items-center gap-3">
          {searchBarControls}
        </div>
      </header>

      {/* Desktop Search Bar */}
      <div className="hidden md:flex w-full max-w-[591px] mx-auto px-0 mb-6 items-center gap-3">
        {searchBarControls}
      </div>

      {searchFocused ? (
        <div className="w-full max-w-[591px] mx-auto px-4 md:px-0 min-h-[68vh] flex flex-col justify-between">
          <div>
            {!query.trim() ? (
              <div>
                <div className="flex items-center justify-between py-2 mb-3">
                  <span className="text-[16px] font-bold">{t.explore.recent}</span>
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={clearAllHistory}
                      className="text-[14px] font-semibold text-[var(--ig-link-text)] hover:text-[var(--ig-link-hover)]"
                    >
                      {t.explore.clearAll}
                    </button>
                  )}
                </div>

                {history.length === 0 ? (
                  <div className="py-20 text-center text-sm text-[var(--ig-secondary-text)]">
                    {t.explore.noRecentSearches}
                  </div>
                ) : (
                  <div className="space-y-1">
                    {history.map((item) => {
                      if (item.type === "hashtag") {
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setSearchFocused(false);
                              router.push(`/explore/tags/${encodeURIComponent(item.query)}`);
                            }}
                            className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-[var(--ig-hover-bg)] text-left"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-11 h-11 rounded-full border border-[var(--ig-separator)] flex items-center justify-center text-lg font-medium shrink-0">
                                #
                              </div>
                              <div className="min-w-0">
                                <div className="font-semibold text-sm truncate">#{item.query}</div>
                                <div className="text-xs text-[var(--ig-secondary-text)]">
                                  {t.explore.hashtag}
                                </div>
                              </div>
                            </div>
                            <span
                              onClick={(e) => removeHistoryItem(item.id, e)}
                              className="p-2 text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
                            >
                              <CloseIcon size={14} />
                            </span>
                          </button>
                        );
                      }

                      const u = item.user;
                      return (
                        <Link
                          key={item.id}
                          href={`/${encodeURIComponent(u?.username || item.query)}`}
                          className="flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-[var(--ig-hover-bg)]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <UserAvatar
                              src={u?.avatarUrl || ""}
                              alt={u?.username || item.query}
                              size={44}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 font-semibold text-sm truncate">
                                <span className="truncate">{u?.username || item.query}</span>
                                {u?.isVerified && <VerifiedBadgeIcon size={12} />}
                              </div>
                              {u?.fullName && (
                                <div className="text-sm text-[var(--ig-secondary-text)] truncate">
                                  {u.fullName}
                                </div>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => removeHistoryItem(item.id, e)}
                            className="p-2 text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
                          >
                            <CloseIcon size={14} />
                          </button>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : searchLoading ? (
              <div className="space-y-4 py-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full ig-skeleton" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-32 rounded ig-skeleton" />
                      <div className="h-3 w-24 rounded ig-skeleton" />
                    </div>
                  </div>
                ))}
              </div>
            ) : searchUsers.length === 0 && searchTags.length === 0 ? (
              <div className="py-20 text-center text-sm text-[var(--ig-secondary-text)]">
                {t.explore.noResults}
              </div>
            ) : (
              <div className="space-y-1">
                {searchTags.map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => {
                      recordHistory(tag.name, "hashtag");
                      setSearchFocused(false);
                      setQuery("");
                      router.push(`/explore/tags/${encodeURIComponent(tag.name)}`);
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--ig-hover-bg)] text-left"
                  >
                    <div className="w-11 h-11 rounded-full border border-[var(--ig-separator)] flex items-center justify-center text-lg font-medium shrink-0">
                      #
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">#{tag.name}</div>
                      <div className="text-xs text-[var(--ig-secondary-text)]">
                        {fmt(t.explore.postCount, { count: formatCount(tag.postCount, locale) })}
                      </div>
                    </div>
                  </button>
                ))}

                {searchUsers.map((u) => (
                  <Link
                    key={u.id}
                    href={`/${encodeURIComponent(u.username)}`}
                    onClick={() => recordHistory(u.username, "user", u.id)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--ig-hover-bg)]"
                  >
                    <UserAvatar src={u.avatarUrl} alt={u.username} size={44} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 font-semibold text-sm truncate">
                        <span className="truncate">{u.username}</span>
                        {u.isVerified && <VerifiedBadgeIcon size={12} />}
                      </div>
                      <div className="text-sm text-[var(--ig-secondary-text)] truncate">
                        {u.fullName}
                        {u.isFollowing ? ` · ${t.explore.followingTag}` : ""}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <footer className="pt-12 pb-4 text-center text-xs text-[var(--ig-tertiary-text)] flex flex-col items-center gap-2">
            <div className="flex flex-wrap justify-center gap-x-3 gap-y-1">
              {t.rightSidebar.footerLinks.map((item) => (
                <span key={item} className="hover:underline cursor-pointer">
                  {item}
                </span>
              ))}
            </div>
            <div className="flex items-center gap-4">
              <LanguageSelect />
              <span>© 2026 Instagram from Meta</span>
            </div>
          </footer>
        </div>
      ) : (
        <div {...pullHandlers} className="w-full max-w-[1060px] mx-auto">
          {(pullDistance > 4 || refreshing) && (
            <div
              className="md:hidden w-full flex items-center justify-center overflow-hidden transition-[height] duration-150"
              style={{ height: `${Math.max(refreshing ? 44 : 0, pullDistance)}px` }}
            >
              <div
                className={`w-6 h-6 rounded-full border-2 border-[var(--ig-secondary-text)] border-t-[var(--ig-primary-text)] ${
                  refreshing ? "animate-spin" : ""
                }`}
                style={
                  !refreshing ? { transform: `rotate(${pullDistance * 4}deg)` } : undefined
                }
              />
            </div>
          )}
          {activeTag && (
            <div className="flex items-center justify-between mb-4 px-4 md:px-1">
              <div>
                <h1 className="text-xl font-bold">#{activeTag}</h1>
                <p className="text-xs text-[var(--ig-secondary-text)]">
                  {fmt(t.explore.postCount, { count: formatCount(posts.length, locale) })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => router.push("/explore")}
                className="flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-lg bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)]"
              >
                <CloseIcon size={12} />
                {t.explore.clearFilter}
              </button>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-3 lg:grid-cols-4 gap-[2px] rounded-t-[12px] overflow-hidden">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="aspect-[3/4] ig-skeleton" />
              ))}
            </div>
          ) : posts.length === 0 ? (
            <div className="py-20 text-center text-sm text-[var(--ig-secondary-text)]">
              {t.explore.noPosts}
            </div>
          ) : (
            <>
              <div className="grid lg:hidden grid-cols-3 gap-[1.5px]">
                {posts.map((post) => {
                  const media = post.media[0];
                  const thumb = media?.thumbnailUrl || media?.mediaUrl;

                  return (
                    <button
                      key={post.id}
                      type="button"
                      onClick={() => openPostModal(post.id)}
                      className="group relative aspect-[3/4] overflow-hidden bg-[var(--ig-secondary-bg)] block w-full"
                    >
                      {media?.mediaType === "VIDEO" && !media.thumbnailUrl ? (
                        <video
                          src={media.mediaUrl}
                          muted
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <img
                          src={thumb}
                          alt={post.caption || post.author.username}
                          className="w-full h-full object-cover"
                          style={{ filter: media?.filterCss || undefined }}
                        />
                      )}

                      {post.type === "REEL" ? (
                        <span className="absolute top-2 right-2 text-white drop-shadow">
                          <ReelsIcon size={18} active />
                        </span>
                      ) : post.media.length > 1 ? (
                        <span className="absolute top-2 right-2 text-white drop-shadow">
                          <CarouselIcon size={18} />
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <div className="hidden lg:grid lg:grid-cols-4 gap-[2px] rounded-t-[12px] overflow-hidden">
                {posts.map((post) => {
                  const media = post.media[0];
                  const thumb = media?.thumbnailUrl || media?.mediaUrl;

                  return (
                    <button
                      key={post.id}
                      type="button"
                      onClick={() => openPostModal(post.id)}
                      className="group relative aspect-[3/4] overflow-hidden bg-[var(--ig-secondary-bg)] block w-full"
                    >
                      {media?.mediaType === "VIDEO" && !media.thumbnailUrl ? (
                        <video
                          src={media.mediaUrl}
                          muted
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <img
                          src={thumb}
                          alt={post.caption || post.author.username}
                          className="w-full h-full object-cover"
                          style={{ filter: media?.filterCss || undefined }}
                        />
                      )}

                      {post.type === "REEL" ? (
                        <span className="absolute top-2.5 right-2.5 text-white drop-shadow">
                          <ReelsIcon size={22} active />
                        </span>
                      ) : post.media.length > 1 ? (
                        <span className="absolute top-2.5 right-2.5 text-white drop-shadow">
                          <CarouselIcon size={22} />
                        </span>
                      ) : null}

                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-6 text-white font-bold text-[15px]">
                        <span className="flex items-center gap-1.5">
                          <HeartIcon size={20} active />
                          {formatCount(post.likeCount, locale)}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <CommentIcon size={20} />
                          {formatCount(post.commentCount, locale)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {nextCursor && (
                <div ref={sentinelRef} className="flex justify-center items-center py-6 min-h-[56px]">
                  {loadingMore && (
                    <div
                      className="w-6 h-6 rounded-full border-2 border-[var(--ig-secondary-text)] border-t-[var(--ig-primary-text)] animate-spin"
                      aria-label={t.feed.loading}
                    />
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function ExplorePage() {
  return (
    <Suspense
      fallback={
        <div className="w-full max-w-[1060px] mx-auto px-6 py-6 grid grid-cols-3 lg:grid-cols-4 gap-[2px] rounded-t-[12px] overflow-hidden">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-[3/4] ig-skeleton" />
          ))}
        </div>
      }
    >
      <ExploreContent />
    </Suspense>
  );
}
