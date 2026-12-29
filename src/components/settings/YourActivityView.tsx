"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { fmt } from "@/i18n";
import {
  SettingsBackChevronIcon,
  SettingsRightChevronIcon,
  SettingsArchiveIcon,
  SettingsAccountToolsIcon,
} from "@/components/icons/SettingsIcons";
import { HeartIcon, CreatePostGridIcon, SearchIcon } from "@/components/icons/InstagramIcons";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";

interface ActivityData {
  account: {
    id: string;
    username: string;
    fullName: string;
    email: string;
    bio: string | null;
    website: string | null;
    isPrivate: boolean;
    isVerified: boolean;
    themePreference: string;
    languagePreference: string;
    createdAt: string;
    updatedAt: string;
  } | null;
  posts: Array<{
    id: string;
    type: string;
    caption: string | null;
    createdAt: string;
    likeCount: number;
    commentCount: number;
    thumbnailUrl: string;
    mediaType: "IMAGE" | "VIDEO";
  }>;
  likes: Array<{
    id: string;
    postId: string;
    createdAt: string;
    authorUsername: string;
    caption: string | null;
    thumbnailUrl: string;
    mediaType: "IMAGE" | "VIDEO";
  }>;
  comments: Array<{
    id: string;
    postId: string;
    content: string;
    createdAt: string;
    postAuthorUsername: string;
    thumbnailUrl: string;
  }>;
  searches: Array<{
    id: string;
    query: string;
    createdAt: string;
  }>;
}

type ActivitySubView = null | "media" | "interactions" | "history" | "download";

