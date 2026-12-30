"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { triggerHaptic } from "@/hooks/useMobileGestures";
import { fmt } from "@/i18n";
import { UserAvatar } from "@/components/common/UserAvatar";
import { HiFiEmoji } from "@/components/common/HiFiEmoji";
import {
  HiFiEmojiInput,
  type HiFiEmojiInputHandle,
} from "@/components/common/HiFiEmojiInput";
import { RichCaption } from "@/components/common/RichCaption";
import { MediaCarousel } from "@/components/common/MediaCarousel";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ReportModal } from "@/components/common/ReportModal";
import {
  SaveToCollectionModal,
  checkHasCustomCollections,
} from "@/components/common/SaveToCollectionModal";
import { SettingsBackChevronIcon } from "@/components/icons/SettingsIcons";
import {
  CloseIcon,
  HeartIcon,
  CommentIcon,
  RepostIcon,
  ShareIcon,
  BookmarkIcon,
  VerifiedBadgeIcon,
  EllipsisIcon,
  EmojiIcon,
} from "@/components/icons/InstagramIcons";
import { formatRelativeTime, formatCount, truncateAtWord } from "@/lib/format";
import type { PostDTO, CommentDTO } from "@/types/instagram";

interface PostDetailModalProps {
  postId: string | null;
  onClose: () => void;
}

