"use client";

import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { triggerHaptic } from "@/hooks/useMobileGestures";
import { fmt } from "@/i18n";
import { UserAvatar } from "@/components/common/UserAvatar";
import { RichCaption } from "@/components/common/RichCaption";
import { MediaCarousel } from "@/components/common/MediaCarousel";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ReportModal } from "@/components/common/ReportModal";
import {
  SaveToCollectionModal,
  checkHasCustomCollections,
} from "@/components/common/SaveToCollectionModal";
import {
  HeartIcon,
  CommentIcon,
  RepostIcon,
  ShareIcon,
  BookmarkIcon,
  EllipsisIcon,
  VerifiedBadgeIcon,
} from "@/components/icons/InstagramIcons";
import { formatRelativeTime, formatCount, truncateAtWord } from "@/lib/format";
import { recordImpression } from "@/lib/telemetry-client";
import type { PostDTO } from "@/types/instagram";

interface FeedPostCardProps {
  post: PostDTO;
  onDeleted?: (postId: string) => void;
}

export function FeedPostCard({ post, onDeleted }: FeedPostCardProps) {
  const router = useRouter();
  const { user, refreshMe, openPostModal, openShareModal, bumpFeedVersion, t, locale } = useApp();

  const [isLiked, setIsLiked] = useState(post.isLiked);
  const [likeCount, setLikeCount] = useState(post.likeCount);
  const [isReposted, setIsReposted] = useState(Boolean(post.isReposted));
  const [repostCount, setRepostCount] = useState(post.repostCount ?? 0);
  const [isBookmarked, setIsBookmarked] = useState(post.isBookmarked);
  const [isPinned, setIsPinned] = useState(Boolean(post.isPinned));
  const authorIsRequested = Boolean(
    (post.author as { isRequested?: boolean }).isRequested
  );
  const [isFollowing, setIsFollowing] = useState(Boolean(post.author.isFollowing));
  const [isRequested, setIsRequested] = useState(authorIsRequested);

  useEffect(() => {
    setIsFollowing(Boolean(post.author.isFollowing));
    setIsRequested(authorIsRequested);
  }, [post.author.isFollowing, authorIsRequested]);
  const [slideIdx, setSlideIdx] = useState(0);
  const [showBigHeart, setShowBigHeart] = useState(false);
  const [heartBurstId, setHeartBurstId] = useState(0);
  const [likeAnimating, setLikeAnimating] = useState(false);
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [showTagsOverlay, setShowTagsOverlay] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"delete" | "edit" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [noticeText, setNoticeText] = useState<string | null>(null);
  const [hiddenByFeedback, setHiddenByFeedback] = useState(false);
  const [feedbackPending, setFeedbackPending] = useState(false);
  const [showUndoToast, setShowUndoToast] = useState(false);
  const cardRef = useRef<HTMLElement>(null);
  const optionsRef = useRef<HTMLDivElement>(null);
  const heartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const likeAnimTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visibleSinceRef = useRef<number | null>(null);
  const totalDwellRef = useRef(0);
  const isVisibleRef = useRef(false);

  useEffect(() => {
    return () => {
      if (heartTimerRef.current) clearTimeout(heartTimerRef.current);
      if (likeAnimTimerRef.current) clearTimeout(likeAnimTimerRef.current);
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, []);

  useEffect(() => {
    totalDwellRef.current = 0;
    visibleSinceRef.current = null;
    isVisibleRef.current = false;
  }, [post.id]);

  useEffect(() => {
    if (hiddenByFeedback) return;
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const flushDwell = () => {
      if (visibleSinceRef.current !== null) {
        totalDwellRef.current += performance.now() - visibleSinceRef.current;
        visibleSinceRef.current = null;
      }
      const dwellMs = Math.round(totalDwellRef.current);
      if (dwellMs >= 1000) {
        recordImpression({ postId: post.id, source: "feed", dwellMs });
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          isVisibleRef.current = true;
          if (document.visibilityState === "visible" && visibleSinceRef.current === null) {
            visibleSinceRef.current = performance.now();
          }
        } else {
          isVisibleRef.current = false;
          flushDwell();
        }
      },
      { threshold: [0.5] }
    );

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushDwell();
      } else if (isVisibleRef.current && visibleSinceRef.current === null) {
        visibleSinceRef.current = performance.now();
      }
    };

    observer.observe(el);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      observer.disconnect();
      flushDwell();
    };
  }, [post.id, hiddenByFeedback]);

  useEffect(() => {
    if (!optionsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOptionsOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, [optionsOpen]);

  const flashNotice = (msg: string) => {
    setNoticeText(msg);
    setOptionsOpen(false);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      setNoticeText(null);
      noticeTimerRef.current = null;
    }, 1800);
  };

  const isAuthor = user?.id === post.author.id;

  const openCommentsEntry = () => {
    const isMobileViewport =
      typeof window !== "undefined" && window.innerWidth < 768;
    openPostModal(post.id, { commentsOnly: isMobileViewport });
  };

  const requireLogin = () => {
    if (!user) {
      router.push("/login");
      return true;
    }
    return false;
  };

  const toggleLike = async (forceLike = false) => {
    if (requireLogin()) return;
    if (forceLike && isLiked) return;

    const nextLiked = forceLike ? true : !isLiked;
    if (!forceLike) {
      triggerHaptic(12);
    }
    setIsLiked(nextLiked);
    setLikeCount((c) => Math.max(0, c + (nextLiked ? 1 : -1)));
    setLikeAnimating(true);
    if (likeAnimTimerRef.current) clearTimeout(likeAnimTimerRef.current);
    likeAnimTimerRef.current = setTimeout(() => {
      setLikeAnimating(false);
      likeAnimTimerRef.current = null;
    }, 350);

    const res = await fetch(`/api/posts/${post.id}/like`, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      setIsLiked(data.isLiked);
      setLikeCount(data.likeCount);
    }
  };

  const handleDoubleTap = () => {
    triggerHaptic(15);
    setHeartBurstId((id) => id + 1);
    setShowBigHeart(true);
    if (heartTimerRef.current) clearTimeout(heartTimerRef.current);
    heartTimerRef.current = setTimeout(() => {
      setShowBigHeart(false);
      heartTimerRef.current = null;
    }, 850);
    if (!isLiked) {
      void toggleLike(true);
    }
  };

  const toggleRepost = async () => {
    if (requireLogin()) return;
    triggerHaptic(12);
    const prevReposted = isReposted;
    const prevCount = repostCount;
    const nextReposted = !prevReposted;
    setIsReposted(nextReposted);
    setRepostCount(Math.max(0, prevCount + (nextReposted ? 1 : -1)));
    const res = await fetch(`/api/posts/${post.id}/repost`, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      setIsReposted(Boolean(data.isReposted));
      setRepostCount(Number(data.repostCount ?? 0));
    } else {
      setIsReposted(prevReposted);
      setRepostCount(prevCount);
    }
  };

  const toggleBookmark = async () => {
    if (requireLogin()) return;
    triggerHaptic(10);
    const willSave = !isBookmarked;
    setIsBookmarked(willSave);
    const res = await fetch(`/api/posts/${post.id}/bookmark`, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      setIsBookmarked(data.isBookmarked);
      if (data.isBookmarked && willSave) {
        const hasCustom = await checkHasCustomCollections();
        if (hasCustom) {
          setCollectionModalOpen(true);
        }
      }
    }
  };

  const toggleFollow = async () => {
    if (requireLogin()) return;
    const wasFollowing = isFollowing;
    const wasRequested = isRequested;
    if (post.author.isPrivate && !wasFollowing) {
      setIsRequested(!wasRequested);
    } else {
      setIsFollowing(!wasFollowing);
      setIsRequested(false);
    }
    const res = await fetch(
      `/api/users/${encodeURIComponent(post.author.username)}/follow`,
      { method: "POST" }
    );
    if (res.ok) {
      const data = await res.json();
      setIsFollowing(Boolean(data.isFollowing));
      setIsRequested(Boolean(data.isRequested));
    } else {
      setIsFollowing(wasFollowing);
      setIsRequested(wasRequested);
    }
  };

  const handleDeletePost = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/posts/${post.id}`, { method: "DELETE" });
      if (res.ok) {
        setConfirmAction(null);
        setOptionsOpen(false);
        onDeleted?.(post.id);
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyLink = () => {
    const url = `${window.location.origin}/p/${post.id}`;
    navigator.clipboard?.writeText(url);
    flashNotice(t.feed.linkCopied);
  };

  const handleCopyEmbed = () => {
    const url = `${window.location.origin}/p/${post.id}`;
    const code = `<iframe src="${url}" width="400" height="520" frameborder="0"></iframe>`;
    navigator.clipboard?.writeText(code);
    flashNotice(t.feed.embedCopied);
  };

  const aspectClass =
    post.aspectRatio === "4:5"
      ? "aspect-[4/5]"
      : post.aspectRatio === "16:9"
        ? "aspect-video"
        : post.aspectRatio === "9:16"
          ? "aspect-[9/16]"
          : "aspect-square";

  const firstLiker = post.likedByPreview?.[0];

  const favoriteIds = Array.isArray(user?.settingsJson?.favoriteAuthorIds)
    ? (user?.settingsJson?.favoriteAuthorIds as string[])
    : [];
  const [isFavoriteAuthor, setIsFavoriteAuthor] = useState(
    favoriteIds.includes(post.author.id)
  );

  useEffect(() => {
    const ids = Array.isArray(user?.settingsJson?.favoriteAuthorIds)
      ? (user?.settingsJson?.favoriteAuthorIds as string[])
      : [];
    setIsFavoriteAuthor(ids.includes(post.author.id));
  }, [user?.settingsJson?.favoriteAuthorIds, post.author.id]);

  const handleToggleFavoriteAuthor = async () => {
    if (requireLogin()) return;
    setOptionsOpen(false);
    const curIds = Array.isArray(user?.settingsJson?.favoriteAuthorIds)
      ? (user?.settingsJson?.favoriteAuthorIds as string[])
      : [];
    const nextIsFav = !isFavoriteAuthor;
    const nextIds = nextIsFav
      ? Array.from(new Set([...curIds, post.author.id]))
      : curIds.filter((id) => id !== post.author.id);
    setIsFavoriteAuthor(nextIsFav);
    flashNotice(
      nextIsFav ? t.feed.addedToFavorites : t.feed.removedFromFavorites
    );
    await fetch("/api/users/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        settingsJson: {
          ...(user?.settingsJson || {}),
          favoriteAuthorIds: nextIds,
        },
      }),
    }).catch(() => {});
    void refreshMe();
  };

  const handleHideAuthor = async () => {
    if (requireLogin() || feedbackPending) return;
    setOptionsOpen(false);
    setFeedbackPending(true);
    setHiddenByFeedback(true);
    setShowUndoToast(true);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoTimerRef.current = setTimeout(() => {
      undoTimerRef.current = null;
      setShowUndoToast(false);
      onDeleted?.(post.id);
    }, 4500);
    await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        postId: post.id,
        authorId: post.author.id,
        type: "SEE_LESS_AUTHOR",
      }),
    }).catch(() => {});
    setFeedbackPending(false);
  };

  const handleNotInterested = async () => {
    if (requireLogin() || feedbackPending) return;
    setOptionsOpen(false);
    setFeedbackPending(true);
    setHiddenByFeedback(true);
    setShowUndoToast(true);

    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoTimerRef.current = setTimeout(() => {
      undoTimerRef.current = null;
      setShowUndoToast(false);
      onDeleted?.(post.id);
    }, 4500);

    try {
      const res = await fetch(`/api/posts/${post.id}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "NOT_INTERESTED" }),
      });
      if (!res.ok) {
        if (undoTimerRef.current) {
          clearTimeout(undoTimerRef.current);
          undoTimerRef.current = null;
        }
        setHiddenByFeedback(false);
        setShowUndoToast(false);
      }
    } catch {
      if (undoTimerRef.current) {
        clearTimeout(undoTimerRef.current);
        undoTimerRef.current = null;
      }
      setHiddenByFeedback(false);
      setShowUndoToast(false);
    } finally {
      setFeedbackPending(false);
    }
  };

  const handleUndoNotInterested = async () => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setShowUndoToast(false);
    setHiddenByFeedback(false);

    try {
      await fetch(`/api/posts/${post.id}/feedback`, {
        method: "DELETE",
      });
    } catch {
      // ignore undo network failure
    }
  };

  if (hiddenByFeedback) {
    if (!showUndoToast) return null;
    return (
      <div className="fixed bottom-[calc(84px+env(safe-area-inset-bottom,0px))] md:bottom-6 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-3 px-4 py-2.5 rounded-[10px] bg-[var(--ig-menu-bg)] text-[var(--ig-primary-text)] text-[14px] font-medium shadow-lg border border-[var(--ig-subtle-border)] whitespace-nowrap">
        <span>{t.feed.notInterestedNotice}</span>
        <button
          type="button"
          onClick={handleUndoNotInterested}
          className="font-semibold text-[var(--ig-link-text)] hover:text-[var(--ig-link-hover)]"
        >
          {t.feed.undo}
        </button>
      </div>
    );
  }

  return (
    <article ref={cardRef} className="w-full max-w-[470px] mx-auto pb-4 mb-5">
      {/* Header */}
      <div className="flex items-center justify-between py-2.5 px-3 md:px-1">
        <div className="flex items-center gap-3 min-w-0">
          {post.collaborators && post.collaborators.length > 0 ? (
            <div className="flex items-center -space-x-2 shrink-0">
              <Link href={`/${encodeURIComponent(post.author.username)}`}>
                <UserAvatar
                  src={post.author.avatarUrl}
                  alt={post.author.username}
                  size={30}
                  hasStory={post.author.hasActiveStory}
                  hasUnreadStory={post.author.hasUnreadStory}
                />
              </Link>
              <Link
                href={`/${encodeURIComponent(post.collaborators[0].username)}`}
                className="rounded-full ring-2 ring-[var(--ig-primary-bg)]"
              >
                <UserAvatar
                  src={post.collaborators[0].avatarUrl}
                  alt={post.collaborators[0].username}
                  size={26}
                />
              </Link>
            </div>
          ) : (
            <Link href={`/${encodeURIComponent(post.author.username)}`}>
              <UserAvatar
                src={post.author.avatarUrl}
                alt={post.author.username}
                size={32}
                hasStory={post.author.hasActiveStory}
                hasUnreadStory={post.author.hasUnreadStory}
              />
            </Link>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-[15px] leading-[18px] flex-wrap">
              <Link
                href={`/${encodeURIComponent(post.author.username)}`}
                className="font-semibold hover:opacity-70 truncate"
              >
                {post.author.username}
              </Link>
              {post.author.isVerified && (
                <VerifiedBadgeIcon size={14} className="shrink-0" />
              )}
              {post.collaborators && post.collaborators.length > 0 && (
                <>
                  <span className="text-[var(--ig-secondary-text)] text-[13px]">&amp;</span>
                  <Link
                    href={`/${encodeURIComponent(post.collaborators[0].username)}`}
                    className="font-semibold hover:opacity-70 truncate"
                  >
                    {post.collaborators[0].username}
                  </Link>
                  {post.collaborators[0].isVerified && (
                    <VerifiedBadgeIcon size={14} className="shrink-0" />
                  )}
                  {post.collaborators.length > 1 && (
                    <span className="text-[13px] text-[var(--ig-secondary-text)]">
                      +{post.collaborators.length - 1}
                    </span>
                  )}
                </>
              )}
              <span className="text-[var(--ig-secondary-text)] mx-0.5">•</span>
              <span className="text-[var(--ig-secondary-text)] shrink-0">
                {formatRelativeTime(post.createdAt, locale)}
              </span>
              {!isAuthor && !isFollowing && user && (
                <>
                  <span className="text-[var(--ig-secondary-text)] mx-0.5">•</span>
                  <button
                    type="button"
                    onClick={toggleFollow}
                    className={
                      isRequested
                        ? "font-semibold text-[var(--ig-secondary-text)] hover:opacity-80"
                        : "font-semibold text-[var(--ig-link-text)] hover:text-[var(--ig-link-hover)]"
                    }
                  >
                    {isRequested ? t.auth.requested : t.feed.follow}
                  </button>
                </>
              )}
            </div>
            {post.location && (
              <div className="text-[13px] text-[var(--ig-secondary-text)] leading-[18px] truncate">
                {post.location}
              </div>
            )}
          </div>
        </div>

        <div ref={optionsRef} className="relative">
          <button
            type="button"
            onClick={() => setOptionsOpen((o) => !o)}
            className="p-1 hover:opacity-60"
            aria-label={t.feed.more}
            aria-expanded={optionsOpen}
          >
            <EllipsisIcon size={24} />
          </button>

          {optionsOpen &&
            typeof document !== "undefined" &&
            createPortal(
              <div
                className="fixed inset-0 z-[95] bg-black/65 flex items-end md:items-center justify-center p-0 md:p-4"
                onClick={() => setOptionsOpen(false)}
              >
                <div
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                  className="w-full md:w-[400px] max-h-[85vh] overflow-y-auto rounded-t-[20px] md:rounded-[16px] bg-[var(--ig-menu-bg)] divide-y divide-[var(--ig-separator)]/60 text-center safe-pb"
                  style={{ boxShadow: "0 12px 36px rgba(0, 0, 0, 0.45)" }}
                >
                <div className="md:hidden flex justify-center pt-2.5 pb-1.5 !border-0">
                  <span className="w-10 h-1 rounded-full bg-[var(--ig-secondary-text)]/40" />
                </div>
                {isAuthor ? (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={async () => {
                        setOptionsOpen(false);
                        const res = await fetch(`/api/posts/${post.id}/pin`, {
                          method: "POST",
                        });
                        if (res.ok) {
                          const data = await res.json();
                          const nextPinned = Boolean(data.isPinned);
                          setIsPinned(nextPinned);
                          bumpFeedVersion();
                          flashNotice(
                            nextPinned ? t.profile.pinnedToast : t.profile.unpinnedToast
                          );
                        }
                      }}
                      className="flex items-center justify-center w-full h-[48px] px-4 text-[14px] font-medium text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                    >
                      {isPinned ? t.profile.unpinFromProfile : t.profile.pinToProfile}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOptionsOpen(false);
                        setConfirmAction("edit");
                      }}
                      className="flex items-center justify-center w-full h-[48px] px-4 text-[14px] font-medium text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                    >
                      {t.auth.editPost}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOptionsOpen(false);
                        setConfirmAction("delete");
                      }}
                      className="flex items-center justify-center w-full h-[48px] px-4 text-[14px] font-bold text-[var(--ig-destructive)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                    >
                      {t.feed.delete}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOptionsOpen(false);
                        setReportOpen(true);
                      }}
                      className="flex items-center justify-center w-full h-[48px] px-4 text-[14px] font-bold text-[var(--ig-destructive)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                    >
                      {t.feed.report}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleNotInterested}
                      className="flex items-center justify-center w-full h-[48px] px-4 text-[14px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                    >
                      {t.feed.notInterested}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleHideAuthor}
                      className="flex items-center justify-center w-full h-[48px] px-4 text-[14px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                    >
                      {locale.startsWith("zh") ? "隐藏此作者内容" : "Hide posts from this account"}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        toggleFollow();
                        setOptionsOpen(false);
                      }}
                      className={`flex items-center justify-center w-full h-[48px] px-4 text-[14px] hover:bg-[var(--ig-hover-bg)] transition-colors ${isFollowing
                          ? "font-bold text-[var(--ig-destructive)]"
                          : isRequested
                            ? "font-semibold text-[var(--ig-secondary-text)]"
                            : "text-[var(--ig-primary-text)]"
                        }`}
                    >
                      {isFollowing
                        ? t.feed.unfollowShort
                        : isRequested
                          ? t.auth.requested
                          : t.feed.follow}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleToggleFavoriteAuthor}
                      className="flex items-center justify-center w-full h-[48px] px-4 text-[14px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                    >
                      {isFavoriteAuthor ? t.feed.removeFromFavorites : t.feed.addToFavorites}
                    </button>
                  </>
                )}

                <Link
                  href={`/${encodeURIComponent(post.author.username)}`}
                  onClick={() => setOptionsOpen(false)}
                  role="menuitem"
                  className="flex items-center justify-center w-full h-[48px] px-4 text-[14px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                >
                  {t.feed.aboutAccount}
                </Link>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOptionsOpen(false);
                    openPostModal(post.id);
                  }}
                  className="flex items-center justify-center w-full h-[48px] px-4 text-[14px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                >
                  {t.feed.goToPost}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOptionsOpen(false);
                    if (!requireLogin()) openShareModal(post);
                  }}
                  className="flex items-center justify-center w-full h-[48px] px-4 text-[14px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                >
                  {t.feed.shareTo}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleCopyLink}
                  className="flex items-center justify-center w-full h-[48px] px-4 text-[14px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                >
                  {t.feed.copyLink}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleCopyEmbed}
                  className="hidden md:flex items-center justify-center w-full h-[48px] px-4 text-[14px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                >
                  {t.feed.embed}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setOptionsOpen(false)}
                  className="flex items-center justify-center w-full h-[48px] px-4 text-[14px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                >
                  {t.feed.cancel}
                </button>
              </div>
            </div>,
              document.body
            )}
        </div>
      </div>

      {/* Media Frame: edge-to-edge 0px radius on mobile, rounded-6px on desktop, supports touch swipe + mouse drag + trackpad */}
      <div
        className={`relative w-full ${aspectClass} rounded-none md:rounded-[6px] overflow-hidden bg-black border-y md:border border-[var(--ig-separator)] select-none`}
      >
        <MediaCarousel
          media={post.media}
          slideIdx={slideIdx}
          onSlideChange={setSlideIdx}
          altFallback={post.caption || post.author.username}
          onDoubleTap={handleDoubleTap}
          variant="feed"
          showCounterBadge
        >
          {showBigHeart && (
            <div
              key={heartBurstId}
              className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
            >
              <div className="relative animate-ig-heart-burst">
                <HeartIcon
                  size={104}
                  active
                  className="text-[#ff4d8d]/50 blur-[8px] scale-110"
                />
                <HeartIcon
                  size={96}
                  active
                  className="absolute inset-0 m-auto text-white drop-shadow-[0_6px_22px_rgba(255,48,108,0.85)]"
                />
              </div>
            </div>
          )}

          {post.taggedUsers && post.taggedUsers.length > 0 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowTagsOverlay((s) => !s);
                }}
                aria-label={t.profile.tabTagged}
                className="absolute bottom-3 left-3 z-20 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black/85 active:scale-95 transition-transform"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 12c2.7 0 5-2.3 5-5s-2.3-5-5-5-5 2.3-5 5 2.3 5 5 5zm0 2c-3.3 0-10 1.7-10 5v3h20v-3c0-3.3-6.7-5-10-5z" />
                </svg>
              </button>
              {showTagsOverlay &&
                post.taggedUsers.map((tu) => (
                  <Link
                    key={tu.id}
                    href={`/${encodeURIComponent(tu.username)}`}
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      left: `${Math.min(85, Math.max(15, tu.x ?? 50))}%`,
                      top: `${Math.min(85, Math.max(15, tu.y ?? 50))}%`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 z-20 px-2.5 py-1 rounded-[6px] bg-black/80 text-white text-[12px] font-semibold shadow-md hover:bg-black whitespace-nowrap"
                  >
                    @{tu.username}
                  </Link>
                ))}
            </>
          )}
        </MediaCarousel>
      </div>

      {/* Official 2026: Carousel pagination dots BELOW media frame */}
      {post.media.length > 1 && (
        <div className="flex items-center justify-center gap-1 pt-2.5 pb-0.5">
          {post.media.map((m, idx) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setSlideIdx(idx)}
              className={`w-1.5 h-1.5 rounded-full transition-colors ${idx === slideIdx
                  ? "bg-[var(--ig-primary-button)]"
                  : "bg-[var(--ig-stroke)]"
                }`}
            />
          ))}
        </div>
      )}

      {/* Inline Action Bar (aligned horizontally with header) */}
      <div className="flex items-center justify-between pt-2.5 pb-2 px-3 md:px-1">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={() => toggleLike(false)}
            className="flex items-center gap-1.5 hover:opacity-70 active:scale-90 transition-transform"
          >
            <span className={likeAnimating ? "animate-ig-like-bounce inline-flex" : "inline-flex"}>
              <HeartIcon size={24} active={isLiked} red={isLiked} />
            </span>
            {!post.hideLikeCount &&
              !(user?.hideLikeAndShareCounts && user?.id !== post.author.id) && (
                <span className="text-[14px] leading-[18px] font-semibold">
                  {formatCount(likeCount, locale)}
                </span>
              )}
          </button>

          {!post.disableComments && (
            <button
              type="button"
              onClick={openCommentsEntry}
              className="flex items-center gap-1.5 hover:opacity-70 active:scale-90 transition-transform"
            >
              <CommentIcon size={24} />
              <span className="text-[14px] leading-[18px] font-semibold">
                {formatCount(post.commentCount, locale)}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleRepost}
            aria-label="Repost"
            className={`flex items-center gap-1.5 hover:opacity-70 active:scale-90 transition-transform ${
              isReposted ? "text-[#00ba7c]" : ""
            }`}
          >
            <RepostIcon size={24} active={isReposted} />
            <span className="text-[14px] leading-[18px] font-semibold">
              {formatCount(repostCount, locale)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!requireLogin()) openShareModal(post);
            }}
            className="flex items-center gap-1.5 hover:opacity-70 active:scale-90 transition-transform"
          >
            <ShareIcon size={24} />
            <span className="text-[14px] leading-[18px] font-semibold">
              {formatCount(post.shareCount ?? 0, locale)}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={toggleBookmark}
          className="hover:opacity-70 active:scale-90 transition-transform"
        >
          <BookmarkIcon size={24} active={isBookmarked} />
        </button>
      </div>

      {/* Social Proof Liked-by Line with Overlapping 18px Mini-Avatars */}
      {!post.hideLikeCount &&
        !(user?.hideLikeAndShareCounts && user?.id !== post.author.id) &&
        likeCount > 0 &&
        firstLiker && (
          <div className="flex items-center gap-2 text-[15px] leading-[18px] mb-1.5 px-3 md:px-1 text-[var(--ig-primary-text)]">
            {post.likedByAvatars && post.likedByAvatars.length > 0 && (
              <span className="flex items-center -space-x-1.5 shrink-0">
                {post.likedByAvatars.slice(0, 2).map((av, idx) => (
                  <img
                    key={idx}
                    src={av}
                    alt=""
                    className="w-[18px] h-[18px] rounded-full object-cover ring-2 ring-[var(--ig-primary-bg)]"
                  />
                ))}
              </span>
            )}
            <div className="min-w-0 truncate">
              <Link
                href={`/${encodeURIComponent(firstLiker)}`}
                className="font-semibold hover:opacity-75"
              >
                {firstLiker}
              </Link>{" "}
              {likeCount > 1
                ? fmt(t.feed.likedByMany, { count: formatCount(likeCount - 1, locale) })
                : t.feed.likedByOne}
            </div>
          </div>
        )}

      {post.caption && (
        <div className="text-[15px] leading-[20px] px-3 md:px-1 break-words">
          <Link
            href={`/${encodeURIComponent(post.author.username)}`}
            className="font-semibold hover:opacity-70 inline-flex items-center gap-1 mr-1.5 align-baseline"
          >
            <span>{post.author.username}</span>
            {post.author.isVerified && <VerifiedBadgeIcon size={13} className="shrink-0" />}
          </Link>
          {post.caption.length > 115 && !captionExpanded ? (
            <>
              <RichCaption text={truncateAtWord(post.caption, 115)} />
              <span>... </span>
              <button
                type="button"
                onClick={() => setCaptionExpanded(true)}
                className="text-[var(--ig-secondary-text)]"
              >
                {t.feed.more}
              </button>
            </>
          ) : (
            <RichCaption text={post.caption} />
          )}
        </div>
      )}

      {!post.disableComments && (
        <div className="px-3 md:px-1 mt-1.5 space-y-1">
          {post.commentCount > 0 && (
            <button
              type="button"
              onClick={openCommentsEntry}
              className="block text-[14px] text-[var(--ig-secondary-text)] hover:opacity-75"
            >
              {fmt(t.feed.viewAllComments, { count: formatCount(post.commentCount, locale) })}
            </button>
          )}
          <button
            type="button"
            onClick={openCommentsEntry}
            className="block text-[14px] text-[var(--ig-secondary-text)]/85 hover:text-[var(--ig-secondary-text)]"
          >
            {t.postModal.addComment}
          </button>
        </div>
      )}

      <ReportModal
        open={reportOpen}
        targetType="POST"
        targetId={post.id}
        targetUserId={post.author.id}
        targetUsername={post.author.username}
        onClose={() => setReportOpen(false)}
        onReported={() => flashNotice(t.feed.reportedNotice)}
      />

      <SaveToCollectionModal
        open={collectionModalOpen}
        postId={post.id}
        onClose={() => setCollectionModalOpen(false)}
        onSaved={(colName) => {
          setIsBookmarked(true);
          flashNotice(`已保存到「${colName === "All Posts" ? "所有帖子" : colName}」`);
        }}
      />

      {noticeText && (
        <div className="fixed bottom-[calc(84px+env(safe-area-inset-bottom,0px))] md:bottom-6 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-[10px] bg-[var(--ig-menu-bg)] text-[var(--ig-primary-text)] text-[14px] font-medium shadow-lg border border-[var(--ig-subtle-border)]">
          {noticeText}
        </div>
      )}

      <ConfirmDialog
        open={confirmAction === "delete"}
        title={t.confirmDialogs.deletePostTitle}
        description={t.confirmDialogs.deletePostDesc}
        confirmLabel={t.feed.delete}
        cancelLabel={t.feed.cancel}
        destructive
        loading={deleting}
        onConfirm={handleDeletePost}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmDialog
        open={confirmAction === "edit"}
        title={t.confirmDialogs.editPostTitle}
        description={t.confirmDialogs.editPostDesc}
        confirmLabel={t.auth.editPost}
        cancelLabel={t.feed.cancel}
        onConfirm={() => {
          setConfirmAction(null);
          openPostModal(post.id);
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </article>
  );
}
