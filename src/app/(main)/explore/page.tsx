"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { usePullToRefresh } from "@/hooks/useMobileGestures";
import { fmt } from "@/i18n";
import { UserAvatar } from "@/components/common/UserAvatar";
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

type SearchTab = "top" | "accounts" | "reels" | "tags" | "audio" | "places";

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

interface SearchReel {
  id: string;
  caption: string | null;
  audioName: string | null;
  location: string | null;
  author: {
    id: string;
    username: string;
    avatarUrl: string;
    isVerified: boolean;
  };
  thumbnailUrl: string;
  mediaUrl: string;
  likeCount: number;
  commentCount: number;
  viewCount: number;
}

interface SearchAudio {
  name: string;
  postCount: number;
  authorUsername: string;
  coverUrl: string;
}

interface SearchPlace {
  name: string;
  postCount: number;
  coverUrl: string;
}

interface TrendingTag {
  name: string;
  postCount: number;
}

interface HistoryEntry {
  id: string;
  query: string;
  type: string;
  user: SearchUser | null;
}

interface ExploreCachePayload {
  posts: PostDTO[];
  nextCursor: string | null;
  trendingTags: TrendingTag[];
}

type ExploreBlock =
  | {
      kind: "bento";
      key: string;
      tall: PostDTO;
      smalls: PostDTO[];
      tallOnRight: boolean;
    }
  | {
      kind: "row";
      key: string;
      items: PostDTO[];
    };

function buildExploreBlocks(posts: PostDTO[]): ExploreBlock[] {
  const blocks: ExploreBlock[] = [];
  let blockIdx = 0;
  for (let i = 0; i < posts.length; i += 5) {
    const chunk = posts.slice(i, i + 5);
    if (chunk.length === 5) {
      const reelPos = chunk.findIndex(
        (p) => p.type === "REEL" || p.media[0]?.mediaType === "VIDEO"
      );
      const tallIdx = reelPos >= 0 ? reelPos : 0;
      const tall = chunk[tallIdx];
      const smalls = chunk.filter((_, idx) => idx !== tallIdx);
      blocks.push({
        kind: "bento",
        key: `bento-${blockIdx}-${tall.id}`,
        tall,
        smalls,
        tallOnRight: blockIdx % 2 === 0,
      });
      blockIdx++;
    } else if (chunk.length > 0) {
      blocks.push({
        kind: "row",
        key: `row-${i}-${chunk[0].id}`,
        items: chunk,
      });
    }
  }
  return blocks;
}

function PlayTriangleIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M5.888 22.5a3.46 3.46 0 0 1-1.721-.46l-.003-.002a3.451 3.451 0 0 1-1.72-2.982V4.943a3.445 3.445 0 0 1 5.163-2.987l12.226 7.059a3.444 3.444 0 0 1-.001 5.967l-12.22 7.056a3.462 3.462 0 0 1-1.724.462Z" />
    </svg>
  );
}

function MusicNoteIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>
  );
}

function LocationPinIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function ExploreContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { openPostModal, feedVersion, user, isIOS, t, locale } = useApp();

  const activeTag = searchParams.get("tag");
  const activeAudio = searchParams.get("audio");
  const activeLocation = searchParams.get("location");
  const exploreCacheKey = `explore:${activeTag || ""}:${activeAudio || ""}:${activeLocation || ""}`;
  const cachedExplore = getCached<ExploreCachePayload>(exploreCacheKey);

  const [posts, setPosts] = useState<PostDTO[]>(() => cachedExplore?.posts ?? []);
  const [trendingTags, setTrendingTags] = useState<TrendingTag[]>(
    () => cachedExplore?.trendingTags ?? []
  );
  const [nextCursor, setNextCursor] = useState<string | null>(
    () => cachedExplore?.nextCursor ?? null
  );
  const [loading, setLoading] = useState(() => !cachedExplore);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const requestIdRef = useRef(0);

  const [searchFocused, setSearchFocused] = useState(false);
  const [searchTab, setSearchTab] = useState<SearchTab>("top");
  const [query, setQuery] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchUsers, setSearchUsers] = useState<SearchUser[]>([]);
  const [searchTags, setSearchTags] = useState<SearchHashtag[]>([]);
  const [searchReels, setSearchReels] = useState<SearchReel[]>([]);
  const [searchAudio, setSearchAudio] = useState<SearchAudio[]>([]);
  const [searchPlaces, setSearchPlaces] = useState<SearchPlace[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [suggestedUsers, setSuggestedUsers] = useState<SearchUser[]>([]);

  useEffect(() => {
    if (!searchFocused || suggestedUsers.length > 0) return;
    fetch("/api/users/suggestions", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { users: [] }))
      .then((d) => {
        if (Array.isArray(d.users)) setSuggestedUsers(d.users.slice(0, 6));
      })
      .catch(() => {});
  }, [searchFocused, suggestedUsers.length]);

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
        const params = new URLSearchParams({ limit: "25" });
        if (activeTag) params.set("tag", activeTag);
        if (activeAudio) params.set("audio", activeAudio);
        if (activeLocation) params.set("location", activeLocation);
        if (cursor) params.set("cursor", cursor);

        const res = await fetch(`/api/explore?${params.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (reqId !== requestIdRef.current) return;

        const nextPosts: PostDTO[] = data.posts || [];
        const cursorVal: string | null = data.nextCursor ?? null;
        const nextTrending: TrendingTag[] = Array.isArray(data.trendingTags)
          ? data.trendingTags
          : [];

        if (isInitial) {
          setPosts(nextPosts);
          setNextCursor(cursorVal);
          if (nextTrending.length > 0) {
            setTrendingTags(nextTrending);
          }
          setCached(exploreCacheKey, {
            posts: nextPosts,
            nextCursor: cursorVal,
            trendingTags: nextTrending.length > 0 ? nextTrending : trendingTags,
          });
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
    [activeTag, activeAudio, activeLocation, exploreCacheKey] // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    const hit = getCached<ExploreCachePayload>(exploreCacheKey);
    if (hit && feedVersion === 0) {
      setPosts(hit.posts);
      setNextCursor(hit.nextCursor);
      if (hit.trendingTags?.length) setTrendingTags(hit.trendingTags);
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
      setSearchReels([]);
      setSearchAudio([]);
      setSearchPlaces([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}&type=${searchTab}`
        );
        if (res.ok) {
          const data = await res.json();
          setSearchUsers(data.users || []);
          setSearchTags(data.hashtags || []);
          setSearchReels(data.reels || []);
          setSearchAudio(data.audio || []);
          setSearchPlaces(data.places || []);
        }
      } finally {
        setSearchLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query, searchFocused, searchTab]);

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

  const blocks = useMemo(() => buildExploreBlocks(posts), [posts]);

  const searchTabs: Array<{ id: SearchTab; label: string }> = [
    { id: "top", label: t.explore.tabTop },
    { id: "accounts", label: t.explore.tabAccounts },
    { id: "reels", label: t.explore.tabReels },
    { id: "tags", label: t.explore.tabTags },
    { id: "audio", label: t.explore.tabAudio },
    { id: "places", label: t.explore.tabPlaces },
  ];

  const hasAnySearchResults =
    searchUsers.length > 0 ||
    searchTags.length > 0 ||
    searchReels.length > 0 ||
    searchAudio.length > 0 ||
    searchPlaces.length > 0;

  const renderExploreTile = (post: PostDTO, isTall: boolean) => {
    const media = post.media[0];
    const thumb = media?.thumbnailUrl || media?.mediaUrl;
    const isReel = post.type === "REEL" || media?.mediaType === "VIDEO";

    return (
      <button
        key={post.id}
        type="button"
        onClick={() => openPostModal(post.id)}
        className={`group relative overflow-hidden bg-[var(--ig-secondary-bg)] block w-full ${
          isTall ? "h-full min-h-0" : "aspect-square"
        }`}
      >
        {media?.mediaType === "VIDEO" && !media.thumbnailUrl ? (
          <video
            src={media.mediaUrl}
            muted
            playsInline
            preload="metadata"
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <img
            src={thumb}
            alt={post.caption || post.author.username}
            className="absolute inset-0 w-full h-full object-cover"
            style={{ filter: media?.filterCss || undefined }}
          />
        )}

        {isReel ? (
          <span className="absolute top-2 right-2 text-white drop-shadow">
            <ReelsIcon size={18} active />
          </span>
        ) : post.media.length > 1 ? (
          <span className="absolute top-2 right-2 text-white drop-shadow">
            <CarouselIcon size={18} />
          </span>
        ) : null}

        {isReel && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/65 via-black/20 to-transparent flex items-end px-2 pb-1.5">
            <span className="inline-flex items-center gap-1 text-white text-[12px] font-semibold drop-shadow">
              <PlayTriangleIcon size={11} />
              {formatCount(post.viewCount ?? 0, locale)}
            </span>
          </div>
        )}

        <div className="hidden lg:flex absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity items-center justify-center gap-5 text-white font-bold text-[15px]">
          <span className="flex items-center gap-1.5">
            <HeartIcon size={19} active />
            {formatCount(post.likeCount, locale)}
          </span>
          <span className="flex items-center gap-1.5">
            <CommentIcon size={19} />
            {formatCount(post.commentCount, locale)}
          </span>
        </div>
      </button>
    );
  };

  const searchBarControls = (
    <>
      {searchFocused && (
        <button
          type="button"
          onClick={() => {
            setSearchFocused(false);
            setQuery("");
            setSearchTab("top");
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
          className="w-full h-[36px] md:h-[40px] pl-11 pr-10 rounded-[25px] bg-[var(--ig-secondary-bg)] text-[16px] md:text-[16px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={t.feed.cancel}
            className="absolute right-3.5 w-4 h-4 rounded-full bg-[var(--ig-secondary-text)] text-[var(--ig-primary-bg)] flex items-center justify-center hover:opacity-80"
          >
            <CloseIcon size={10} />
          </button>
        )}
      </div>
    </>
  );

  const activeFilterLabel = activeTag
    ? `#${activeTag}`
    : activeAudio
      ? `♪ ${activeAudio}`
      : activeLocation
        ? activeLocation
        : null;

  return (
    <div
      className={`w-full max-w-[1440px] mx-auto px-0 md:px-6 pt-0 md:pt-6 ${
        isIOS ? "pb-12 md:pb-20" : "pb-8 md:pb-20"
      }`}
    >
      {/* Mobile Sticky Search Header */}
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
      <div className="hidden md:flex w-full max-w-[591px] mx-auto px-0 mb-5 items-center gap-3">
        {searchBarControls}
      </div>

      {searchFocused ? (
        <div className="w-full max-w-[591px] mx-auto px-4 md:px-0 pb-24 md:pb-12">
          <div>
            {!query.trim() ? (
              <div className="space-y-6">
                <div>
                  <div className="flex items-center justify-between py-1.5 mb-2">
                    <span className="text-[15px] font-bold text-[var(--ig-primary-text)]">
                      {t.explore.recent}
                    </span>
                    {history.length > 0 && (
                      <button
                        type="button"
                        onClick={clearAllHistory}
                        className="text-[13.5px] font-semibold text-[var(--ig-link-text)] hover:text-[var(--ig-link-hover)]"
                      >
                        {t.explore.clearAll}
                      </button>
                    )}
                  </div>

                  {history.length === 0 ? (
                    <div className="py-7 rounded-[14px] bg-[var(--ig-secondary-bg)]/50 text-center flex flex-col items-center gap-2">
                      <span className="w-10 h-10 rounded-full bg-[var(--ig-secondary-bg)] flex items-center justify-center text-[var(--ig-secondary-text)]">
                        <SearchIcon size={18} />
                      </span>
                      <span className="text-[13px] text-[var(--ig-secondary-text)]">
                        {t.explore.noRecentSearches}
                      </span>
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

                {/* Trending topics quick discovery */}
                {trendingTags.length > 0 && (
                  <div>
                    <div className="text-[14px] font-bold text-[var(--ig-primary-text)] mb-2.5">
                      {locale === "zh-TW"
                        ? "熱門話題"
                        : locale.startsWith("zh")
                        ? "热门话题"
                        : locale === "ja"
                        ? "トレンド"
                        : locale === "ko"
                        ? "인기 태그"
                        : "Trending"}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {trendingTags.slice(0, 10).map((tg) => (
                        <button
                          key={tg.name}
                          type="button"
                          onClick={() => {
                            setSearchFocused(false);
                            router.push(`/explore?tag=${encodeURIComponent(tg.name)}`);
                          }}
                          className="h-[32px] px-3 rounded-full bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-hover-bg)] text-[13px] font-medium text-[var(--ig-primary-text)] transition-colors"
                        >
                          #{tg.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Suggested accounts discovery */}
                {suggestedUsers.length > 0 && (
                  <div>
                    <div className="text-[14px] font-bold text-[var(--ig-primary-text)] mb-2">
                      {locale === "zh-TW"
                        ? "推薦探索"
                        : locale.startsWith("zh")
                        ? "推荐用户"
                        : locale === "ja"
                        ? "おすすめアカウント"
                        : locale === "ko"
                        ? "추천 계정"
                        : "Suggested accounts"}
                    </div>
                    <div className="space-y-1">
                      {suggestedUsers.map((u) => (
                        <Link
                          key={u.id}
                          href={`/${encodeURIComponent(u.username)}`}
                          onClick={() => setSearchFocused(false)}
                          className="flex items-center gap-3 px-2 py-2 rounded-xl hover:bg-[var(--ig-hover-bg)] transition-colors"
                        >
                          <UserAvatar src={u.avatarUrl} alt={u.username} size={42} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1 text-[14px] font-semibold truncate">
                              <span className="truncate">{u.username}</span>
                              {u.isVerified && <VerifiedBadgeIcon size={12} />}
                            </div>
                            {u.fullName && (
                              <div className="text-[12.5px] text-[var(--ig-secondary-text)] truncate">
                                {u.fullName}
                              </div>
                            )}
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div>
                {/* 6 Category Tabs */}
                <div className="flex items-center justify-between overflow-x-auto no-scrollbar border-b border-[var(--ig-separator)]/70 mb-3 -mx-4 px-2 md:mx-0 md:px-0">
                  {searchTabs.map((tab) => {
                    const active = searchTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSearchTab(tab.id)}
                        className={`relative flex-1 min-w-[54px] px-2 py-2.5 text-[13.5px] font-semibold whitespace-nowrap text-center transition-colors outline-none ${
                          active
                            ? "text-[var(--ig-primary-text)]"
                            : "text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
                        }`}
                      >
                        {tab.label}
                        {active && (
                          <span className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full bg-[var(--ig-primary-text)]" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {searchLoading ? (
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
                ) : !hasAnySearchResults ? (
                  <div className="py-20 text-center text-sm text-[var(--ig-secondary-text)]">
                    {t.explore.noResults}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Accounts */}
                    {(searchTab === "top" || searchTab === "accounts") &&
                      searchUsers.length > 0 && (
                        <div className="space-y-0.5">
                          {searchUsers.map((u) => (
                            <Link
                              key={u.id}
                              href={`/${encodeURIComponent(u.username)}`}
                              onClick={() => recordHistory(u.username, "user", u.id)}
                              className="flex items-center justify-between gap-3 -mx-2 px-2 py-2 rounded-xl hover:bg-[var(--ig-hover-bg)] active:bg-[var(--ig-hover-bg)] outline-none transition-colors"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <UserAvatar src={u.avatarUrl} alt={u.username} size={44} />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1 font-semibold text-[14px] leading-[18px] truncate">
                                    <span className="truncate">{u.username}</span>
                                    {u.isVerified && <VerifiedBadgeIcon size={12} />}
                                  </div>
                                  <div className="text-[13px] leading-[17px] text-[var(--ig-secondary-text)] truncate mt-0.5">
                                    {u.fullName}
                                    {u.isFollowing ? ` · ${t.explore.followingTag}` : ""}
                                  </div>
                                </div>
                              </div>
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[var(--ig-secondary-text)]/60 shrink-0">
                                <polyline points="9 18 15 12 9 6" />
                              </svg>
                            </Link>
                          ))}
                        </div>
                      )}

                    {/* Reels */}
                    {(searchTab === "top" || searchTab === "reels") &&
                      searchReels.length > 0 && (
                        <div>
                          {searchTab === "top" && (
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-[13px] font-bold text-[var(--ig-primary-text)]">
                                {t.explore.tabReels}
                              </span>
                              <button
                                type="button"
                                onClick={() => setSearchTab("reels")}
                                className="text-[12.5px] font-semibold text-[var(--ig-link-text)] hover:opacity-75 outline-none"
                              >
                                {locale.startsWith("zh") ? "查看全部" : "See all"}
                              </button>
                            </div>
                          )}
                          <div className="grid grid-cols-3 gap-[2px] -mx-4 md:mx-0 rounded-none md:rounded-xl overflow-hidden">
                            {searchReels.map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => openPostModal(r.id)}
                                className="relative aspect-[9/16] bg-[var(--ig-secondary-bg)] overflow-hidden group outline-none"
                              >
                                {r.thumbnailUrl ? (
                                  <img
                                    src={r.thumbnailUrl}
                                    alt={r.caption || r.author.username}
                                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                                  />
                                ) : (
                                  <video
                                    src={r.mediaUrl}
                                    muted
                                    playsInline
                                    preload="metadata"
                                    className="w-full h-full object-cover"
                                  />
                                )}
                                <span className="absolute top-2 right-2 text-white drop-shadow">
                                  <ReelsIcon size={15} active />
                                </span>
                                <div className="absolute inset-x-0 bottom-0 h-11 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex items-end px-2 pb-1.5">
                                  <span className="inline-flex items-center gap-1 text-white text-[12px] font-semibold tabular-nums drop-shadow-sm">
                                    <PlayTriangleIcon size={10} />
                                    {formatCount(r.viewCount ?? 0, locale)}
                                  </span>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                    {/* Hashtags */}
                    {(searchTab === "top" || searchTab === "tags") &&
                      searchTags.length > 0 && (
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
                                  {fmt(t.explore.postCount, {
                                    count: formatCount(tag.postCount, locale),
                                  })}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}

                    {/* Audio */}
                    {(searchTab === "top" || searchTab === "audio") &&
                      searchAudio.length > 0 && (
                        <div className="space-y-1">
                          {searchAudio.map((a) => (
                            <button
                              key={a.name}
                              type="button"
                              onClick={() => {
                                setSearchFocused(false);
                                setQuery("");
                                router.push(`/explore?audio=${encodeURIComponent(a.name)}`);
                              }}
                              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--ig-hover-bg)] text-left"
                            >
                              <div className="w-11 h-11 rounded-lg overflow-hidden border border-[var(--ig-separator)] bg-[var(--ig-secondary-bg)] flex items-center justify-center shrink-0 relative">
                                {a.coverUrl ? (
                                  <img
                                    src={a.coverUrl}
                                    alt={a.name}
                                    className="w-full h-full object-cover opacity-80"
                                  />
                                ) : null}
                                <span className="absolute inset-0 flex items-center justify-center text-[var(--ig-primary-text)] bg-black/25 text-white">
                                  <MusicNoteIcon size={18} />
                                </span>
                              </div>
                              <div className="min-w-0">
                                <div className="font-semibold text-sm truncate">{a.name}</div>
                                <div className="text-xs text-[var(--ig-secondary-text)] truncate">
                                  {a.authorUsername} ·{" "}
                                  {fmt(t.explore.postCount, {
                                    count: formatCount(a.postCount, locale),
                                  })}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}

                    {/* Places */}
                    {(searchTab === "top" || searchTab === "places") &&
                      searchPlaces.length > 0 && (
                        <div className="space-y-1">
                          {searchPlaces.map((pl) => (
                            <button
                              key={pl.name}
                              type="button"
                              onClick={() => {
                                setSearchFocused(false);
                                setQuery("");
                                router.push(`/explore?location=${encodeURIComponent(pl.name)}`);
                              }}
                              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--ig-hover-bg)] text-left"
                            >
                              <div className="w-11 h-11 rounded-full border border-[var(--ig-separator)] flex items-center justify-center text-[var(--ig-primary-text)] shrink-0">
                                <LocationPinIcon size={18} />
                              </div>
                              <div className="min-w-0">
                                <div className="font-semibold text-sm truncate">{pl.name}</div>
                                <div className="text-xs text-[var(--ig-secondary-text)]">
                                  {fmt(t.explore.postCount, {
                                    count: formatCount(pl.postCount, locale),
                                  })}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div {...pullHandlers} className="w-full max-w-[975px] mx-auto">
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

          {/* Trending Hashtags Horizontal Strip */}
          {trendingTags.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar px-3 md:px-0 pb-3">
              <button
                type="button"
                onClick={() => router.push("/explore")}
                className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  !activeTag && !activeAudio && !activeLocation
                    ? "bg-[var(--ig-primary-text)] text-[var(--ig-primary-bg)]"
                    : "bg-[var(--ig-secondary-bg)] text-[var(--ig-primary-text)] hover:bg-[var(--ig-highlight-hover)]"
                }`}
              >
                {t.explore.allTopics}
              </button>
              {trendingTags.map((tg) => {
                const isSelected = activeTag?.toLowerCase() === tg.name.toLowerCase();
                return (
                  <button
                    key={tg.name}
                    type="button"
                    onClick={() =>
                      router.push(`/explore?tag=${encodeURIComponent(tg.name)}`)
                    }
                    className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      isSelected
                        ? "bg-[var(--ig-primary-text)] text-[var(--ig-primary-bg)]"
                        : "bg-[var(--ig-secondary-bg)] text-[var(--ig-primary-text)] hover:bg-[var(--ig-highlight-hover)]"
                    }`}
                  >
                    #{tg.name}
                  </button>
                );
              })}
            </div>
          )}

          {activeFilterLabel && (
            <div className="flex items-center justify-between mb-3 px-4 md:px-1">
              <div className="min-w-0">
                <h1 className="text-lg md:text-xl font-bold truncate">
                  {activeFilterLabel}
                </h1>
                <p className="text-xs text-[var(--ig-secondary-text)]">
                  {fmt(t.explore.postCount, { count: formatCount(posts.length, locale) })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => router.push("/explore")}
                className="flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-lg bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] shrink-0"
              >
                <CloseIcon size={12} />
                {t.explore.clearFilter}
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-[2px] md:space-y-[3px]">
              {[0, 1].map((b) => (
                <div key={b} className="grid grid-cols-3 gap-[2px] md:gap-[3px]">
                  <div className="col-span-2 grid grid-cols-2 gap-[2px] md:gap-[3px]">
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="aspect-square ig-skeleton" />
                    ))}
                  </div>
                  <div className="col-span-1 ig-skeleton" />
                </div>
              ))}
            </div>
          ) : posts.length === 0 ? (
            <div className="py-20 text-center text-sm text-[var(--ig-secondary-text)]">
              {t.explore.noPosts}
            </div>
          ) : (
            <>
              {/* Instagram-style Mixed-Size Bento Grid (4 squares + 1 tall 2x1 tile alternating right/left) */}
              <div className="space-y-[2px] md:space-y-[3px] md:rounded-t-[12px] overflow-hidden">
                {blocks.map((block) => {
                  if (block.kind === "row") {
                    return (
                      <div
                        key={block.key}
                        className="grid grid-cols-3 gap-[2px] md:gap-[3px]"
                      >
                        {block.items.map((post) => renderExploreTile(post, false))}
                      </div>
                    );
                  }

                  const smallsGrid = (
                    <div className="col-span-2 grid grid-cols-2 gap-[2px] md:gap-[3px]">
                      {block.smalls.map((post) => renderExploreTile(post, false))}
                    </div>
                  );
                  const tallTile = (
                    <div className="col-span-1 relative">
                      {renderExploreTile(block.tall, true)}
                    </div>
                  );

                  return (
                    <div
                      key={block.key}
                      className="grid grid-cols-3 gap-[2px] md:gap-[3px]"
                    >
                      {block.tallOnRight ? (
                        <>
                          {smallsGrid}
                          {tallTile}
                        </>
                      ) : (
                        <>
                          {tallTile}
                          {smallsGrid}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              {nextCursor && (
                <div
                  ref={sentinelRef}
                  className="flex justify-center items-center py-6 min-h-[56px]"
                >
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
        <div className="w-full max-w-[975px] mx-auto px-0 md:px-6 py-6 grid grid-cols-3 gap-[2px] md:gap-[3px]">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="aspect-square ig-skeleton" />
          ))}
        </div>
      }
    >
      <ExploreContent />
    </Suspense>
  );
}
