"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { fmt } from "@/i18n";
import { UserAvatar } from "@/components/common/UserAvatar";
import { RichCaption } from "@/components/common/RichCaption";
import { VerifiedBadgeIcon } from "@/components/icons/InstagramIcons";
import { SettingsBackChevronIcon } from "@/components/icons/SettingsIcons";
import { formatRelativeTime } from "@/lib/format";
import {
  filterNotifications,
  groupAndAggregateNotifications,
  type AggregatedNotification,
  type NotifFilter,
  type NotifTimeBucket,
} from "@/lib/notifications-grouping";
import type { NotificationDTO, UserSummary } from "@/types/instagram";

interface SuggestionUser extends UserSummary {
  mutualUsernames?: string[];
  isRequested?: boolean;
}

/**
 * Official 2026 Mobile Notifications Page (/notifications)
 * - 44px top header: `<` back chevron + centered `通知`
 * - 7-pill horizontal filter bar (All / Following / Likes / Comments / Follows / Tags / Verified)
 * - 5-tier time buckets (Today / Yesterday / This Week / This Month / Earlier) + aggregated likes
 * - Suggested for you section
 */
export default function NotificationsPage() {
  const router = useRouter();
  const { user, authLoading, setUnreadNotifications, openPostModal, t, locale } = useApp();
  const [notifications, setNotifications] = useState<NotificationDTO[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionUser[]>([]);
  const [followRequests, setFollowRequests] = useState<
    Array<{ id: string; requester: UserSummary }>
  >([]);
  const [pendingTags, setPendingTags] = useState<
    Array<{
      id: string;
      postId: string;
      role: "TAG" | "COLLABORATOR";
      createdAt: string;
      author: UserSummary;
      thumbnailUrl: string | null;
    }>
  >([]);
  const [requestedUsers, setRequestedUsers] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<NotifFilter>("all");
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    let hadCache = false;
    try {
      const raw = window.sessionStorage.getItem("folio-notif-cache");
      if (raw) {
        const cached = JSON.parse(raw) as { notifications?: NotificationDTO[] };
        if (Array.isArray(cached.notifications)) {
          setNotifications(cached.notifications);
          setLoading(false);
          hadCache = true;
        }
      }
    } catch {
      // ignore storage errors
    }
    if (!hadCache) setLoading(true);
    try {
      const [notifRes, sugRes, reqRes, tagRes] = await Promise.all([
        fetch("/api/notifications", { cache: "no-store" }),
        fetch("/api/users/suggestions", { cache: "no-store" }),
        fetch("/api/users/follow-requests", { cache: "no-store" }),
        fetch("/api/tags/pending", { cache: "no-store" }),
      ]);
      if (notifRes.ok) {
        const data = await notifRes.json();
        const nextList = data.notifications || [];
        setNotifications(nextList);
        try {
          window.sessionStorage.setItem(
            "folio-notif-cache",
            JSON.stringify({ notifications: nextList.slice(0, 40) })
          );
        } catch {
          // ignore
        }
        fetch("/api/notifications", { method: "POST" }).catch(() => { });
        setUnreadNotifications(0);
      }
      if (sugRes.ok) {
        const sData = await sugRes.json();
        setSuggestions(sData.suggestions || []);
      }
      if (reqRes.ok) {
        const rData = await reqRes.json();
        setFollowRequests(rData.requests || []);
      }
      if (tagRes.ok) {
        const tData = await tagRes.json();
        setPendingTags(tData.pending || []);
      }
    } finally {
      setLoading(false);
    }
  }, [setUnreadNotifications]);

  const handleFollowRequest = async (id: string, action: "accept" | "reject") => {
    setFollowRequests((prev) => prev.filter((r) => r.id !== id));
    await fetch(`/api/users/follow-requests/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    }).catch(() => { });
  };

  const handlePendingTag = async (
    id: string,
    postId: string,
    role: "TAG" | "COLLABORATOR",
    action: "approve" | "reject"
  ) => {
    setPendingTags((prev) => prev.filter((item) => item.id !== id));
    await fetch(`/api/posts/${encodeURIComponent(postId)}/tags`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, role }),
    }).catch(() => { });
  };

  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/login");
      return;
    }
    if (user) {
      loadData();
    }
  }, [user, authLoading, loadData, router]);

  const toggleFollow = async (username: string) => {
    const res = await fetch(`/api/users/${encodeURIComponent(username)}/follow`, {
      method: "POST",
    });
    if (!res.ok) return;
    const data = await res.json();
    const nextFollowing = Boolean(data.isFollowing);
    const nextRequested = Boolean(data.isRequested);
    setRequestedUsers((prev) => ({ ...prev, [username]: nextRequested }));
    setSuggestions((prev) =>
      prev.map((s) =>
        s.username === username
          ? { ...s, isFollowing: nextFollowing, isRequested: nextRequested }
          : s
      )
    );
    setNotifications((prev) =>
      prev.map((n) =>
        n.actor.username === username
          ? { ...n, actor: { ...n.actor, isFollowing: nextFollowing } }
          : n
      )
    );
  };

  const cleanCommentPreview = (raw?: string | null) =>
    (raw || "").replace(/^\[\[reply:[a-zA-Z0-9._-]+\]\]\s*/, "").trim();

  const describeNotification = (n: NotificationDTO) => {
    switch (n.type) {
      case "LIKE":
        return t.notifications.likedPost;
      case "COMMENT":
        return fmt(t.notifications.commented, {
          content: cleanCommentPreview(n.comment?.content),
        });
      case "REPLY":
        return fmt(t.notifications.replied, {
          content: cleanCommentPreview(n.comment?.content),
        });
      case "COMMENT_LIKE":
        return t.notifications.likedComment;
      case "FOLLOW":
        return t.notifications.followedYou;
      case "STORY_LIKE":
        return t.notifications.likedStory;
      default:
        return t.notifications.interacted;
    }
  };

  const getBucketTitle = (bucket: NotifTimeBucket): string => {
    switch (bucket) {
      case "today":
        return t.notifications.today;
      case "yesterday":
        return t.notifications.yesterday;
      case "thisWeek":
        return t.notifications.thisWeek;
      case "thisMonth":
        return t.notifications.thisMonth;
      default:
        return t.notifications.earlier;
    }
  };

  const getSuggestionSubtitle = (s: SuggestionUser) => {
    const mutuals = s.mutualUsernames || [];
    if (mutuals.length === 1) {
      return fmt(t.rightSidebar.followedByOne, { name: mutuals[0] });
    }
    if (mutuals.length > 1) {
      return fmt(t.rightSidebar.followedByMany, {
        name: mutuals[0],
        count: mutuals.length - 1,
      });
    }
    return t.rightSidebar.suggestedSubtitle;
  };

  const sections = useMemo(() => {
    const filtered = filterNotifications(notifications, filter);
    return groupAndAggregateNotifications(filtered);
  }, [notifications, filter]);

  if (!user) return null;

  const filterPills: { key: NotifFilter; label: string }[] = [
    { key: "all", label: t.notifications.filterAll },
    { key: "following", label: t.notifications.filterFollowing },
    { key: "likes", label: t.notifications.filterLikes },
    { key: "comments", label: t.notifications.filterComments },
    { key: "follows", label: t.notifications.filterFollows },
    { key: "tags", label: t.notifications.filterTags },
    { key: "verified", label: t.notifications.filterVerified },
  ];

  const renderNotifRow = (entry: AggregatedNotification) => {
    const n = entry.primary;
    const first = entry.actors[0];
    const second = entry.actors[1];
    const isAggregated = entry.count >= 2 && Boolean(second);

    const canJumpToPost = Boolean(n.post?.id);
    const jumpToTarget = () => {
      if (!n.post?.id) return;
      openPostModal(n.post.id, { highlightCommentId: n.comment?.id ?? null });
    };

    return (
      <div
        key={entry.key}
        onClick={(e) => {
          if (!canJumpToPost) return;
          if ((e.target as HTMLElement | null)?.closest("a, button")) return;
          jumpToTarget();
        }}
        className={`flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[var(--ig-hover-bg)] ${canJumpToPost ? "cursor-pointer active:bg-[var(--ig-hover-bg)]" : ""
          } ${!entry.isRead ? "bg-[var(--ig-primary-button)]/5" : ""}`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {isAggregated && second ? (
            <Link
              href={`/${encodeURIComponent(first.username)}`}
              className="relative w-11 h-11 shrink-0"
            >
              <div className="absolute top-0 left-0 w-8 h-8 rounded-full overflow-hidden">
                <UserAvatar src={second.avatarUrl} alt={second.username} size={32} />
              </div>
              <div className="absolute bottom-0 right-0 w-8 h-8 rounded-full overflow-hidden ring-2 ring-[var(--ig-primary-bg)]">
                <UserAvatar src={first.avatarUrl} alt={first.username} size={32} />
              </div>
            </Link>
          ) : (
            <Link href={`/${encodeURIComponent(first.username)}`} className="shrink-0">
              <UserAvatar src={first.avatarUrl} alt={first.username} size={44} />
            </Link>
          )}

          <div className="text-[14px] leading-[18px] min-w-0 break-words">
            <Link
              href={`/${encodeURIComponent(first.username)}`}
              className="font-semibold hover:underline inline-flex items-center gap-1 align-baseline"
            >
              <span>{first.username}</span>
              {first.isVerified && <VerifiedBadgeIcon size={12} />}
            </Link>
            {entry.count === 2 && second ? (
              <>
                <span className="mx-1">{t.notifications.andSingle}</span>
                <Link
                  href={`/${encodeURIComponent(second.username)}`}
                  className="font-semibold hover:underline inline-flex items-center gap-1 mr-1 align-baseline"
                >
                  <span>{second.username}</span>
                  {second.isVerified && <VerifiedBadgeIcon size={12} />}
                </Link>
              </>
            ) : entry.count >= 3 && second ? (
              <>
                <span>、</span>
                <Link
                  href={`/${encodeURIComponent(second.username)}`}
                  className="font-semibold hover:underline inline-flex items-center gap-1 align-baseline"
                >
                  <span>{second.username}</span>
                  {second.isVerified && <VerifiedBadgeIcon size={12} />}
                </Link>
                <span className="mx-1">
                  {fmt(t.notifications.andOthers, { count: entry.count - 2 })}
                </span>
              </>
            ) : (
              <span> </span>
            )}
            <span>
              <RichCaption text={describeNotification(n)} />
            </span>
            <span className="text-[var(--ig-secondary-text)] ml-1.5 text-[12.5px] whitespace-nowrap inline-block">
              {formatRelativeTime(entry.latestCreatedAt, locale)}
            </span>
          </div>
        </div>

        {n.type === "FOLLOW" ? (
          (() => {
            const isReq =
              requestedUsers[n.actor.username] ??
              Boolean((n.actor as { isRequested?: boolean }).isRequested);
            return (
              <button
                type="button"
                onClick={() => toggleFollow(n.actor.username)}
                className={`h-[32px] px-4 rounded-[8px] text-[14px] font-semibold shrink-0 transition-colors ${n.actor.isFollowing || isReq
                    ? "bg-[var(--ig-secondary-bg)] text-[var(--ig-primary-text)]"
                    : "bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-white"
                  }`}
              >
                {n.actor.isFollowing
                  ? t.feed.following
                  : isReq
                    ? t.auth.requested
                    : t.feed.follow}
              </button>
            );
          })()
        ) : n.post?.thumbnailUrl ? (
          <button
            type="button"
            onClick={jumpToTarget}
            className="w-11 h-11 rounded-[6px] overflow-hidden shrink-0 bg-[var(--ig-secondary-bg)]"
          >
            <img
              src={n.post.thumbnailUrl}
              alt=""
              className="w-full h-full object-cover"
            />
          </button>
        ) : null}
      </div>
    );
  };

  return (
    <div className="w-full max-w-[600px] mx-auto pb-8">
      {/* Official 44px Top Header: < | centered 通知 */}
      <header className="sticky top-0 z-20 ios-liquid-glass-header border-b border-[var(--ig-separator)]/35">
        <div className="h-[44px] px-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => router.back()}
            aria-label={t.more.back}
            className="w-8 h-8 -ml-1.5 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
          >
            <SettingsBackChevronIcon size={24} />
          </button>
          <h1 className="text-[16px] font-semibold text-[var(--ig-primary-text)]">
            {t.notifications.title}
          </h1>
          <span className="w-8" />
        </div>

        {/* Horizontal Filter Pills */}
        <div className="px-4 pb-2.5 pt-1 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {filterPills.map((pill) => {
            const active = filter === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => setFilter(pill.key)}
                className={`h-[32px] px-3.5 rounded-full text-[13px] font-semibold shrink-0 transition-colors ${active
                    ? "bg-[var(--ig-primary-text)] text-[var(--ig-primary-bg)]"
                    : "bg-[var(--ig-secondary-bg)] text-[var(--ig-primary-text)] hover:bg-[var(--ig-highlight-hover)]"
                  }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </header>

      {loading ? (
        <div className="px-4 py-4 space-y-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full ig-skeleton shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="w-36 h-3 rounded ig-skeleton" />
                <div className="w-48 h-3 rounded ig-skeleton" />
              </div>
              <div className="w-11 h-11 rounded-[6px] ig-skeleton shrink-0" />
            </div>
          ))}
        </div>
      ) : (
        <div className="pt-2 space-y-4">
          {pendingTags.length > 0 && (
            <section className="border-b border-[var(--ig-separator)]/60 pb-3">
              <h2 className="px-4 py-2 text-[15px] font-bold">
                {locale.startsWith("zh")
                  ? `标记与协作审批 (${pendingTags.length})`
                  : `Tag & Collab Requests (${pendingTags.length})`}
              </h2>
              {pendingTags.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <UserAvatar
                      src={item.author.avatarUrl}
                      alt={item.author.username}
                      size={40}
                    />
                    <div className="min-w-0 text-[13px] leading-[17px]">
                      <span className="font-semibold">{item.author.username}</span>{" "}
                      <span className="text-[var(--ig-secondary-text)]">
                        {item.role === "COLLABORATOR"
                          ? locale.startsWith("zh")
                            ? "邀请你成为协作者"
                            : "invited you to collaborate"
                          : locale.startsWith("zh")
                            ? "在帖子中标记了你"
                            : "tagged you in a post"}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        void handlePendingTag(item.id, item.postId, item.role, "approve")
                      }
                      className="h-[30px] px-3 rounded-[8px] bg-[var(--ig-primary-button)] text-white text-[12px] font-semibold"
                    >
                      {locale.startsWith("zh") ? "批准" : "Approve"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handlePendingTag(item.id, item.postId, item.role, "reject")
                      }
                      className="h-[30px] px-2.5 rounded-[8px] bg-[var(--ig-secondary-bg)] text-[var(--ig-primary-text)] text-[12px] font-semibold"
                    >
                      {t.feed.cancel}
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}
          {followRequests.length > 0 && (
            <section>
              <h2 className="px-4 py-2 text-[16px] font-bold">
                {t.auth.followRequests} ({followRequests.length})
              </h2>
              <div className="divide-y divide-[var(--ig-separator)]/40">
                {followRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <Link
                      href={`/${encodeURIComponent(req.requester.username)}`}
                      className="flex items-center gap-3 min-w-0 flex-1"
                    >
                      <UserAvatar
                        src={req.requester.avatarUrl}
                        alt={req.requester.username}
                        size={44}
                      />
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold truncate">
                          {req.requester.username}
                        </div>
                        <div className="text-[13px] text-[var(--ig-secondary-text)] truncate">
                          {req.requester.fullName}
                        </div>
                      </div>
                    </Link>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleFollowRequest(req.id, "accept")}
                        className="px-3.5 py-1.5 rounded-[8px] bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-white text-[13px] font-semibold"
                      >
                        {t.auth.confirmRequest}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFollowRequest(req.id, "reject")}
                        className="px-3.5 py-1.5 rounded-[8px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-[var(--ig-primary-text)] text-[13px] font-semibold"
                      >
                        {t.auth.rejectRequest}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {sections.map((section) => (
            <section key={section.bucket}>
              <h2 className="px-4 py-2 text-[16px] font-bold">
                {getBucketTitle(section.bucket)}
              </h2>
              <div>{section.items.map(renderNotifRow)}</div>
            </section>
          ))}

          {sections.length === 0 && (
            <div className="flex flex-col items-center justify-center py-10 px-6 text-center">
              <p className="font-semibold text-[15px] mb-1">{t.notifications.emptyTitle}</p>
              <p className="text-[14px] text-[var(--ig-secondary-text)]">
                {t.notifications.emptyDesc}
              </p>
            </div>
          )}

          {/* Official "为你推荐" Section */}
          {suggestions.length > 0 && (
            <section>
              <h2 className="px-4 py-2 text-[16px] font-bold">
                {t.rightSidebar.suggestedForYou}
              </h2>
              <div className="space-y-1">
                {suggestions.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <Link
                      href={`/${encodeURIComponent(s.username)}`}
                      className="flex items-center gap-3 min-w-0 flex-1"
                    >
                      <UserAvatar src={s.avatarUrl} alt={s.username} size={44} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 text-[15px] font-semibold leading-[20px] truncate">
                          <span className="truncate">{s.username}</span>
                          {s.isVerified && <VerifiedBadgeIcon size={13} className="shrink-0" />}
                        </div>
                        <div className="text-[14px] text-[var(--ig-secondary-text)] leading-[20px] truncate">
                          {s.fullName}
                        </div>
                        <div className="text-[12px] text-[var(--ig-secondary-text)] leading-[18px] truncate">
                          {getSuggestionSubtitle(s)}
                        </div>
                      </div>
                    </Link>

                    <button
                      type="button"
                      onClick={() => toggleFollow(s.username)}
                      className={`h-[32px] px-5 rounded-[8px] text-[14px] font-semibold shrink-0 transition-colors ${s.isFollowing || (requestedUsers[s.username] ?? s.isRequested)
                          ? "bg-[var(--ig-secondary-bg)] text-[var(--ig-primary-text)]"
                          : "bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-white"
                        }`}
                    >
                      {s.isFollowing
                        ? t.feed.following
                        : (requestedUsers[s.username] ?? s.isRequested)
                          ? t.auth.requested
                          : t.feed.follow}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