export function PostDetailModal({ postId, onClose }: PostDetailModalProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, refreshMe, isIOS, postModalCommentsOnly, openShareModal, bumpFeedVersion, t, locale } = useApp();
  const [post, setPost] = useState<PostDTO | null>(null);
  const [comments, setComments] = useState<CommentDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [commentText, setCommentText] = useState("");
  const [replyTarget, setReplyTarget] = useState<{ id: string; username: string } | null>(null);
  const [expandedReplies, setExpandedReplies] = useState<Record<string, boolean>>({});
  const [mobileCommentsOpen, setMobileCommentsOpen] = useState(false);
  const [mobileCaptionExpanded, setMobileCaptionExpanded] = useState(false);
  const [showHeartBurst, setShowHeartBurst] = useState(false);
  const [heartBurstId, setHeartBurstId] = useState(0);
  const [likeAnimating, setLikeAnimating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isFollowingAuthor, setIsFollowingAuthor] = useState(false);
  const [isRequestedAuthor, setIsRequestedAuthor] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editCaption, setEditCaption] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editHideLikes, setEditHideLikes] = useState(false);
  const [editDisableComments, setEditDisableComments] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"delete" | "edit" | "saveEdit" | null>(null);
  const [deletingPost, setDeletingPost] = useState(false);
  const [sheetDragY, setSheetDragY] = useState(0);
  const sheetDragStartYRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [actionComment, setActionComment] = useState<{ comment: CommentDTO; parentId: string | null } | null>(null);
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<string | null>(null);
  const [reportCommentTarget, setReportCommentTarget] = useState<CommentDTO | null>(null);
  const [postMenuOpen, setPostMenuOpen] = useState(false);
  const [postReportOpen, setPostReportOpen] = useState(false);
  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
  const [desktopEmojiOpen, setDesktopEmojiOpen] = useState(false);
  const [commentSort, setCommentSort] = useState<"top" | "newest">("top");
  const [translations, setTranslations] = useState<
    Record<string, { text: string; show: boolean; loading?: boolean }>
  >({});
  const [commentToast, setCommentToast] = useState<string | null>(null);

  const handleToggleTranslateComment = async (commentId: string, originalText: string) => {
    const existing = translations[commentId];
    if (existing?.loading) return;
    if (existing?.text) {
      setTranslations((prev) => ({
        ...prev,
        [commentId]: { ...prev[commentId], show: !prev[commentId].show },
      }));
      return;
    }
    setTranslations((prev) => ({
      ...prev,
      [commentId]: { text: "", show: false, loading: true },
    }));
    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: originalText, targetLang: locale }),
      });
      if (!res.ok) {
        setTranslations((prev) => {
          const next = { ...prev };
          delete next[commentId];
          return next;
        });
        flashCommentToast(t.feed.loading);
        return;
      }
      const data = await res.json();
      setTranslations((prev) => ({
        ...prev,
        [commentId]: {
          text: typeof data.translatedText === "string" ? data.translatedText : originalText,
          show: true,
          loading: false,
        },
      }));
    } catch {
      setTranslations((prev) => {
        const next = { ...prev };
        delete next[commentId];
        return next;
      });
    }
  };
  const [postPinned, setPostPinned] = useState(false);

  const handleTogglePinPost = async () => {
    if (!post) return;
    const res = await fetch(`/api/posts/${post.id}/pin`, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      const next = Boolean(data.isPinned);
      setPostPinned(next);
      bumpFeedVersion();
      flashCommentToast(next ? t.profile.pinnedToast : t.profile.unpinnedToast);
    }
  };

  const QUICK_EMOJIS = ["❤️", "🙌", "🔥", "👏", "😢", "😍", "😮", "😂"];

  const flashCommentToast = (msg: string) => {
    setCommentToast(msg);
    setTimeout(() => setCommentToast((cur) => (cur === msg ? null : cur)), 2000);
  };

  const startCommentLongPress = (comment: CommentDTO, parentId: string | null) => {
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      triggerHaptic(12);
      setActionComment({ comment, parentId });
    }, 420);
  };

  const cancelCommentLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleTogglePinComment = async (commentId: string) => {
    const res = await fetch(`/api/comments/${commentId}/pin`, { method: "PATCH" });
    if (res.ok) {
      const data = await res.json();
      setComments((prev) =>
        prev
          .map((c) => (c.id === commentId ? { ...c, isPinned: Boolean(data.isPinned) } : c))
          .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)))
      );
      flashCommentToast(
        data.isPinned
          ? t.commentActions.pinnedToast
          : t.commentActions.unpinnedToast
      );
    }
  };
  const commentInputRef = useRef<HiFiEmojiInputHandle>(null);
  const mobileCommentInputRef = useRef<HiFiEmojiInputHandle>(null);
  const prevPathRef = useRef(pathname);
  const heartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const likeAnimTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (heartTimerRef.current) clearTimeout(heartTimerRef.current);
      if (likeAnimTimerRef.current) clearTimeout(likeAnimTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;
      if (postId) onClose();
    }
  }, [pathname, postId, onClose]);

  useEffect(() => {
    if (!postId) return;
    setLoading(true);
    setSlideIdx(0);
    setReplyTarget(null);
    setCommentText("");
    setMobileCommentsOpen(postModalCommentsOnly);
    setMobileCaptionExpanded(false);
    setShowHeartBurst(false);
    setLikeAnimating(false);
    if (heartTimerRef.current) {
      clearTimeout(heartTimerRef.current);
      heartTimerRef.current = null;
    }
    if (likeAnimTimerRef.current) {
      clearTimeout(likeAnimTimerRef.current);
      likeAnimTimerRef.current = null;
    }

    Promise.all([
      fetch(`/api/posts/${postId}`, { cache: "no-store" }).then((r) => r.json()),
      fetch(`/api/posts/${postId}/comments`, { cache: "no-store" }).then((r) => r.json()),
    ])
      .then(([postData, commentsData]) => {
        setPost(postData.post || null);
        setPostPinned(Boolean(postData.post?.isPinned));
        setIsFollowingAuthor(Boolean(postData.post?.author?.isFollowing));
        setIsRequestedAuthor(
          Boolean((postData.post?.author as { isRequested?: boolean } | undefined)?.isRequested)
        );
        setComments(commentsData.comments || []);
      })
      .finally(() => setLoading(false));
  }, [postId]);

  useEffect(() => {
    if (!postId) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") {
        setSlideIdx((i) => Math.max(0, i - 1));
      } else if (e.key === "ArrowRight") {
        setSlideIdx((i) => {
          const max = (post?.media.length || 1) - 1;
          return Math.min(max, i + 1);
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [postId, onClose, post?.media.length]);

  if (!postId) return null;

  const togglePostLike = async (forceLike = false) => {
    if (!user) {
      onClose();
      router.push("/login");
      return;
    }
    if (!post) return;
    if (forceLike && post.isLiked) return;
    if (!forceLike) {
      triggerHaptic(12);
    }
    const nextLiked = forceLike ? true : !post.isLiked;
    setPost((p) =>
      p
        ? {
            ...p,
            isLiked: nextLiked,
            likeCount: Math.max(0, p.likeCount + (nextLiked ? 1 : -1)),
          }
        : null
    );
    setLikeAnimating(true);
    if (likeAnimTimerRef.current) clearTimeout(likeAnimTimerRef.current);
    likeAnimTimerRef.current = setTimeout(() => {
      setLikeAnimating(false);
      likeAnimTimerRef.current = null;
    }, 350);
    const res = await fetch(`/api/posts/${post.id}/like`, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      setPost((p) => (p ? { ...p, isLiked: data.isLiked, likeCount: data.likeCount } : null));
    }
  };

  const toggleRepost = async () => {
    if (!user) {
      onClose();
      router.push("/login");
      return;
    }
    if (!post) return;
    triggerHaptic(12);
    const prevReposted = Boolean(post.isReposted);
    const prevCount = post.repostCount ?? 0;
    const nextReposted = !prevReposted;
    setPost((p) =>
      p
        ? {
            ...p,
            isReposted: nextReposted,
            repostCount: Math.max(0, prevCount + (nextReposted ? 1 : -1)),
          }
        : null
    );
    const res = await fetch(`/api/posts/${post.id}/repost`, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      setPost((p) =>
        p
          ? {
              ...p,
              isReposted: Boolean(data.isReposted),
              repostCount: Number(data.repostCount ?? 0),
            }
          : null
      );
    } else {
      setPost((p) =>
        p ? { ...p, isReposted: prevReposted, repostCount: prevCount } : null
      );
    }
  };

  const handleDoubleTapLike = () => {
    triggerHaptic(15);
    setHeartBurstId((id) => id + 1);
    setShowHeartBurst(true);
    if (heartTimerRef.current) clearTimeout(heartTimerRef.current);
    heartTimerRef.current = setTimeout(() => {
      setShowHeartBurst(false);
      heartTimerRef.current = null;
    }, 850);
    if (post && !post.isLiked) {
      void togglePostLike(true);
    } else if (!user) {
      onClose();
      router.push("/login");
    }
  };

  const heartBurstOverlay = showHeartBurst ? (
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
  ) : null;

  const toggleBookmark = async () => {
    if (!user || !post) return;
    triggerHaptic(12);
    const willSave = !post.isBookmarked;
    setPost({ ...post, isBookmarked: willSave });
    const res = await fetch(`/api/posts/${post.id}/bookmark`, { method: "POST" });
    if (res.ok && willSave) {
      const hasCustom = await checkHasCustomCollections();
      if (hasCustom) {
        setCollectionModalOpen(true);
      }
    }
  };

  const toggleCommentLike = async (commentId: string, parentId: string | null) => {
    if (!user) return;
    triggerHaptic(12);
    const res = await fetch(`/api/comments/${commentId}/like`, { method: "POST" });
    if (!res.ok) return;
    const data = await res.json();
    setComments((prev) =>
      prev.map((c) => {
        if (!parentId && c.id === commentId) {
          return { ...c, isLiked: data.isLiked, likeCount: data.likeCount };
        }
        if (parentId && c.id === parentId) {
          return {
            ...c,
            replies: (c.replies || []).map((r) =>
              r.id === commentId
                ? { ...r, isLiked: data.isLiked, likeCount: data.likeCount }
                : r
            ),
          };
        }
        return c;
      })
    );
  };

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onClose();
      router.push("/login");
      return;
    }
    if (!post || !commentText.trim() || submitting) return;

    setSubmitting(true);
    try {
      const res = await fetch(`/api/posts/${post.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: commentText.trim(),
          parentId: replyTarget?.id || null,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (replyTarget) {
          setComments((prev) =>
            prev.map((c) =>
              c.id === replyTarget.id
                ? {
                  ...c,
                  replyCount: c.replyCount + 1,
                  replies: [...(c.replies || []), data.comment],
                }
                : c
            )
          );
          setExpandedReplies((prev) => ({ ...prev, [replyTarget.id]: true }));
        } else {
          setComments((prev) => [...prev, data.comment]);
        }
        setPost((p) => (p ? { ...p, commentCount: data.commentCount } : null));
        bumpFeedVersion();
        setCommentText("");
        setReplyTarget(null);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleFollow = async () => {
    if (!user || !post) return;
    const wasFollowing = isFollowingAuthor;
    const wasRequested = isRequestedAuthor;
    if (post.author.isPrivate && !wasFollowing) {
      setIsRequestedAuthor(!wasRequested);
    } else {
      setIsFollowingAuthor(!wasFollowing);
      setIsRequestedAuthor(false);
    }
    const res = await fetch(
      `/api/users/${encodeURIComponent(post.author.username)}/follow`,
      { method: "POST" }
    );
    if (res.ok) {
      const data = await res.json();
      setIsFollowingAuthor(Boolean(data.isFollowing));
      setIsRequestedAuthor(Boolean(data.isRequested));
    } else {
      setIsFollowingAuthor(wasFollowing);
      setIsRequestedAuthor(wasRequested);
    }
  };

  const handleDelete = async () => {
    if (!post || deletingPost) return;
    setDeletingPost(true);
    try {
      const res = await fetch(`/api/posts/${post.id}`, { method: "DELETE" });
      if (res.ok) {
        setConfirmAction(null);
        bumpFeedVersion();
        onClose();
      }
    } finally {
      setDeletingPost(false);
    }
  };

  const openEditModal = () => {
    if (!post) return;
    setEditCaption(post.caption || "");
    setEditLocation(post.location || "");
    setEditHideLikes(Boolean(post.hideLikeCount));
    setEditDisableComments(Boolean(post.disableComments));
    setEditOpen(true);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!post || savingEdit) return;
    setConfirmAction("saveEdit");
  };

  const confirmSaveEdit = async () => {
    if (!post || savingEdit) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/posts/${post.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caption: editCaption,
          location: editLocation,
          hideLikeCount: editHideLikes,
          disableComments: editDisableComments,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.post) setPost(data.post);
        bumpFeedVersion();
        setConfirmAction(null);
        setEditOpen(false);
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    const res = await fetch(`/api/comments/${commentId}`, { method: "DELETE" });
    if (res.ok) {
      setComments((prev) =>
        prev
          .filter((c) => c.id !== commentId)
          .map((c) => ({
            ...c,
            replies: c.replies?.filter((r) => r.id !== commentId),
          }))
      );
      setPost((prev) =>
        prev ? { ...prev, commentCount: Math.max(0, prev.commentCount - 1) } : prev
      );
      bumpFeedVersion();
    }
  };

  const firstLiker = post?.likedByPreview?.[0];
  const mobileAspectClass =
    post?.aspectRatio === "16:9"
      ? "aspect-video"
      : post?.aspectRatio === "1:1"
        ? "aspect-square"
        : "aspect-[3/4]";

  return (
    <>
      {/* =====================================================================
          1. OFFICIAL 2026 MOBILE POST DETAIL VIEW (< md)
          - Full-bleed `fixed inset-0` so underlying Reels/Profile NEVER peeks through behind floating iOS Liquid Glass nav
          - Comments view (`mobileCommentsOpen`) uses `z-[60]` above bottom nav so the bottom comment input docks cleanly
         ===================================================================== */}
      {!postModalCommentsOnly && (
      <div
        className={`md:hidden fixed inset-0 ig-sheet-up ${
          mobileCommentsOpen ? "z-[60]" : "z-[35]"
        } bg-[var(--ig-primary-bg)] text-[var(--ig-primary-text)] flex flex-col`}
      >
        {/* Official 44px Mobile Top Bar: `< | 帖子` OR `< | 评论` (when comments view open) */}
        <header className="ios-liquid-glass-header border-b border-[var(--ig-separator)]/40 shrink-0">
          <div className="h-[44px] px-4 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                if (mobileCommentsOpen) setMobileCommentsOpen(false);
                else onClose();
              }}
              aria-label={t.more.back}
              className="w-8 h-8 -ml-1.5 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
            >
              <SettingsBackChevronIcon size={24} />
            </button>
            <h1 className="text-[16px] leading-[22px] font-semibold text-[var(--ig-primary-text)]">
              {t.profile.posts}
            </h1>
            <span className="w-8" aria-hidden="true" />
          </div>
        </header>

        {loading || !post ? (
          <div className="flex-1 flex items-center justify-center text-[14px] text-[var(--ig-secondary-text)]">
            {loading ? t.postModal.loading : t.postModal.notFound}
          </div>
        ) : (
          <div
            className={`flex-1 overflow-y-auto ${
              isIOS
                ? "pb-[calc(94px+env(safe-area-inset-bottom,0px))]"
                : "pb-[calc(58px+env(safe-area-inset-bottom,0px))]"
            }`}
          >
            {/* Compact Author Header Row (username + Verified + bordered Follow pill + audio/location) */}
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Link
                  href={`/${encodeURIComponent(post.author.username)}`}
                  onClick={onClose}
                >
                  <UserAvatar
                    src={post.author.avatarUrl}
                    alt={post.author.username}
                    size={32}
                    hasStory={post.author.hasActiveStory}
                    hasUnreadStory={post.author.hasUnreadStory}
                  />
                </Link>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[14px] leading-[18px]">
                    <Link
                      href={`/${encodeURIComponent(post.author.username)}`}
                      onClick={onClose}
                      className="font-semibold truncate"
                    >
                      {post.author.username}
                    </Link>
                    {post.author.isVerified && <VerifiedBadgeIcon size={13} className="shrink-0" />}
                    {user && user.id !== post.author.id && !isFollowingAuthor && (
                      <>
                        <span className="text-[var(--ig-secondary-text)]">•</span>
                        <button
                          type="button"
                          onClick={handleToggleFollow}
                          className={`text-[13px] font-semibold shrink-0 ${
                            isRequestedAuthor
                              ? "text-[var(--ig-secondary-text)]"
                              : "text-[var(--ig-link-text)]"
                          }`}
                        >
                          {isRequestedAuthor ? t.auth.requested : t.feed.follow}
                        </button>
                      </>
                    )}
                  </div>
                  {(post.audioName || post.location) && (
                    <div className="text-[12px] leading-[15px] text-[var(--ig-secondary-text)] truncate mt-0.5">
                      {post.audioName || post.location}
                    </div>
                  )}
                </div>
              </div>

              {user?.id === post.author.id ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleTogglePinPost}
                    className="text-[13px] font-semibold text-[var(--ig-primary-text)] px-2 py-1"
                  >
                    {postPinned ? t.profile.unpinFromProfile : t.profile.pinToProfile}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAction("edit")}
                    className="text-[13px] font-semibold text-[var(--ig-link-text)] px-2 py-1"
                  >
                    {t.auth.editPost}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAction("delete")}
                    className="text-[13px] font-semibold text-[var(--ig-destructive)] px-2 py-1"
                  >
                    {t.postModal.delete}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setPostMenuOpen(true)}
                  aria-label={t.feed.more}
                  className="p-1 text-[var(--ig-primary-text)] active:opacity-60"
                >
                  <EllipsisIcon size={22} />
                </button>
              )}
            </div>

            {/* Full-Bleed Edge-to-Edge Media (autoplay + clean mute button, NO native video controls) */}
            <div className={`relative w-full ${mobileAspectClass} bg-black overflow-hidden`}>
              <MediaCarousel
                media={post.media}
                slideIdx={slideIdx}
                onSlideChange={setSlideIdx}
                altFallback={post.caption || post.author.username}
                onDoubleTap={handleDoubleTapLike}
                variant="feed"
              >
                {heartBurstOverlay}
              </MediaCarousel>
            </div>

            {/* Carousel Dots Below Media */}
            {post.media.length > 1 && (
              <div className="flex items-center justify-center gap-1 pt-2.5 pb-0.5">
                {post.media.map((m, idx) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSlideIdx(idx)}
                    aria-label={`Slide ${idx + 1}`}
                    className={`w-1.5 h-1.5 rounded-full transition-colors ${idx === slideIdx
                      ? "bg-[var(--ig-primary-button)]"
                      : "bg-[var(--ig-stroke)]"
                      }`}
                  />
                ))}
              </div>
            )}

            {/* Official Action Bar Immediately Below Media */}
            <div className="flex items-center justify-between px-3.5 pt-2.5 pb-2">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => togglePostLike(false)}
                  className="flex items-center gap-1.5 active:scale-90 transition-transform"
                >
                  <span className={likeAnimating ? "animate-ig-like-bounce inline-flex" : "inline-flex"}>
                    <HeartIcon size={24} active={post.isLiked} red={post.isLiked} />
                  </span>
                  {!post.hideLikeCount &&
                    !(user?.hideLikeAndShareCounts && user?.id !== post.author.id) &&
                    post.likeCount > 0 && (
                      <span className="text-[14px] font-semibold">
                        {formatCount(post.likeCount, locale)}
                      </span>
                    )}
                </button>

                {!post.disableComments && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileCommentsOpen(true);
                      setTimeout(() => mobileCommentInputRef.current?.focus(), 60);
                    }}
                    className="flex items-center gap-1.5 active:opacity-60"
                  >
                    <CommentIcon size={24} />
                    {post.commentCount > 0 && (
                      <span className="text-[14px] font-semibold">
                        {formatCount(post.commentCount, locale)}
                      </span>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={toggleRepost}
                  aria-label="Repost"
                  className={`flex items-center gap-1.5 active:scale-90 transition-transform ${
                    post.isReposted ? "text-[#00ba7c]" : ""
                  }`}
                >
                  <RepostIcon size={24} active={Boolean(post.isReposted)} />
                  <span className="text-[14px] font-semibold">
                    {formatCount(post.repostCount ?? 0, locale)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => openShareModal(post)}
                  className="flex items-center gap-1.5 active:opacity-60"
                >
                  <ShareIcon size={24} />
                  {(post.shareCount ?? 0) > 0 && (
                    <span className="text-[14px] font-semibold">
                      {formatCount(post.shareCount ?? 0, locale)}
                    </span>
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={toggleBookmark}
                className="active:opacity-60"
              >
                <BookmarkIcon size={24} active={post.isBookmarked} />
              </button>
            </div>

            {/* Official Liked-By Line with Mini Avatar */}
            {!post.hideLikeCount &&
              !(user?.hideLikeAndShareCounts && user?.id !== post.author.id) &&
              post.likeCount > 0 && (
                <div className="flex items-center gap-2 px-3.5 mb-1.5 text-[14px] leading-[18px]">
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
                    {firstLiker ? (
                      <>
                        <Link
                          href={`/${encodeURIComponent(firstLiker)}`}
                          onClick={onClose}
                          className="font-semibold"
                        >
                          {firstLiker}
                        </Link>{" "}
                        {post.likeCount > 1
                          ? fmt(t.feed.likedByMany, {
                            count: formatCount(post.likeCount - 1, locale),
                          })
                          : t.feed.likedByOne}
                      </>
                    ) : (
                      <span className="font-semibold">
                        {post.likeCount === 1
                          ? t.postModal.likeOne
                          : fmt(t.postModal.likeMany, {
                            count: formatCount(post.likeCount, locale),
                          })}
                      </span>
                    )}
                  </div>
                </div>
              )}

            {/* Official Caption Block */}
            {post.caption && (
              <div className="px-3.5 text-[14px] leading-[19px] break-words">
                <Link
                  href={`/${encodeURIComponent(post.author.username)}`}
                  onClick={onClose}
                  className="font-semibold inline-flex items-center gap-1 mr-1.5 align-baseline"
                >
                  <span>{post.author.username}</span>
                  {post.author.isVerified && <VerifiedBadgeIcon size={13} />}
                </Link>
                {post.caption.length > 105 && !mobileCaptionExpanded ? (
                  <>
                    <RichCaption text={truncateAtWord(post.caption, 105)} />
                    <span>... </span>
                    <button
                      type="button"
                      onClick={() => setMobileCaptionExpanded(true)}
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

            {/* Official Comments Link & Timestamp */}
            <div className="px-3.5 mt-1.5 pb-6 space-y-1">
              {!post.disableComments && (
                <button
                  type="button"
                  onClick={() => setMobileCommentsOpen(true)}
                  className="block text-[14px] leading-[18px] text-[var(--ig-secondary-text)]"
                >
                  {post.commentCount > 0
                    ? fmt(t.feed.viewAllComments, {
                      count: formatCount(post.commentCount, locale),
                    })
                    : t.postModal.addComment}
                </button>
              )}
              <div className="text-[12px] leading-[16px] text-[var(--ig-secondary-text)]">
                {fmt(t.postModal.ago, {
                  time: formatRelativeTime(post.createdAt, locale),
                })}
              </div>
            </div>
          </div>
        )}
      </div>
      )}

      {/* =====================================================================
          2. OFFICIAL 2026 DESKTOP POST DETAIL MODAL (md+)
         ===================================================================== */}
      <div
        className="hidden md:flex fixed inset-0 z-50 ig-backdrop-in bg-[var(--ig-overlay)] items-center justify-center p-8"
        onClick={onClose}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t.feed.cancel}
          className="fixed top-4 right-5 text-white hover:opacity-75 p-2 z-50"
        >
          <CloseIcon size={24} />
        </button>

        <div
          className="ig-modal-in w-full max-w-[1084px] h-[calc(100vh-48px)] max-h-[820px] rounded-[16px] overflow-hidden bg-[var(--ig-primary-bg)] flex flex-row border border-[var(--ig-subtle-border)]"
          onClick={(e) => e.stopPropagation()}
        >

          {loading || !post ? (
            <div className="w-full h-full flex items-center justify-center text-[var(--ig-secondary-text)]">
              {loading ? t.postModal.loading : t.postModal.notFound}
            </div>
          ) : (
            <>
              {/* Left Media Column — supports touch swipe, mouse drag, trackpad & keyboard arrows */}
              <div className="relative h-[42vh] md:h-auto md:flex-1 bg-black flex items-center justify-center shrink-0 md:shrink overflow-hidden select-none">
                <MediaCarousel
                  media={post.media}
                  slideIdx={slideIdx}
                  onSlideChange={setSlideIdx}
                  altFallback={post.caption || post.author.username}
                  onDoubleTap={handleDoubleTapLike}
                  variant="modal"
                  showInnerDots
                >
                  {heartBurstOverlay}
                </MediaCarousel>
              </div>

              <div className="w-full md:w-[500px] flex flex-col bg-[var(--ig-primary-bg)] flex-1 md:flex-none md:shrink-0 min-h-0 md:h-full border-l border-[var(--ig-separator)]">
                <div className="h-[60px] flex items-center justify-between px-4 border-b border-[var(--ig-separator)] shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <Link
                      href={`/${encodeURIComponent(post.author.username)}`}
                      onClick={onClose}
                    >
                      <UserAvatar
                        src={post.author.avatarUrl}
                        alt={post.author.username}
                        size={32}
                        hasStory={post.author.hasActiveStory}
                        hasUnreadStory={post.author.hasUnreadStory}
                      />
                    </Link>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm truncate">
                        <Link
                          href={`/${encodeURIComponent(post.author.username)}`}
                          onClick={onClose}
                          className="font-semibold hover:opacity-70 truncate"
                        >
                          {post.author.username}
                        </Link>
                        {post.author.isVerified && <VerifiedBadgeIcon size={12} />}
                        {user && user.id !== post.author.id && !isFollowingAuthor && (
                          <>
                            <span className="text-[var(--ig-secondary-text)]">•</span>
                            <button
                              type="button"
                              onClick={handleToggleFollow}
                              className={
                                isRequestedAuthor
                                  ? "font-semibold text-[var(--ig-secondary-text)] hover:opacity-80"
                                  : "font-semibold text-[var(--ig-link-text)] hover:text-[var(--ig-link-hover)]"
                              }
                            >
                              {isRequestedAuthor ? t.auth.requested : t.feed.follow}
                            </button>
                          </>
                        )}
                      </div>
                      {post.location && (
                        <div className="text-xs text-[var(--ig-secondary-text)] truncate">
                          {post.location}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {user?.id === post.author.id ? (
                      <>
                        <button
                          type="button"
                          onClick={handleTogglePinPost}
                          className="text-xs font-semibold text-[var(--ig-primary-text)] hover:opacity-75 px-2 py-1"
                        >
                          {postPinned ? t.profile.unpinFromProfile : t.profile.pinToProfile}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmAction("edit")}
                          className="text-xs font-semibold text-[var(--ig-link-text)] hover:opacity-75 px-2 py-1"
                        >
                          {t.auth.editPost}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmAction("delete")}
                          className="text-xs font-semibold text-[var(--ig-destructive)] hover:opacity-75 px-2 py-1"
                        >
                          {t.postModal.delete}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPostMenuOpen(true)}
                        aria-label={t.feed.more}
                        className="p-1 hover:opacity-65"
                      >
                        <EllipsisIcon size={24} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
                  {post.caption && (
                    <div className="flex items-start gap-3">
                      <Link
                        href={`/${encodeURIComponent(post.author.username)}`}
                        onClick={onClose}
                      >
                        <UserAvatar
                          src={post.author.avatarUrl}
                          alt={post.author.username}
                          size={32}
                        />
                      </Link>
                      <div className="flex-1 text-[15px] leading-[20px] break-words">
                        <Link
                          href={`/${encodeURIComponent(post.author.username)}`}
                          onClick={onClose}
                          className="font-semibold inline-flex items-center gap-1 mr-1.5 hover:opacity-70 align-baseline"
                        >
                          <span>{post.author.username}</span>
                          {post.author.isVerified && <VerifiedBadgeIcon size={13} />}
                        </Link>
                        <RichCaption text={post.caption} />
                        <div className="text-xs text-[var(--ig-secondary-text)] mt-1.5">
                          {formatRelativeTime(post.createdAt, locale)}
                        </div>
                      </div>
                    </div>
                  )}

                  {comments.length > 1 && (
                    <div className="flex items-center justify-between pt-1 border-t border-[var(--ig-separator)]/40">
                      <span className="text-[12px] text-[var(--ig-secondary-text)] font-medium">
                        {locale.startsWith("zh") ? "评论排序" : "Sort by"}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {(["top", "newest"] as const).map((modeKey) => (
                          <button
                            key={modeKey}
                            type="button"
                            onClick={() => setCommentSort(modeKey)}
                            className={`px-2.5 py-0.5 rounded-full text-[12px] font-semibold transition-colors ${
                              commentSort === modeKey
                                ? "bg-[var(--ig-primary-text)] text-[var(--ig-primary-bg)]"
                                : "bg-[var(--ig-secondary-bg)] text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
                            }`}
                          >
                            {modeKey === "top"
                              ? locale.startsWith("zh")
                                ? "最热"
                                : "Top"
                              : locale.startsWith("zh")
                              ? "最新"
                              : "Newest"}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {comments.length === 0 ? (
                    <div className="text-center py-10 text-sm text-[var(--ig-secondary-text)]">
                      {t.postModal.noComments}
                    </div>
                  ) : (
                    [...comments]
                      .sort((a, b) => {
                        const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
                        if (pinDiff !== 0) return pinDiff;
                        if (commentSort === "top") {
                          return (b.likeCount - a.likeCount) || (new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
                        }
                        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
                      })
                      .map((c) => (
                      <div key={c.id} className="space-y-3">
                        <div className="flex items-start gap-3 group">
                          <Link
                            href={`/${encodeURIComponent(c.author.username)}`}
                            onClick={onClose}
                          >
                            <UserAvatar
                              src={c.author.avatarUrl}
                              alt={c.author.username}
                              size={32}
                            />
                          </Link>
                          <div className="flex-1 min-w-0 text-[15px] leading-[20px]">
                            <div className="break-words">
                              <Link
                                href={`/${encodeURIComponent(c.author.username)}`}
                                onClick={onClose}
                                className="font-semibold inline-flex items-center gap-1 mr-1.5 hover:opacity-70 align-baseline"
                              >
                                <span>{c.author.username}</span>
                                {c.author.isVerified && <VerifiedBadgeIcon size={13} />}
                              </Link>
                              <RichCaption
                                text={
                                  translations[c.id]?.show && translations[c.id]?.text
                                    ? translations[c.id].text
                                    : c.content
                                }
                              />
                            </div>
                            <div className="flex items-center gap-3 mt-1.5 text-xs text-[var(--ig-secondary-text)]">
                              <span>{formatRelativeTime(c.createdAt, locale)}</span>
                              {c.likeCount > 0 && (
                                <span className="font-semibold">
                                  {c.likeCount === 1
                                    ? t.postModal.likeOne
                                    : fmt(t.postModal.likeMany, {
                                      count: formatCount(c.likeCount, locale),
                                    })}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyTarget({ id: c.id, username: c.author.username });
                                  setCommentText(`@${c.author.username} `);
                                }}
                                className="font-semibold hover:text-[var(--ig-primary-text)]"
                              >
                                {t.postModal.reply}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleTranslateComment(c.id, c.content)}
                                className="font-semibold hover:text-[var(--ig-primary-text)]"
                              >
                                {translations[c.id]?.loading
                                  ? t.feed.loading
                                  : translations[c.id]?.show
                                  ? t.commentActions.seeOriginal
                                  : t.commentActions.seeTranslation}
                              </button>
                              <button
                                type="button"
                                onClick={() => setActionComment({ comment: c, parentId: null })}
                                aria-label={t.feed.more}
                                className="opacity-60 group-hover:opacity-100 hover:text-[var(--ig-primary-text)] px-1"
                              >
                                •••
                              </button>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleCommentLike(c.id, null)}
                            className="pt-1 hover:opacity-60"
                          >
                            <HeartIcon size={12} active={c.isLiked} red={c.isLiked} />
                          </button>
                        </div>

                        {c.replies && c.replies.length > 0 && (
                          <div className="pl-11">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedReplies((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                              }
                              className="flex items-center gap-2 text-xs font-semibold text-[var(--ig-secondary-text)] mb-2"
                            >
                              <span className="w-6 h-px bg-[var(--ig-secondary-text)] inline-block" />
                              {expandedReplies[c.id]
                                ? t.postModal.hideReplies
                                : fmt(t.postModal.viewReplies, { count: c.replies.length })}
                            </button>

                            {expandedReplies[c.id] && (
                              <div className="space-y-3">
                                {c.replies.map((r) => (
                                  <div key={r.id} className="flex items-start gap-2.5">
                                    <Link
                                      href={`/${encodeURIComponent(r.author.username)}`}
                                      onClick={onClose}
                                    >
                                      <UserAvatar
                                        src={r.author.avatarUrl}
                                        alt={r.author.username}
                                        size={26}
                                      />
                                    </Link>
                                    <div className="flex-1 min-w-0 text-[13px] leading-[17px]">
                                      <Link
                                        href={`/${encodeURIComponent(r.author.username)}`}
                                        onClick={onClose}
                                        className="font-semibold mr-1.5"
                                      >
                                        {r.author.username}
                                      </Link>
                                      <span>
                                        {translations[r.id]?.show && translations[r.id]?.text
                                          ? translations[r.id].text
                                          : r.content}
                                      </span>
                                      <div className="flex items-center gap-3 mt-1 text-xs text-[var(--ig-secondary-text)]">
                                        <span>{formatRelativeTime(r.createdAt, locale)}</span>
                                        {r.likeCount > 0 && (
                                          <span className="font-semibold">
                                            {r.likeCount === 1
                                              ? t.postModal.likeOne
                                              : fmt(t.postModal.likeMany, {
                                                count: formatCount(r.likeCount, locale),
                                              })}
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => handleToggleTranslateComment(r.id, r.content)}
                                          className="font-semibold hover:text-[var(--ig-primary-text)]"
                                        >
                                          {translations[r.id]?.loading
                                            ? t.feed.loading
                                            : translations[r.id]?.show
                                            ? t.commentActions.seeOriginal
                                            : t.commentActions.seeTranslation}
                                        </button>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => toggleCommentLike(r.id, c.id)}
                                      className="pt-1 hover:opacity-60"
                                    >
                                      <HeartIcon size={12} active={r.isLiked} red={r.isLiked} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div className="border-t border-[var(--ig-separator)] px-4 pt-3 pb-2">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => togglePostLike(false)}
                        className="hover:opacity-60 active:scale-90 transition-transform"
                      >
                        <span className={likeAnimating ? "animate-ig-like-bounce inline-flex" : "inline-flex"}>
                          <HeartIcon size={24} active={post.isLiked} red={post.isLiked} />
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => commentInputRef.current?.focus()}
                        className="hover:opacity-60"
                      >
                        <CommentIcon size={24} />
                      </button>
                      <button
                        type="button"
                        onClick={toggleRepost}
                        aria-label="Repost"
                        className={`flex items-center gap-1 hover:opacity-60 active:scale-90 transition-transform ${
                          post.isReposted ? "text-[#00ba7c]" : ""
                        }`}
                      >
                        <RepostIcon size={24} active={Boolean(post.isReposted)} />
                        <span className="text-[13px] font-semibold">
                          {formatCount(post.repostCount ?? 0, locale)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openShareModal(post);
                        }}
                        className="hover:opacity-60"
                      >
                        <ShareIcon size={24} />
                      </button>
                    </div>
                    <button type="button" onClick={toggleBookmark} className="hover:opacity-60">
                      <BookmarkIcon size={24} active={post.isBookmarked} />
                    </button>
                  </div>

                  {!post.hideLikeCount &&
                    !(user?.hideLikeAndShareCounts && user?.id !== post.author.id) && (
                      <div className="text-sm font-semibold mb-1">
                        {post.likeCount === 1
                          ? t.postModal.likeOne
                          : fmt(t.postModal.likeMany, {
                            count: formatCount(post.likeCount, locale),
                          })}
                      </div>
                    )}
                  <div className="text-[11px] uppercase text-[var(--ig-secondary-text)]">
                    {fmt(t.postModal.ago, { time: formatRelativeTime(post.createdAt, locale) })}
                  </div>
                </div>

                {!post.disableComments && (
                  <div>
                    {desktopEmojiOpen && (
                      <div className="border-t border-[var(--ig-separator)] px-4 py-2 flex items-center justify-between gap-1 bg-[var(--ig-primary-bg)]">
                        {["❤️", "🙌", "🔥", "👏", "😢", "😍", "😮", "😂", "✨", "🫶"].map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              setCommentText((prev) => `${prev}${em}`);
                              commentInputRef.current?.focus();
                            }}
                            className="w-8 h-8 rounded-full hover:bg-[var(--ig-hover-bg)] flex items-center justify-center transition-transform active:scale-90"
                          >
                            <HiFiEmoji emoji={em} size={22} />
                          </button>
                        ))}
                      </div>
                    )}
                    <form
                      onSubmit={submitComment}
                      className="border-t border-[var(--ig-separator)] px-4 py-3 flex items-center gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => setDesktopEmojiOpen((o) => !o)}
                        aria-label="Emoji"
                        className="text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)] shrink-0 active:scale-90 transition-transform"
                      >
                        <EmojiIcon size={22} />
                      </button>
                    <div className="flex-1 min-w-0">
                      {replyTarget && (
                        <div className="flex items-center justify-between text-xs text-[var(--ig-secondary-text)] mb-1">
                          <span>
                            {fmt(t.postModal.replyingTo, { username: replyTarget.username })}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReplyTarget(null)}
                            className="hover:text-[var(--ig-primary-text)]"
                          >
                            {t.postModal.cancel}
                          </button>
                        </div>
                      )}
                      <HiFiEmojiInput
                        ref={commentInputRef}
                        value={commentText}
                        onChange={setCommentText}
                        onSubmit={() => {
                          if (commentText.trim() && !submitting) {
                            void submitComment({
                              preventDefault: () => {},
                            } as React.FormEvent);
                          }
                        }}
                        placeholder={t.postModal.addComment}
                        emojiSize={19}
                        className="text-sm py-1 text-[var(--ig-primary-text)]"
                        placeholderClassName="text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!commentText.trim() || submitting}
                      className="text-sm font-semibold text-[var(--ig-link-text)] disabled:opacity-40"
                    >
                      {t.postModal.post}
                    </button>
                  </form>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Post Options Modal (Desktop Centered / Mobile Sheet) */}
      {postMenuOpen && post && (
        <div
          className="fixed inset-0 z-[80] bg-black/65 flex items-end md:items-center justify-center p-0 md:p-4"
          onClick={() => setPostMenuOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full md:w-[400px] rounded-t-[20px] md:rounded-[16px] bg-[var(--ig-menu-bg)] overflow-hidden divide-y divide-[var(--ig-separator)]/60 text-center safe-pb"
          >
            <button
              type="button"
              onClick={() => {
                setPostMenuOpen(false);
                setPostReportOpen(true);
              }}
              className="w-full h-[48px] text-[14px] font-bold text-[var(--ig-destructive)] hover:bg-[var(--ig-hover-bg)]"
            >
              {t.feed.report}
            </button>
            <button
              type="button"
              onClick={async () => {
                setPostMenuOpen(false);
                if (!user || !post) return;
                const curIds = Array.isArray(user.settingsJson?.favoriteAuthorIds)
                  ? (user.settingsJson.favoriteAuthorIds as string[])
                  : [];
                const alreadyFav = curIds.includes(post.author.id);
                const nextIds = alreadyFav
                  ? curIds.filter((id) => id !== post.author.id)
                  : Array.from(new Set([...curIds, post.author.id]));
                flashCommentToast(
                  alreadyFav ? t.feed.removedFromFavorites : t.feed.addedToFavorites
                );
                await fetch("/api/users/me", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    settingsJson: {
                      ...(user.settingsJson || {}),
                      favoriteAuthorIds: nextIds,
                    },
                  }),
                }).catch(() => {});
                void refreshMe();
              }}
              className="w-full h-[48px] text-[14px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
            >
              {Array.isArray(user?.settingsJson?.favoriteAuthorIds) &&
              (user.settingsJson.favoriteAuthorIds as string[]).includes(post.author.id)
                ? t.feed.removeFromFavorites
                : t.feed.addToFavorites}
            </button>
            <button
              type="button"
              onClick={() => {
                setPostMenuOpen(false);
                openShareModal(post);
              }}
              className="w-full h-[48px] text-[14px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
            >
              {t.feed.shareTo}
            </button>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(`${window.location.origin}/p/${post.id}`);
                setPostMenuOpen(false);
                flashCommentToast(t.feed.linkCopied);
              }}
              className="w-full h-[48px] text-[14px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
            >
              {t.feed.copyLink}
            </button>
            <Link
              href={`/${encodeURIComponent(post.author.username)}`}
              onClick={() => {
                setPostMenuOpen(false);
                onClose();
              }}
              className="flex items-center justify-center w-full h-[48px] text-[14px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
            >
              {t.feed.aboutAccount}
            </Link>
            <button
              type="button"
              onClick={() => setPostMenuOpen(false)}
              className="w-full h-[48px] text-[14px] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
            >
              {t.feed.cancel}
            </button>
          </div>
        </div>
      )}

      {post && (
        <>
          <ReportModal
            open={postReportOpen}
            targetType={post.type === "REEL" ? "REEL" : "POST"}
            targetId={post.id}
            targetUserId={post.author.id}
            targetUsername={post.author.username}
            onClose={() => setPostReportOpen(false)}
            onReported={() => flashCommentToast(t.feed.reportedNotice)}
          />
          <SaveToCollectionModal
            open={collectionModalOpen}
            postId={post.id}
            onClose={() => setCollectionModalOpen(false)}
            onSaved={(colName) => {
              setPost((p) => (p ? { ...p, isBookmarked: true } : null));
              flashCommentToast(`已保存到「${colName === "All Posts" ? "所有帖子" : colName}」`);
            }}
          />
        </>
      )}

      {/* Responsive Edit Post Modal (Desktop Dialog + Mobile Sheet) */}
      {editOpen && post && (
        <div
          className="fixed inset-0 z-[70] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setEditOpen(false)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[440px] bg-[var(--ig-elevated-bg)] text-[var(--ig-primary-text)] rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-2xl safe-pb"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--ig-separator)]">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="text-[14px] text-[var(--ig-secondary-text)]"
              >
                {t.feed.cancel}
              </button>
              <h3 className="text-[15px] font-semibold">{t.auth.editPost}</h3>
              <button
                type="submit"
                disabled={savingEdit}
                className="text-[14px] font-semibold text-[var(--ig-link-text)] disabled:opacity-50"
              >
                {t.auth.saveChanges}
              </button>
            </div>
            <div className="p-4 space-y-3">
              <textarea
                rows={4}
                maxLength={2200}
                value={editCaption}
                onChange={(e) => setEditCaption(e.target.value)}
                placeholder={t.createModal.postCaptionPlaceholder}
                className="w-full p-3 rounded-xl border border-[var(--ig-stroke)] bg-[var(--ig-primary-bg)] text-[14px] outline-none resize-none"
              />
              <input
                type="text"
                maxLength={120}
                value={editLocation}
                onChange={(e) => setEditLocation(e.target.value)}
                placeholder={t.auth.editPostLocation}
                className="w-full h-[42px] px-3 rounded-xl border border-[var(--ig-stroke)] bg-[var(--ig-primary-bg)] text-[14px] outline-none"
              />
              <label className="flex items-center justify-between text-[14px] py-1 cursor-pointer">
                <span>{t.createModal.hideLikes}</span>
                <input
                  type="checkbox"
                  checked={editHideLikes}
                  onChange={(e) => setEditHideLikes(e.target.checked)}
                  className="w-4 h-4 accent-[#0095F6]"
                />
              </label>
              <label className="flex items-center justify-between text-[14px] py-1 cursor-pointer">
                <span>{t.createModal.turnOffComments}</span>
                <input
                  type="checkbox"
                  checked={editDisableComments}
                  onChange={(e) => setEditDisableComments(e.target.checked)}
                  className="w-4 h-4 accent-[#0095F6]"
                />
              </label>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={confirmAction === "delete"}
        title={t.confirmDialogs.deletePostTitle}
        description={t.confirmDialogs.deletePostDesc}
        confirmLabel={t.postModal.delete}
        cancelLabel={t.feed.cancel}
        destructive
        loading={deletingPost}
        onConfirm={handleDelete}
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
          openEditModal();
        }}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmDialog
        open={confirmAction === "saveEdit"}
        title={t.confirmDialogs.saveEditTitle}
        description={t.confirmDialogs.saveEditDesc}
        confirmLabel={t.auth.saveChanges}
        cancelLabel={t.feed.cancel}
        loading={savingEdit}
        onConfirm={confirmSaveEdit}
        onCancel={() => setConfirmAction(null)}
      />

      {/* Draggable Mobile Comments Bottom Sheet */}
      {mobileCommentsOpen && post && (
        <div
          className="md:hidden fixed inset-0 z-[75] bg-black/55 flex items-end justify-center"
          onClick={() => {
            setSheetDragY(0);
            setMobileCommentsOpen(false);
            if (postModalCommentsOnly) onClose();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              transform: sheetDragY > 0 ? `translateY(${sheetDragY}px)` : undefined,
              transition: sheetDragStartYRef.current === null ? "transform 200ms ease-out" : "none",
            }}
            className={`w-full ${postModalCommentsOnly ? "h-[68dvh]" : "h-[78dvh]"} rounded-t-[20px] bg-[var(--ig-elevated-bg)] text-[var(--ig-primary-text)] flex flex-col overflow-hidden shadow-2xl`}
          >
            {/* Drag Handle + Header */}
            <div
              onTouchStart={(e) => {
                sheetDragStartYRef.current = e.touches[0].clientY;
              }}
              onTouchMove={(e) => {
                if (sheetDragStartYRef.current === null) return;
                const dy = e.touches[0].clientY - sheetDragStartYRef.current;
                if (dy > 0) setSheetDragY(dy);
              }}
              onTouchEnd={() => {
                if (sheetDragY > 90) {
                  setMobileCommentsOpen(false);
                  if (postModalCommentsOnly) onClose();
                }
                sheetDragStartYRef.current = null;
                setSheetDragY(0);
              }}
              className="pt-2.5 pb-3 border-b border-[var(--ig-separator)] flex flex-col items-center shrink-0 select-none touch-none"
            >
              <div className="w-10 h-1 rounded-full bg-[var(--ig-secondary-text)]/45 mb-2.5" />
              <span className="text-[15px] font-bold">{t.settings.menu.comments}</span>
            </div>

            {/* Scrollable Comments List */}
            <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-5">
              {comments.length === 0 ? (
                <div className="py-14 text-center text-[14px] text-[var(--ig-secondary-text)]">
                  {t.postModal.noComments}
                </div>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="space-y-3">
                    <div
                      onPointerDown={() => startCommentLongPress(c, null)}
                      onPointerUp={cancelCommentLongPress}
                      onPointerLeave={cancelCommentLongPress}
                      onPointerCancel={cancelCommentLongPress}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setActionComment({ comment: c, parentId: null });
                      }}
                      className="flex items-start gap-3 select-none active:bg-[var(--ig-hover-bg)]/50 rounded-lg -mx-1.5 px-1.5 py-0.5 transition-colors"
                    >
                      <Link
                        href={`/${encodeURIComponent(c.author.username)}`}
                        onClick={onClose}
                        className="shrink-0"
                      >
                        <UserAvatar src={c.author.avatarUrl} alt={c.author.username} size={32} />
                      </Link>
                      <div className="flex-1 min-w-0 text-[14px] leading-[19px]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Link
                            href={`/${encodeURIComponent(c.author.username)}`}
                            onClick={onClose}
                            className="font-semibold inline-flex items-center gap-1"
                          >
                            <span>{c.author.username}</span>
                            {c.author.isVerified && <VerifiedBadgeIcon size={13} />}
                          </Link>
                          <span className="text-[12px] text-[var(--ig-secondary-text)]">
                            {formatRelativeTime(c.createdAt, locale)}
                          </span>
                          {c.isPinned && (
                            <span className="text-[11px] font-medium text-[var(--ig-secondary-text)] bg-[var(--ig-secondary-bg)] px-1.5 py-0.5 rounded">
                              📌 {t.commentActions.pinnedBadge}
                            </span>
                          )}
                        </div>
                        <div className="break-words mt-0.5">
                          <RichCaption
                            text={
                              translations[c.id]?.show && translations[c.id]?.text
                                ? translations[c.id].text
                                : c.content
                            }
                          />
                        </div>
                        <div className="flex items-center gap-4 mt-1.5 text-[12px] text-[var(--ig-secondary-text)]">
                          {c.likeCount > 0 && (
                            <span className="font-semibold">
                              {c.likeCount === 1
                                ? t.postModal.likeOne
                                : fmt(t.postModal.likeMany, { count: formatCount(c.likeCount, locale) })}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setReplyTarget({ id: c.id, username: c.author.username });
                              setCommentText(`@${c.author.username} `);
                              mobileCommentInputRef.current?.focus();
                            }}
                            className="font-semibold"
                          >
                            {t.postModal.reply}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleTranslateComment(c.id, c.content)}
                            className="font-semibold"
                          >
                            {translations[c.id]?.loading
                              ? t.feed.loading
                              : translations[c.id]?.show
                              ? t.commentActions.seeOriginal
                              : t.commentActions.seeTranslation}
                          </button>
                          <button
                            type="button"
                            onClick={() => setActionComment({ comment: c, parentId: null })}
                            className="font-semibold opacity-70"
                          >
                            •••
                          </button>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleCommentLike(c.id, null)}
                        className="pt-1 text-[var(--ig-secondary-text)] active:opacity-60 shrink-0"
                      >
                        <HeartIcon size={14} active={c.isLiked} red={c.isLiked} />
                      </button>
                    </div>

                    {c.replies && c.replies.length > 0 && (
                      <div className="pl-11">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedReplies((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                          }
                          className="flex items-center gap-2.5 text-[12px] font-semibold text-[var(--ig-secondary-text)] mb-2"
                        >
                          <span className="w-6 h-px bg-[var(--ig-secondary-text)]/60 inline-block" />
                          {expandedReplies[c.id]
                            ? t.postModal.hideReplies
                            : fmt(t.postModal.viewReplies, { count: c.replies.length })}
                        </button>

                        {expandedReplies[c.id] && (
                          <div className="space-y-3 pt-1">
                            {c.replies.map((r) => (
                              <div
                                key={r.id}
                                onPointerDown={() => startCommentLongPress(r, c.id)}
                                onPointerUp={cancelCommentLongPress}
                                onPointerLeave={cancelCommentLongPress}
                                onPointerCancel={cancelCommentLongPress}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  setActionComment({ comment: r, parentId: c.id });
                                }}
                                className="flex items-start gap-2.5 select-none active:bg-[var(--ig-hover-bg)]/50 rounded-lg -mx-1 px-1 py-0.5 transition-colors"
                              >
                                <Link
                                  href={`/${encodeURIComponent(r.author.username)}`}
                                  onClick={onClose}
                                  className="shrink-0"
                                >
                                  <UserAvatar src={r.author.avatarUrl} alt={r.author.username} size={26} />
                                </Link>
                                <div className="flex-1 min-w-0 text-[14px] leading-[18px]">
                                  <div className="break-words">
                                    <Link
                                      href={`/${encodeURIComponent(r.author.username)}`}
                                      onClick={onClose}
                                      className="font-semibold mr-1.5"
                                    >
                                      {r.author.username}
                                    </Link>
                                    <RichCaption
                                      text={
                                        translations[r.id]?.show && translations[r.id]?.text
                                          ? translations[r.id].text
                                          : r.content
                                      }
                                    />
                                  </div>
                                  <div className="flex items-center gap-3.5 mt-1 text-[12px] text-[var(--ig-secondary-text)]">
                                    <span>{formatRelativeTime(r.createdAt, locale)}</span>
                                    {r.likeCount > 0 && (
                                      <span className="font-semibold">
                                        {r.likeCount === 1
                                          ? t.postModal.likeOne
                                          : fmt(t.postModal.likeMany, { count: formatCount(r.likeCount, locale) })}
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleToggleTranslateComment(r.id, r.content)}
                                      className="font-semibold"
                                    >
                                      {translations[r.id]?.loading
                                        ? t.feed.loading
                                        : translations[r.id]?.show
                                        ? t.commentActions.seeOriginal
                                        : t.commentActions.seeTranslation}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReplyTarget({ id: c.id, username: r.author.username });
                                        setCommentText(`@${r.author.username} `);
                                        mobileCommentInputRef.current?.focus();
                                      }}
                                      className="font-semibold"
                                    >
                                      {t.postModal.reply}
                                    </button>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => toggleCommentLike(r.id, c.id)}
                                  className="pt-1 text-[var(--ig-secondary-text)] active:opacity-60 shrink-0"
                                >
                                  <HeartIcon size={12} active={r.isLiked} red={r.isLiked} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Quick Emoji Bar + Comment Input */}
            {!post.disableComments && (
              <form
                onSubmit={submitComment}
                className="border-t border-[var(--ig-separator)] bg-[var(--ig-elevated-bg)] safe-pb shrink-0"
              >
                <div className="flex items-center justify-around px-3 py-2 border-b border-[var(--ig-separator)]/60">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        setCommentText((prev) => prev + em);
                        mobileCommentInputRef.current?.focus();
                      }}
                      className="p-1 active:scale-125 transition-transform flex items-center justify-center"
                    >
                      <HiFiEmoji emoji={em} size={24} />
                    </button>
                  ))}
                </div>
                <div className="px-4 py-2.5">
                  {replyTarget && (
                    <div className="flex items-center justify-between text-[12px] text-[var(--ig-secondary-text)] mb-1.5">
                      <span>{fmt(t.postModal.replyingTo, { username: replyTarget.username })}</span>
                      <button
                        type="button"
                        onClick={() => setReplyTarget(null)}
                        className="font-semibold"
                      >
                        {t.postModal.cancel}
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-3">
                    <UserAvatar src={user?.avatarUrl || ""} alt={user?.username || ""} size={32} />
                    <HiFiEmojiInput
                      ref={mobileCommentInputRef}
                      value={commentText}
                      onChange={setCommentText}
                      onSubmit={() => {
                        if (commentText.trim() && !submitting) {
                          void submitComment({
                            preventDefault: () => {},
                          } as React.FormEvent);
                        }
                      }}
                      placeholder={t.postModal.addComment}
                      emojiSize={19}
                      className="text-[14px] py-1.5 text-[var(--ig-primary-text)]"
                      placeholderClassName="text-[14px]"
                    />
                    {commentText.trim().length > 0 && (
                      <button
                        type="submit"
                        disabled={submitting}
                        className="text-[14px] font-semibold text-[var(--ig-link-text)] disabled:opacity-40 shrink-0"
                      >
                        {t.postModal.post}
                      </button>
                    )}
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Long-Press Comment Action Sheet (Pin / Translate / Report / Delete) */}
      {actionComment && post && (
        <div
          className="fixed inset-0 z-[85] bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setActionComment(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[340px] rounded-t-[20px] sm:rounded-[16px] bg-[var(--ig-elevated-bg)] text-[var(--ig-primary-text)] overflow-hidden shadow-2xl safe-pb divide-y divide-[var(--ig-separator)]"
          >
            {user?.id === post.author.id && !actionComment.parentId && (
              <button
                type="button"
                onClick={() => {
                  const cid = actionComment.comment.id;
                  setActionComment(null);
                  handleTogglePinComment(cid);
                }}
                className="w-full h-[50px] text-[15px] font-medium hover:bg-[var(--ig-hover-bg)] transition-colors"
              >
                {actionComment.comment.isPinned
                  ? t.commentActions.unpinComment
                  : t.commentActions.pinComment}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const target = actionComment.comment;
                setActionComment(null);
                void handleToggleTranslateComment(target.id, target.content);
              }}
              className="w-full h-[50px] text-[15px] font-medium hover:bg-[var(--ig-hover-bg)] transition-colors"
            >
              {translations[actionComment.comment.id]?.show
                ? t.commentActions.seeOriginal
                : t.commentActions.seeTranslation}
            </button>
            <button
              type="button"
              onClick={() => {
                const target = actionComment.comment;
                setActionComment(null);
                setReportCommentTarget(target);
              }}
              className="w-full h-[50px] text-[15px] font-medium text-[var(--ig-destructive)] hover:bg-[var(--ig-hover-bg)] transition-colors"
            >
              {t.feed.report}
            </button>
            {(user?.id === actionComment.comment.author.id || user?.id === post.author.id) && (
              <button
                type="button"
                onClick={() => {
                  const cid = actionComment.comment.id;
                  setActionComment(null);
                  setConfirmDeleteCommentId(cid);
                }}
                className="w-full h-[50px] text-[15px] font-semibold text-[var(--ig-destructive)] hover:bg-[var(--ig-hover-bg)] transition-colors"
              >
                {t.postModal.delete}
              </button>
            )}
            <button
              type="button"
              onClick={() => setActionComment(null)}
              className="w-full h-[50px] text-[15px] text-[var(--ig-secondary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
            >
              {t.feed.cancel}
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteCommentId)}
        title={t.commentActions.deleteTitle}
        description={t.commentActions.deleteDesc}
        confirmLabel={t.postModal.delete}
        cancelLabel={t.feed.cancel}
        destructive
        onConfirm={() => {
          if (confirmDeleteCommentId) handleDeleteComment(confirmDeleteCommentId);
          setConfirmDeleteCommentId(null);
        }}
        onCancel={() => setConfirmDeleteCommentId(null)}
      />

      <ReportModal
        open={Boolean(reportCommentTarget)}
        targetType="COMMENT"
        targetId={reportCommentTarget?.id || ""}
        targetUserId={reportCommentTarget?.author.id}
        targetUsername={reportCommentTarget?.author.username}
        onClose={() => setReportCommentTarget(null)}
        onReported={() => flashCommentToast(t.commentActions.reportedToast)}
      />

      {commentToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[95] px-4 py-2 rounded-full bg-black/80 text-white text-[13px] font-medium shadow-lg">
          {commentToast}
        </div>
      )}
    </>
  );
}
