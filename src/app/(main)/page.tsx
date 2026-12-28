"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useApp } from "@/context/AppContext";
import { usePullToRefresh } from "@/hooks/useMobileGestures";
import { StoriesBar } from "@/components/stories/StoriesBar";
import { FeedPostCard } from "@/components/feed/FeedPostCard";
import { RightSidebar } from "@/components/feed/RightSidebar";
import { getCached, setCached } from "@/lib/client-cache";
import type { PostDTO } from "@/types/instagram";

export default function HomePage() {
  const { user, feedVersion, bumpStoryVersion, t } = useApp();
  const cacheKey = `feed:${user?.id || "anon"}`;
  const cachedInit = getCached<{ posts: PostDTO[]; nextCursor: string | null }>(cacheKey);
  const [posts, setPosts] = useState<PostDTO[]>(() => cachedInit?.posts ?? []);
  const [nextCursor, setNextCursor] = useState<string | null>(() => cachedInit?.nextCursor ?? null);
  const [loading, setLoading] = useState(() => !cachedInit);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const requestIdRef = useRef(0);

  const loadFeed = useCallback(async (cursor?: string | null, silent = false) => {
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
      const params = new URLSearchParams({ mode: "all", limit: "10" });
      if (cursor) params.set("cursor", cursor);
      const res = await fetch(`/api/posts?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        if (reqId !== requestIdRef.current) return;
        const nextPosts: PostDTO[] = data.posts || [];
        const cursorVal: string | null = data.nextCursor ?? null;
        if (isInitial) {
          setPosts(nextPosts);
          setCached(cacheKey, { posts: nextPosts, nextCursor: cursorVal });
        } else {
          setPosts((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            const fresh = nextPosts.filter((p: PostDTO) => !seen.has(p.id));
            return [...prev, ...fresh];
          });
        }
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
  }, [cacheKey]);

  useEffect(() => {
    const hit = getCached<{ posts: PostDTO[]; nextCursor: string | null }>(cacheKey);
    if (hit && feedVersion === 0) {
      setPosts(hit.posts);
      setNextCursor(hit.nextCursor);
      setLoading(false);
      void loadFeed(null, true);
    } else {
      void loadFeed(null, false);
    }
  }, [loadFeed, cacheKey, feedVersion]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !nextCursor || loading) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loadingMoreRef.current) {
          void loadFeed(nextCursor);
        }
      },
      { rootMargin: "400px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [nextCursor, loading, loadFeed]);

  const { pullDistance, refreshing, pullHandlers } = usePullToRefresh(async () => {
    bumpStoryVersion();
    await loadFeed(null, true);
  });

  return (
    <div
      {...pullHandlers}
      className="w-full max-w-[1060px] mx-auto px-0 md:px-4 pt-1 md:pt-4 pb-8 md:pb-20 flex flex-col md:flex-row items-center md:items-start justify-center"
    >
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
      <div className="w-full max-w-[630px] flex flex-col items-center">
        <StoriesBar />

        <div className="w-full">
          {loading ? (
            <div className="w-full max-w-[470px] mx-auto space-y-8">
              {[1, 2].map((i) => (
                <div key={i} className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full ig-skeleton" />
                    <div className="w-28 h-3 rounded ig-skeleton" />
                  </div>
                  <div className="w-full aspect-[3/4] rounded-[6px] ig-skeleton" />
                  <div className="w-40 h-3 rounded ig-skeleton" />
                </div>
              ))}
            </div>
          ) : posts.length === 0 ? (
            <div className="w-full max-w-[470px] mx-auto py-16 text-center">
              <p className="text-lg font-semibold mb-1">{t.feed.noPostsTitle}</p>
              <p className="text-sm text-[var(--ig-secondary-text)]">
                {t.feed.noPostsDesc}
              </p>
            </div>
          ) : (
            <>
              {posts.map((post) => (
                <FeedPostCard
                  key={post.id}
                  post={post}
                  onDeleted={(id) =>
                    setPosts((prev) => prev.filter((p) => p.id !== id))
                  }
                />
              ))}

              {nextCursor ? (
                <div ref={sentinelRef} className="flex justify-center items-center py-6 min-h-[56px]">
                  {loadingMore && (
                    <div
                      className="w-6 h-6 rounded-full border-2 border-[var(--ig-secondary-text)] border-t-[var(--ig-primary-text)] animate-spin"
                      aria-label={t.feed.loading}
                    />
                  )}
                </div>
              ) : (
                <div className="w-full max-w-[470px] mx-auto py-10 flex flex-col items-center text-center">
                  <div className="w-16 h-16 rounded-full ig-story-ring flex items-center justify-center mb-3">
                    <div className="w-full h-full rounded-full bg-[var(--ig-primary-bg)] flex items-center justify-center text-2xl">
                      ✓
                    </div>
                  </div>
                  <p className="text-[18px] font-medium mb-1">{t.feed.caughtUpTitle}</p>
                  <p className="text-sm text-[var(--ig-secondary-text)]">
                    {t.feed.caughtUpDesc}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <RightSidebar />
    </div>
  );
}