export function YourActivityView({
  onPatchSettings,
  lastDataExportAt,
}: {
  onPatchSettings: (patch: Record<string, unknown>) => Promise<void>;
  lastDataExportAt?: string;
}) {
  const { user, t, locale } = useApp();
  const g = t.settings.generic;
  const m = t.settings.menu;

  const [subView, setSubView] = useState<ActivitySubView>(null);
  const [interactionTab, setInteractionTab] = useState<"likes" | "comments">("likes");
  const [historySort, setHistorySort] = useState<"desc" | "asc">("desc");
  const [confirmDelete, setConfirmDelete] = useState<
    | { type: "post"; id: string }
    | { type: "comment"; id: string }
    | { type: "clearSearches" }
    | null
  >(null);
  const [data, setData] = useState<ActivityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadNotice, setDownloadNotice] = useState(false);

  const loadActivity = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/users/activity", { cache: "no-store" });
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadActivity();
  }, [loadActivity]);

  const handleUnlike = async (postId: string) => {
    setData((prev) =>
      prev ? { ...prev, likes: prev.likes.filter((l) => l.postId !== postId) } : prev
    );
    await fetch(`/api/users/activity?type=like&postId=${encodeURIComponent(postId)}`, {
      method: "DELETE",
    });
  };

  const handleDeleteComment = async (commentId: string) => {
    setData((prev) =>
      prev ? { ...prev, comments: prev.comments.filter((c) => c.id !== commentId) } : prev
    );
    await fetch(`/api/users/activity?type=comment&commentId=${encodeURIComponent(commentId)}`, {
      method: "DELETE",
    });
  };

  const handleClearSearch = async (id?: string) => {
    setData((prev) =>
      prev
        ? {
            ...prev,
            searches: id ? prev.searches.filter((s) => s.id !== id) : [],
          }
        : prev
    );
    const qs = id ? `type=search&id=${encodeURIComponent(id)}` : "type=search";
    await fetch(`/api/users/activity?${qs}`, { method: "DELETE" });
  };

  const handleDeletePost = async (postId: string) => {
    setData((prev) =>
      prev ? { ...prev, posts: prev.posts.filter((p) => p.id !== postId) } : prev
    );
    await fetch(`/api/posts/${encodeURIComponent(postId)}`, { method: "DELETE" });
  };

  const handleDownloadJson = async () => {
    if (!data) return;
    const exportedAt = new Date().toISOString();
    const blob = new Blob([JSON.stringify({ exportedAt, ...data }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `folio-${data.account?.username || "account"}-activity.json`;
    a.click();
    URL.revokeObjectURL(url);
    await onPatchSettings({ lastDataExportAt: exportedAt });
    setDownloadNotice(true);
    setTimeout(() => setDownloadNotice(false), 3000);
  };

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString(locale, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch {
      return iso.slice(0, 10);
    }
  };

  const renderBackHeader = (title: string) => (
    <>
      {/* Mobile single-layer fixed header overriding SettingsShell's outer header */}
      <div className="lg:hidden fixed top-0 left-0 right-0 z-30 bg-[var(--ig-primary-bg)] border-b border-[var(--ig-separator)] safe-pt">
        <div className="h-[44px] px-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSubView(null)}
            aria-label={t.more.back}
            className="w-8 h-8 -ml-1.5 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60 cursor-pointer"
          >
            <SettingsBackChevronIcon size={24} />
          </button>
          <span className="text-[16px] font-semibold leading-[20px] truncate max-w-[70%] text-[var(--ig-primary-text)]">
            {title}
          </span>
          <span className="w-8" aria-hidden="true" />
        </div>
      </div>

      {/* Desktop inline back header */}
      <div className="hidden lg:flex items-center gap-3 mb-6">
        <button
          type="button"
          onClick={() => setSubView(null)}
          aria-label={t.more.back}
          className="p-1 -ml-1.5 rounded-full hover:bg-[var(--ig-hover-bg)] text-[var(--ig-primary-text)] cursor-pointer"
        >
          <SettingsBackChevronIcon size={22} />
        </button>
        <h2 className="text-[20px] font-bold leading-[24px]">{title}</h2>
      </div>
    </>
  );

  // Main Hub
  if (subView === null) {
    const rows: Array<{
      id: Exclude<ActivitySubView, null>;
      title: string;
      desc: string;
      badge?: string;
      icon: React.ReactNode;
    }> = [
      {
        id: "media",
        title: g.activityPhotosAndVideos,
        desc: g.activityPhotosAndVideosDesc,
        badge: data ? String(data.posts.length) : undefined,
        icon: <CreatePostGridIcon size={22} />,
      },
      {
        id: "interactions",
        title: g.activityInteractions,
        desc: g.activityInteractionsDesc,
        badge: data ? String(data.likes.length + data.comments.length) : undefined,
        icon: <HeartIcon size={22} />,
      },
      {
        id: "history",
        title: g.activityAccountHistory,
        desc: g.activityAccountHistoryDesc,
        icon: <SettingsAccountToolsIcon size={22} />,
      },
      {
        id: "download",
        title: g.activityDownloadInfo,
        desc: g.activityDownloadInfoDesc,
        icon: <SettingsArchiveIcon size={22} />,
      },
    ];

    return (
      <div className="w-full max-w-[610px] space-y-6">
        <h2 className="hidden lg:block text-[20px] font-bold leading-[25px]">{m.yourActivity}</h2>
        <div className="text-center px-4 py-3 space-y-2">
          <h3 className="text-[20px] font-bold leading-[25px]">{g.activityHeadline}</h3>
          <p className="text-[14px] leading-[19px] text-[var(--ig-secondary-text)]">
            {g.activitySubhead}
          </p>
        </div>

        <div className="rounded-[20px] border border-[var(--ig-separator)] overflow-hidden divide-y divide-[var(--ig-separator)]/40">
          {rows.map((row) => (
            <button
              key={row.id}
              type="button"
              onClick={() => setSubView(row.id)}
              className="flex items-center justify-between gap-4 w-full px-5 py-4 text-left hover:bg-[var(--ig-hover-bg)] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-4 min-w-0">
                <span className="shrink-0 text-[var(--ig-primary-text)]">{row.icon}</span>
                <div className="min-w-0">
                  <div className="text-[15px] font-medium text-[var(--ig-primary-text)]">
                    {row.title}
                  </div>
                  <div className="text-[13px] leading-[17px] text-[var(--ig-secondary-text)] mt-0.5">
                    {row.desc}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {row.badge && (
                  <span className="text-[13px] text-[var(--ig-secondary-text)]">{row.badge}</span>
                )}
                <SettingsRightChevronIcon size={16} className="text-[var(--ig-secondary-text)]" />
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Sub-view 1: Photos and Videos
  if (subView === "media") {
    return (
      <div className="w-full max-w-[610px]">
        {renderBackHeader(g.activityPhotosAndVideos)}
        {loading ? (
          <div className="grid grid-cols-3 gap-1">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="aspect-square ig-skeleton" />
            ))}
          </div>
        ) : !data || data.posts.length === 0 ? (
          <div className="py-16 text-center text-[14px] text-[var(--ig-secondary-text)]">
            {g.activityNoItems}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1.5">
            {data.posts.map((p) => (
              <div
                key={p.id}
                className="group relative aspect-square bg-[var(--ig-secondary-bg)] overflow-hidden rounded-[4px]"
              >
                <Link href={`/p/${p.id}`} className="block w-full h-full">
                  {p.mediaType === "VIDEO" && !p.thumbnailUrl.endsWith(".jpg") && !p.thumbnailUrl.endsWith(".png") && !p.thumbnailUrl.endsWith(".webp") ? (
                    <video src={p.thumbnailUrl} muted className="w-full h-full object-cover" />
                  ) : (
                    <img
                      src={p.thumbnailUrl}
                      alt={p.caption || ""}
                      className="w-full h-full object-cover"
                    />
                  )}
                </Link>
                <button
                  type="button"
                  onClick={() => setConfirmDelete({ type: "post", id: p.id })}
                  className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded bg-black/70 text-white text-[11px] font-medium opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity cursor-pointer"
                >
                  {t.feed.delete}
                </button>
              </div>
            ))}
          </div>
        )}
        <ConfirmDialog
          open={confirmDelete?.type === "post"}
          title={t.confirmDialogs.deletePostTitle}
          description={t.confirmDialogs.deletePostDesc}
          confirmLabel={t.feed.delete}
          cancelLabel={t.feed.cancel}
          destructive
          onConfirm={() => {
            if (confirmDelete?.type === "post") {
              handleDeletePost(confirmDelete.id);
            }
            setConfirmDelete(null);
          }}
          onCancel={() => setConfirmDelete(null)}
        />
      </div>
    );
  }

  // Sub-view 2: Interactions (Likes + Comments)
  if (subView === "interactions") {
    return (
      <div className="w-full max-w-[610px]">
        {renderBackHeader(g.activityInteractions)}
        <div className="grid grid-cols-2 border-b border-[var(--ig-separator)] mb-5">
          {(["likes", "comments"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setInteractionTab(tab)}
              className={`h-[42px] text-[14px] font-semibold border-b-2 transition-colors cursor-pointer ${
                interactionTab === tab
                  ? "border-[var(--ig-primary-text)] text-[var(--ig-primary-text)]"
                  : "border-transparent text-[var(--ig-secondary-text)]"
              }`}
            >
              {tab === "likes"
                ? `${g.activityLikesTab} (${data?.likes.length ?? 0})`
                : `${g.activityCommentsTab} (${data?.comments.length ?? 0})`}
            </button>
          ))}
        </div>

        {interactionTab === "likes" ? (
          !data || data.likes.length === 0 ? (
            <div className="py-16 text-center text-[14px] text-[var(--ig-secondary-text)]">
              {g.activityNoItems}
            </div>
          ) : (
            <div className="space-y-2">
              {data.likes.map((like) => (
                <div
                  key={like.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-[14px] border border-[var(--ig-separator)]"
                >
                  <Link href={`/p/${like.postId}`} className="flex items-center gap-3 min-w-0 flex-1">
                    <img
                      src={like.thumbnailUrl}
                      alt=""
                      className="w-12 h-12 rounded-[8px] object-cover shrink-0 bg-[var(--ig-secondary-bg)]"
                    />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold truncate">@{like.authorUsername}</div>
                      <div className="text-[12px] text-[var(--ig-secondary-text)] truncate">
                        {like.caption || formatDate(like.createdAt)}
                      </div>
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleUnlike(like.postId)}
                    className="px-3.5 h-[32px] rounded-[8px] bg-[var(--ig-secondary-button)] hover:bg-[var(--ig-secondary-button-hover)] text-[13px] font-semibold shrink-0 cursor-pointer"
                  >
                    {g.activityUnlike}
                  </button>
                </div>
              ))}
            </div>
          )
        ) : !data || data.comments.length === 0 ? (
          <div className="py-16 text-center text-[14px] text-[var(--ig-secondary-text)]">
            {g.activityNoItems}
          </div>
        ) : (
          <div className="space-y-2">
            {data.comments.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-3 p-3 rounded-[14px] border border-[var(--ig-separator)]"
              >
                <Link href={`/p/${c.postId}`} className="flex items-center gap-3 min-w-0 flex-1">
                  <img
                    src={c.thumbnailUrl}
                    alt=""
                    className="w-12 h-12 rounded-[8px] object-cover shrink-0 bg-[var(--ig-secondary-bg)]"
                  />
                  <div className="min-w-0">
                    <div className="text-[14px] text-[var(--ig-primary-text)] truncate">{c.content}</div>
                    <div className="text-[12px] text-[var(--ig-secondary-text)]">
                      @{c.postAuthorUsername} · {formatDate(c.createdAt)}
                    </div>
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={() => setConfirmDelete({ type: "comment", id: c.id })}
                  className="px-3.5 h-[32px] rounded-[8px] bg-[var(--ig-secondary-button)] hover:bg-[var(--ig-secondary-button-hover)] text-[13px] font-semibold text-[var(--ig-destructive)] shrink-0 cursor-pointer"
                >
                  {t.feed.delete}
                </button>
              </div>
            ))}
          </div>
        )}
        <ConfirmDialog
          open={confirmDelete?.type === "comment"}
          title={t.commentActions.deleteTitle}
          description={t.commentActions.deleteDesc}
          confirmLabel={t.feed.delete}
          cancelLabel={t.feed.cancel}
          destructive
          onConfirm={() => {
            if (confirmDelete?.type === "comment") {
              handleDeleteComment(confirmDelete.id);
            }
            setConfirmDelete(null);
          }}
          onCancel={() => setConfirmDelete(null)}
        />
      </div>
    );
  }

  // Sub-view 3: Account History
  if (subView === "history") {
    const ah = t.accountHistory;
    const joinedDateStr = data?.account ? formatDate(data.account.createdAt) : "";
    const joinedRelStr = data?.account
      ? (() => {
          const diffDays = Math.max(
            0,
            Math.floor((Date.now() - new Date(data.account.createdAt).getTime()) / 86400000)
          );
          if (diffDays === 0) return ah.today;
          if (diffDays < 7) return fmt(ah.daysAgo, { n: diffDays });
          if (diffDays < 30) return fmt(ah.weeksAgo, { n: Math.floor(diffDays / 7) });
          if (diffDays < 365) return fmt(ah.monthsAgo, { n: Math.floor(diffDays / 30) });
          return fmt(ah.yearsAgo, { n: Math.floor(diffDays / 365) });
        })()
      : "";
    const timelineItems = data?.account
      ? [
          ...(user?.bio
            ? [
                {
                  id: "bio",
                  icon: "pencil" as const,
                  title: ah.bioTitle,
                  descPrefix: ah.bioPrefix,
                  highlight: user.bio,
                  descSuffix: "",
                  date: joinedRelStr,
                  href: "/accounts/edit",
                },
              ]
            : []),
          {
            id: "username",
            icon: "at" as const,
            title: ah.usernameTitle,
            descPrefix: ah.usernamePrefix,
            highlight: data.account.username,
            descSuffix: ah.usernameSuffix,
            date: joinedRelStr,
            href: "/accounts/edit",
          },
          ...(user?.fullName
            ? [
                {
                  id: "name",
                  icon: "user" as const,
                  title: ah.nameTitle,
                  descPrefix: ah.namePrefix,
                  highlight: user.fullName,
                  descSuffix: "",
                  date: joinedRelStr,
                  href: "/accounts/edit",
                },
              ]
            : []),
          {
            id: "privacy",
            icon: "lock" as const,
            title: t.settings.menu.accountPrivacy,
            descPrefix: ah.privacyPrefix,
            highlight: data.account.isPrivate
              ? t.settings.privacyPage.privateAccount
              : t.settings.generic.everyone,
            descSuffix: "",
            date: joinedRelStr,
            href: "/accounts/privacy",
          },
          {
            id: "created",
            icon: "info" as const,
            title: ah.createdTitle,
            descPrefix: ah.createdPrefix,
            highlight: joinedDateStr,
            descSuffix: ah.createdSuffix,
            date: joinedRelStr,
            href: null as string | null,
          },
        ]
      : [];

    const orderedTimeline =
      historySort === "desc" ? timelineItems : [...timelineItems].reverse();

    const renderHistoryIcon = (kind: "pencil" | "at" | "user" | "lock" | "info") => {
      if (kind === "pencil") {
        return (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
          </svg>
        );
      }
      if (kind === "at") {
        return (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="4" />
            <path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94" />
          </svg>
        );
      }
      if (kind === "user") {
        return (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="10" r="3" />
            <path d="M7 18.5c1.2-2 3-3 5-3s3.8 1 5 3" />
          </svg>
        );
      }
      if (kind === "lock") {
        return (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="4" y="11" width="16" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
        );
      }
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
      );
    };

    return (
      <div className="w-full max-w-[610px] pb-6">
        {renderBackHeader(g.activityAccountHistory)}

        {/* Sort & Filter Bar */}
        <div className="flex items-center justify-between py-3 border-b border-[var(--ig-separator)]">
          <span className="text-[15px] font-bold text-[var(--ig-primary-text)]">
            {historySort === "desc" ? ah.newestToOldest : ah.oldestToNewest}
          </span>
          <button
            type="button"
            onClick={() => setHistorySort((s) => (s === "desc" ? "asc" : "desc"))}
            className="text-[14px] font-semibold text-[var(--ig-link-text)] hover:opacity-75 transition-opacity"
          >
            {ah.sortAndFilter}
          </button>
        </div>

        {/* Centered About Section */}
        <div className="py-6 px-4 text-center border-b border-[var(--ig-separator)]">
          <h3 className="text-[20px] font-bold text-[var(--ig-primary-text)] tracking-[-0.01em]">
            {ah.aboutTitle}
          </h3>
          <p className="mt-1.5 text-[13px] text-[var(--ig-secondary-text)]">
            {ah.aboutSubtitle}
          </p>
        </div>

        {/* Timeline List */}
        {orderedTimeline.length > 0 && (
          <div className="py-4">
            <div className="text-[13px] font-bold text-[var(--ig-primary-text)] mb-2.5">
              {ah.timelineTitle}
            </div>
            <div className="space-y-1">
              {orderedTimeline.map((item) => {
                const rowContent = (
                  <>
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-10 h-10 rounded-full bg-[var(--ig-secondary-bg)]/80 flex items-center justify-center text-[var(--ig-primary-text)] shrink-0">
                        {renderHistoryIcon(item.icon)}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold text-[var(--ig-primary-text)] leading-[19px]">
                          {item.title}
                        </div>
                        <div className="text-[13px] text-[var(--ig-secondary-text)] leading-[18px] break-words mt-0.5">
                          {item.descPrefix}
                          <span className="font-semibold text-[var(--ig-primary-text)]">
                            {item.highlight}
                          </span>
                          {item.descSuffix}
                        </div>
                        <div className="text-[12px] text-[var(--ig-secondary-text)] mt-0.5">
                          {item.date}
                        </div>
                      </div>
                    </div>
                    {item.href && (
                      <SettingsRightChevronIcon
                        size={15}
                        className="text-[var(--ig-secondary-text)] shrink-0"
                      />
                    )}
                  </>
                );

                return item.href ? (
                  <Link
                    key={item.id}
                    href={item.href}
                    className="flex items-center justify-between gap-3 px-2.5 py-2.5 -mx-2.5 rounded-[12px] hover:bg-[var(--ig-hover-bg)] transition-colors"
                  >
                    {rowContent}
                  </Link>
                ) : (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-2.5 py-2.5 -mx-2.5 rounded-[12px]"
                  >
                    {rowContent}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Recent Searches Card */}
        <div className="mt-2 rounded-[16px] border border-[var(--ig-separator)] bg-[var(--ig-elevated-bg)]/35 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="text-[14px] font-semibold">{g.activityRecentSearches}</div>
            {data && data.searches.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmDelete({ type: "clearSearches" })}
                className="text-[13px] font-semibold text-[var(--ig-link-text)] hover:opacity-75 cursor-pointer"
              >
                {t.explore.clearAll}
              </button>
            )}
          </div>
          {!data || data.searches.length === 0 ? (
            <div className="py-3 text-[13px] text-[var(--ig-secondary-text)]">
              {t.explore.noRecentSearches}
            </div>
          ) : (
            <div className="space-y-0.5">
              {data.searches.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between py-2 px-2 -mx-2 rounded-[10px] hover:bg-[var(--ig-hover-bg)] transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <SearchIcon size={15} className="text-[var(--ig-secondary-text)] shrink-0" />
                    <span className="text-[14px] truncate">{s.query}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleClearSearch(s.id)}
                    className="text-xs text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)] px-2 cursor-pointer"
                    aria-label={t.feed.delete}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        <ConfirmDialog
          open={confirmDelete?.type === "clearSearches"}
          title={t.confirmDialogs.clearSearchesTitle}
          description={t.confirmDialogs.clearSearchesDesc}
          confirmLabel={t.explore.clearAll}
          cancelLabel={t.feed.cancel}
          destructive
          onConfirm={() => {
            handleClearSearch();
            setConfirmDelete(null);
          }}
          onCancel={() => setConfirmDelete(null)}
        />
      </div>
    );
  }

  // Sub-view 4: Download Your Information
  return (
    <div className="w-full max-w-[610px] space-y-5">
      {renderBackHeader(g.activityDownloadInfo)}
      <div className="rounded-[20px] border border-[var(--ig-separator)] p-6 space-y-4">
        <p className="text-[14px] leading-[20px] text-[var(--ig-secondary-text)]">
          {g.activityDownloadInfoDesc}
        </p>
        {lastDataExportAt && (
          <p className="text-[12px] text-[var(--ig-secondary-text)]">
            {formatDate(lastDataExportAt)}
          </p>
        )}
        <button
          type="button"
          onClick={handleDownloadJson}
          className="px-6 h-[42px] rounded-[10px] bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-white text-[14px] font-semibold cursor-pointer"
        >
          {g.activityDownloadBtn}
        </button>
        {downloadNotice && (
          <p className="text-[13px] text-emerald-500 font-medium">{g.activityDownloadedNotice}</p>
        )}
      </div>
    </div>
  );
}
