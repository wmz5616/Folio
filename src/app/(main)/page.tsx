"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useApp } from "@/context/AppContext";
import { usePullToRefresh } from "@/hooks/useMobileGestures";
import { StoriesBar } from "@/components/stories/StoriesBar";
import { FeedPostCard } from "@/components/feed/FeedPostCard";
import { RightSidebar } from "@/components/feed/RightSidebar";
import type { PostDTO } from "@/types/instagram";

export default function HomePage() {
  const { user, feedVersion, bumpStoryVersion, t } = useApp();
  const [posts, setPosts] = useState<PostDTO[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadFeed = useCallback(async (cursor?: string | null) => {
    const isInitial = !cursor;
    if (isInitial) setLoading(true);
    else setLoadingMore(true);

    try {
      const params = new URLSearchParams({ mode: "all", limit: "10" });
      if (cursor) params.set("cursor", cursor);
      const res = await fetch(`/api/posts?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        if (isInitial) {
          setPosts(data.posts || []);
        } else {
          setPosts((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            const fresh = (data.posts || []).filter((p: PostDTO) => !seen.has(p.id));
            return [...prev, ...fresh];
          });
        }
        setNextCursor(data.nextCursor ?? null);
      }
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    loadFeed(null);
  }, [loadFeed, user?.id, feedVersion]);

  const { pullDistance, refreshing, pullHandlers } = usePullToRefresh(async () => {
    bumpStoryVersion();
    await loadFeed(null);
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
                <div className="flex justify-center pt-2 pb-6">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => loadFeed(nextCursor)}
                    className="px-6 py-2 rounded-xl bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-sm font-semibold disabled:opacity-50"
                  >
                    {loadingMore ? t.feed.loading : t.feed.loadMore}
                  </button>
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
