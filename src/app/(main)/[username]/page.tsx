"use client";

import React, { useState, useEffect, useCallback, useRef, Suspense } from "react";
import Link from "next/link";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { usePullToRefresh } from "@/hooks/useMobileGestures";
import { fmt } from "@/i18n";
import { UserAvatar } from "@/components/common/UserAvatar";
import { AccountSwitcherModal } from "@/components/common/AccountSwitcherModal";
import { NoteComposerModal } from "@/components/direct/NoteComposerModal";
import { NotFoundView } from "@/components/common/NotFoundView";
import { SettingsFooter } from "@/components/settings/SettingsFooter";
import { IgSwitch } from "@/components/settings/IgSwitch";
import {
  ScheduleDateTimePicker,
  formatLocalDateTimeValue,
} from "@/components/create/ScheduleDateTimePicker";
import { StoryViewer } from "@/components/stories/StoryViewer";
import { useModalEffect } from "@/hooks/useModalEffect";
import {
  VerifiedBadgeIcon,
  SettingsGearIcon,
  CreateIcon,
  MoreMenuIcon,
  EllipsisIcon,
  GridIcon,
  ReelsIcon,
  BookmarkIcon,
  TaggedIcon,
  HeartIcon,
  CommentIcon,
  CarouselIcon,
  ThreadsIcon,
  AddPersonIcon,
  ChevronDownIcon,
  CloseIcon,
  SearchIcon,
} from "@/components/icons/InstagramIcons";
import { SettingsBackChevronIcon } from "@/components/icons/SettingsIcons";
import { formatCount } from "@/lib/format";
import { CreateHighlightModal, HighlightViewerModal } from "@/components/profile/HighlightModals";
import { ShareProfileModal } from "@/components/profile/ShareProfileModal";
import { ReportModal } from "@/components/common/ReportModal";
import type { PostDTO, UserSummary, UserNoteDTO, StoryGroupDTO, HighlightDTO } from "@/types/instagram";

function getSafeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /^(javascript|data|vbscript|file):/i.test(trimmed)) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

interface ProfileData {
  id: string;
  username: string;
  fullName: string;
  bio: string | null;
  website: string | null;
  avatarUrl: string;
  isVerified: boolean;
  isPrivate: boolean;
  isSelf: boolean;
  isFollowing: boolean;
  isRequested?: boolean;
  hasActiveStory: boolean;
  hasUnreadStory: boolean;
  postCount: number;
  followerCount: number;
  followingCount: number;
  mutualFollowers?: { username: string; avatarUrl: string }[];
  activeNote?: UserNoteDTO | null;
}

function ProfileContent() {
  const params = useParams<{ username: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, isIOS, openPostModal, openCreateModal, feedVersion, t, locale } = useApp();

  const username = decodeURIComponent(params.username || "");
  const initialTab = searchParams.get("tab") === "saved" ? "saved" : "posts";

  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [posts, setPosts] = useState<PostDTO[]>([]);
  const [reels, setReels] = useState<PostDTO[]>([]);
  const [saved, setSaved] = useState<PostDTO[]>([]);
  const [tagged, setTagged] = useState<PostDTO[]>([]);
  const [scheduled, setScheduled] = useState<PostDTO[]>([]);
  const [drafts, setDrafts] = useState<PostDTO[]>([]);
  const [scheduledBusyId, setScheduledBusyId] = useState<string | null>(null);
  const [pendingSheetOpen, setPendingSheetOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = sessionStorage.getItem("ig-profile-pending-sheet");
      if (saved === username) {
        setPendingSheetOpen(true);
      }
    } catch {
      // ignore
    }
  }, [username]);

  const setPendingSheetOpenPersisted = (open: boolean) => {
    setPendingSheetOpen(open);
    try {
      if (open) sessionStorage.setItem("ig-profile-pending-sheet", username);
      else sessionStorage.removeItem("ig-profile-pending-sheet");
    } catch {
      // ignore
    }
  };
  const [pendingFilter, setPendingFilter] = useState<"all" | "scheduled" | "draft">("all");
  const [confirmDeletePending, setConfirmDeletePending] = useState<PostDTO | null>(null);
  const [pendingInfoTipOpen, setPendingInfoTipOpen] = useState(false);
  const pendingInfoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [editingPendingPost, setEditingPendingPost] = useState<PostDTO | null>(null);
  const [editPendingCaption, setEditPendingCaption] = useState("");
  const [editPendingLocation, setEditPendingLocation] = useState("");
  const [editPendingLocFocused, setEditPendingLocFocused] = useState(false);
  const [editPendingLocSearching, setEditPendingLocSearching] = useState(false);
  const [editPendingLocResults, setEditPendingLocResults] = useState<
    Array<{ id: string; name: string; subtitle: string; fullLabel: string }>
  >([]);
  const editPendingLocTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [editPendingScheduled, setEditPendingScheduled] = useState(false);
  const [editPendingAtLocal, setEditPendingAtLocal] = useState("");
  const [editPendingSaving, setEditPendingSaving] = useState(false);
  const [editPendingError, setEditPendingError] = useState("");

  const startEditingPending = (post: PostDTO) => {
    setEditingPendingPost(post);
    setEditPendingCaption(post.caption || "");
    setEditPendingLocation(post.location || "");
    setEditPendingLocFocused(false);
    setEditPendingLocResults([]);
    const isSched = post.status === "SCHEDULED" && Boolean(post.scheduledAt);
    setEditPendingScheduled(isSched);
    setEditPendingAtLocal(
      isSched && post.scheduledAt
        ? formatLocalDateTimeValue(new Date(post.scheduledAt))
        : formatLocalDateTimeValue(new Date(Date.now() + 10 * 60_000))
    );
    setEditPendingError("");
  };

  useEffect(() => {
    if (!editingPendingPost || !editPendingLocFocused) return;
    if (editPendingLocTimerRef.current) clearTimeout(editPendingLocTimerRef.current);
    editPendingLocTimerRef.current = setTimeout(() => {
      setEditPendingLocSearching(true);
      fetch(`/api/locations/search?q=${encodeURIComponent(editPendingLocation.trim())}`)
        .then((r) => (r.ok ? r.json() : { places: [] }))
        .then((d) => setEditPendingLocResults(Array.isArray(d.places) ? d.places : []))
        .catch(() => setEditPendingLocResults([]))
        .finally(() => setEditPendingLocSearching(false));
    }, 220);
    return () => {
      if (editPendingLocTimerRef.current) clearTimeout(editPendingLocTimerRef.current);
    };
  }, [editingPendingPost, editPendingLocFocused, editPendingLocation]);
  const [shareProfileOpen, setShareProfileOpen] = useState(false);
  const [tab, setTab] = useState<"posts" | "reels" | "saved" | "tagged">(initialTab);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [connType, setConnType] = useState<null | "followers" | "following">(null);
  const [connUsers, setConnUsers] = useState<Array<UserSummary & { isRequested?: boolean }>>([]);
  const [connQuery, setConnQuery] = useState("");
  const [connLoading, setConnLoading] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [myNote, setMyNote] = useState<UserNoteDTO | null>(null);
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [viewingPeerNote, setViewingPeerNote] = useState<UserNoteDTO | null>(null);
  const [storyGroups, setStoryGroups] = useState<StoryGroupDTO[] | null>(null);
  const [highlights, setHighlights] = useState<HighlightDTO[]>([]);
  const [createHighlightOpen, setCreateHighlightOpen] = useState(false);
  const [activeHighlight, setActiveHighlight] = useState<HighlightDTO | null>(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [profileReportOpen, setProfileReportOpen] = useState(false);
  const [profileToast, setProfileToast] = useState<string | null>(null);
  const [collections, setCollections] = useState<
    Array<{ name: string; count: number; covers: string[]; postIds: string[]; isDefault: boolean }>
  >([]);
  const [activeCollectionName, setActiveCollectionName] = useState<string | null>(null);
  const [newCollectionName, setNewCollectionName] = useState("");
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [showNewCollectionForm, setShowNewCollectionForm] = useState(false);

  const loadCollections = async () => {
    try {
      const res = await fetch("/api/collections", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setCollections(data.collections || []);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (tab === "saved" && profile?.isSelf) {
      void loadCollections();
    } else {
      setActiveCollectionName(null);
    }
  }, [tab, profile?.isSelf]);

  const flashProfileToast = (msg: string) => {
    setProfileToast(msg);
    setTimeout(() => setProfileToast((cur) => (cur === msg ? null : cur)), 2000);
  };

  const handleBlockProfileUser = async () => {
    if (!profile) return;
    if (!user) {
      router.push("/login");
      return;
    }
    const res = await fetch("/api/users/blocked", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: profile.id }),
    });
    setProfileMenuOpen(false);
    if (res.ok) {
      flashProfileToast(t.feed.userBlocked);
    }
  };

  useEffect(() => {
    if (!username) return;
    let cancelled = false;
    fetch(`/api/users/${encodeURIComponent(username)}/highlights`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { highlights: [] }))
      .then((d) => {
        if (!cancelled) setHighlights(Array.isArray(d.highlights) ? d.highlights : []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [username, feedVersion]);

  useModalEffect(Boolean(connType), () => setConnType(null));

  const openProfileStory = async () => {
    if (!profile?.hasActiveStory) return;
    try {
      const res = await fetch("/api/stories", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const matched = ((data.groups || []) as StoryGroupDTO[]).filter(
        (g) => g.user.id === profile.id
      );
      if (matched.length > 0) {
        setStoryGroups(matched);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!user) {
      setMyNote(null);
      return;
    }
    fetch("/api/notes", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setMyNote(d.myNote || null);
      });
  }, [user]);

  const loadProfile = useCallback(
    async (silent = false) => {
      if (!username) return;
      if (!silent) setLoading(true);
      setNotFound(false);
      try {
        const res = await fetch(`/api/users/${encodeURIComponent(username)}`, {
          cache: "no-store",
        });
        if (res.status === 404) {
          setNotFound(true);
          return;
        }
        if (res.ok) {
          const data = await res.json();
          setProfile(data.profile);
          setPosts(data.posts || []);
          setReels(data.reels || []);
          setSaved(data.saved || []);
          setTagged(data.tagged || []);
          setScheduled(Array.isArray(data.scheduled) ? data.scheduled : []);
          setDrafts(Array.isArray(data.drafts) ? data.drafts : []);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [username]
  );

  useEffect(() => {
    void loadProfile(false);
  }, [loadProfile, feedVersion, user?.id]);

  // Auto-refresh profile right when the earliest scheduled post becomes due
  useEffect(() => {
    if (!profile?.isSelf || scheduled.length === 0) return;
    const dueTimes = scheduled
      .map((p) => (p.scheduledAt ? new Date(p.scheduledAt).getTime() : NaN))
      .filter((ms) => Number.isFinite(ms));
    if (dueTimes.length === 0) return;
    const nextMs = Math.min(...dueTimes);
    const delayMs = nextMs - Date.now() + 800;
    if (delayMs > 24 * 60 * 60 * 1000) return;
    const timer = window.setTimeout(() => {
      void loadProfile(true);
    }, Math.max(1000, delayMs));
    return () => window.clearTimeout(timer);
  }, [profile?.isSelf, scheduled, loadProfile]);

  const { pullDistance, refreshing, pullHandlers } = usePullToRefresh(async () => {
    await Promise.all([
      loadProfile(true),
      user
        ? fetch("/api/notes", { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
              if (d) setMyNote(d.myNote || null);
            })
            .catch(() => {})
        : Promise.resolve(),
    ]);
  });

  useEffect(() => {
    const qTab = searchParams.get("tab");
    if (qTab === "saved" || qTab === "reels" || qTab === "tagged" || qTab === "posts") {
      setTab(qTab);
    }
  }, [searchParams]);

  const toggleFollow = async () => {
    if (!user) {
      router.push("/login");
      return;
    }
    if (!profile) return;
    if (profile.isPrivate && !profile.isFollowing) {
      setProfile({
        ...profile,
        isRequested: !profile.isRequested,
      });
    } else {
      const next = !profile.isFollowing;
      setProfile({
        ...profile,
        isFollowing: next,
        isRequested: false,
        followerCount: Math.max(0, profile.followerCount + (next ? 1 : -1)),
      });
    }
    const res = await fetch(
      `/api/users/${encodeURIComponent(profile.username)}/follow`,
      { method: "POST" }
    );
    if (res.ok) {
      const data = await res.json();
      setProfile((p) =>
        p
          ? {
              ...p,
              isFollowing: data.isFollowing,
              isRequested: Boolean(data.isRequested),
              followerCount: data.followerCount,
            }
          : null
      );
      fetch(`/api/users/${encodeURIComponent(profile.username)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((fresh) => {
          if (fresh?.profile) setProfile(fresh.profile);
        })
        .catch(() => {});
    }
  };

  const handleReplyPeerNote = async (
    peerUserId: string,
    replyText: string,
    noteText?: string
  ) => {
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetUserId: peerUserId }),
    });
    if (!res.ok) return;
    const { conversationId } = await res.json();
    const content = noteText ? `「${noteText}」\n${replyText}` : replyText;
    await fetch(`/api/conversations/${conversationId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content, messageType: "TEXT" }),
    });
    router.push(`/direct/inbox?conv=${conversationId}`);
  };

  const openMessage = async () => {
    if (!user) {
      router.push("/login");
      return;
    }
    if (!profile) return;
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetUserId: profile.id }),
    });
    if (res.ok) {
      const { conversationId } = await res.json();
      router.push(`/direct/inbox?conv=${conversationId}`);
    }
  };

  const openConnections = async (type: "followers" | "following") => {
    if (!profile) return;
    setConnType(type);
    setConnQuery("");
    setConnLoading(true);
    try {
      const res = await fetch(
        `/api/users/${encodeURIComponent(profile.username)}/connections?type=${type}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = await res.json();
        setConnUsers(data.users || []);
      }
    } finally {
      setConnLoading(false);
    }
  };

  const toggleConnFollow = async (targetUsername: string) => {
    if (!user) {
      router.push("/login");
      return;
    }
    const res = await fetch(`/api/users/${encodeURIComponent(targetUsername)}/follow`, {
      method: "POST",
    });
    if (!res.ok) return;
    const data = await res.json();
    setConnUsers((prev) =>
      prev.map((u) =>
        u.username === targetUsername
          ? {
              ...u,
              isFollowing: Boolean(data.isFollowing),
              isRequested: Boolean(data.isRequested),
            }
          : u
      )
    );
  };

  if (loading) {
    return (
      <div className="max-w-[1060px] mx-auto px-4 md:px-5 py-6 md:py-10">
        <div className="max-w-[680px] mx-auto flex items-center gap-5 md:gap-10 mb-8 md:mb-10">
          <div className="w-20 h-20 md:w-[150px] md:h-[150px] rounded-full ig-skeleton shrink-0" />
          <div className="flex-1 min-w-0 space-y-3 md:space-y-4">
            <div className="w-full max-w-[192px] h-5 md:h-6 rounded ig-skeleton" />
            <div className="w-full max-w-[256px] h-4 rounded ig-skeleton" />
            <div className="w-full max-w-[320px] h-4 rounded ig-skeleton" />
          </div>
        </div>
        <div className="grid grid-cols-3 lg:grid-cols-4 gap-[2px] rounded-t-[12px] overflow-hidden">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="aspect-[3/4] ig-skeleton" />
          ))}
        </div>
      </div>
    );
  }

  if (notFound || !profile) {
    return <NotFoundView />;
  }

  const activeItems =
    tab === "posts"
      ? posts
      : tab === "reels"
      ? reels
      : tab === "saved"
      ? saved
      : tagged;

  return (
    <div
      {...pullHandlers}
      className="max-w-[1440px] mx-auto px-0 md:px-6 pt-0 md:pt-8 pb-8 md:pb-24"
    >
      {/* Official 44px Mobile Profile Top Bar */}
      <div className="md:hidden sticky top-0 z-20 ios-liquid-glass-header safe-pt border-b border-[var(--ig-separator)]/35">
        <div className="h-[44px] px-4 flex items-center justify-between">
        {profile.isSelf ? (
          <>
            <button
              type="button"
              onClick={() => setSwitcherOpen(true)}
              className="flex items-center gap-1 font-bold text-[20px] leading-[28px] flex-1 min-w-0 mr-2 outline-none active:opacity-65"
            >
              <span className="truncate leading-[28px] py-0.5 pl-1 -ml-1">{profile.username}</span>
              <ChevronDownIcon size={13} className="shrink-0" />
            </button>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => openCreateModal("post")}
                aria-label={t.nav.create}
                className="w-8 h-8 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
              >
                <CreateIcon size={24} />
              </button>
              <Link
                href="/accounts/settings"
                aria-label={t.more.settings}
                className="w-8 h-8 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
              >
                <MoreMenuIcon size={24} />
              </Link>
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => router.back()}
              aria-label={t.more.back}
              className="w-8 h-8 -ml-1.5 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
            >
              <SettingsBackChevronIcon size={24} />
            </button>
            <div className="flex items-center gap-1 font-semibold text-[16px] leading-[22px] max-w-[65%] min-w-0">
              <span className="truncate leading-[22px]">{profile.username}</span>
            </div>
            <button
              type="button"
              onClick={() => setProfileMenuOpen(true)}
              aria-label={t.feed.more}
              className="w-8 h-8 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
            >
              <EllipsisIcon size={22} />
            </button>
          </>
        )}
        </div>
      </div>

      {/* Official Compact Mobile Profile Info Header (< md) */}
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
      <header className="md:hidden px-4 pt-2.5 pb-3">
        <div className="flex items-center gap-4 sm:gap-5 mb-2.5">
          <div className="relative shrink-0 pt-2.5">
            {profile.isSelf ? (
              <button
                type="button"
                onClick={() => {
                  setViewingPeerNote(null);
                  setNoteModalOpen(true);
                }}
                className={`absolute -top-1.5 left-1/2 -translate-x-1/2 max-w-[96px] bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)] text-[11px] px-2.5 py-0.5 rounded-[12px] shadow-md overflow-visible z-10 cursor-pointer hover:scale-105 transition-transform ${
                  myNote ? "text-[var(--ig-primary-text)] font-medium" : "text-[var(--ig-secondary-text)]"
                }`}
              >
                <span className="block truncate">
                  {myNote ? myNote.text : t.profile.noteBubble}
                </span>
                <span className="absolute -bottom-1 left-3.5 w-2 h-2 rounded-full bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)]" />
                <span className="absolute -bottom-2 left-5 w-1.5 h-1.5 rounded-full bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)]" />
              </button>
            ) : profile.activeNote ? (
              <button
                type="button"
                onClick={() => {
                  setViewingPeerNote(profile.activeNote || null);
                  setNoteModalOpen(true);
                }}
                className="absolute -top-1.5 left-1/2 -translate-x-1/2 max-w-[104px] bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)] text-[11px] text-[var(--ig-primary-text)] font-medium px-2.5 py-0.5 rounded-[12px] shadow-md overflow-visible z-10 cursor-pointer hover:scale-105 transition-transform"
              >
                <span className="block truncate">{profile.activeNote.text}</span>
                <span className="absolute -bottom-1 left-3.5 w-2 h-2 rounded-full bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)]" />
                <span className="absolute -bottom-2 left-5 w-1.5 h-1.5 rounded-full bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)]" />
              </button>
            ) : null}
            <div
              className={`rounded-full p-[2px] ${
                (profile.isSelf && myNote?.audience === "close_friends") ||
                (!profile.isSelf && profile.activeNote?.audience === "close_friends")
                  ? "ring-2 ring-emerald-500"
                  : ""
              }`}
            >
              <UserAvatar
                src={profile.avatarUrl}
                alt={profile.username}
                size={76}
                hasStory={profile.hasActiveStory}
                hasUnreadStory={profile.hasUnreadStory}
                onClick={profile.hasActiveStory ? openProfileStory : undefined}
              />
            </div>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 text-[14px] font-semibold mb-2 truncate">
              <span className="truncate">{profile.username}</span>
              {profile.isVerified && <VerifiedBadgeIcon size={14} className="shrink-0" />}
              {!profile.isSelf && (
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen(true)}
                  aria-label={t.feed.more}
                  className="p-0.5 ml-0.5 text-[var(--ig-primary-text)] active:opacity-60 shrink-0"
                >
                  <EllipsisIcon size={18} />
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 text-left">
              <div>
                <div className="text-[14px] font-bold leading-[18px]">
                  {formatCount(profile.postCount, locale)}
                </div>
                <div className="text-[13px] text-[var(--ig-primary-text)] leading-[17px]">
                  {t.profile.posts}
                </div>
              </div>
              <button
                type="button"
                onClick={() => openConnections("followers")}
                className="text-left active:opacity-70"
              >
                <div className="text-[14px] font-bold leading-[18px]">
                  {formatCount(profile.followerCount, locale)}
                </div>
                <div className="text-[13px] text-[var(--ig-primary-text)] leading-[17px]">
                  {t.profile.followers}
                </div>
              </button>
              <button
                type="button"
                onClick={() => openConnections("following")}
                className="text-left active:opacity-70"
              >
                <div className="text-[14px] font-bold leading-[18px]">
                  {formatCount(profile.followingCount, locale)}
                </div>
                <div className="text-[13px] text-[var(--ig-primary-text)] leading-[17px]">
                  {t.profile.followingCount}
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Name, Bio & Links */}
        <div className="text-[13px] leading-[18px] space-y-0.5 mb-3">
          <div className="font-semibold text-[14px]">{profile.fullName}</div>
          {profile.bio && (
            <p className="whitespace-pre-line break-words">{profile.bio}</p>
          )}
          {(() => {
            const safeUrl = getSafeExternalUrl(profile.website);
            return safeUrl ? (
              <div className="pt-0.5">
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[var(--ig-link-text)] hover:underline"
                >
                  {profile.website!.replace(/^https?:\/\//i, "")}
                </a>
              </div>
            ) : null;
          })()}
          {!profile.isSelf &&
            profile.mutualFollowers &&
            profile.mutualFollowers.length > 0 && (
              <div className="flex items-center gap-2 pt-1.5 text-[13px] leading-[17px] text-[var(--ig-secondary-text)]">
                <span className="flex items-center -space-x-1.5 shrink-0">
                  {profile.mutualFollowers.slice(0, 3).map((mf, idx) => (
                    <img
                      key={idx}
                      src={mf.avatarUrl}
                      alt={mf.username}
                      className="w-[22px] h-[22px] rounded-full object-cover ring-2 ring-[var(--ig-primary-bg)]"
                    />
                  ))}
                </span>
                <span className="truncate">
                  {profile.mutualFollowers.length === 1
                    ? fmt(t.rightSidebar.followedByOne, {
                        name: profile.mutualFollowers[0].username,
                      })
                    : fmt(t.rightSidebar.followedByMany, {
                        name: profile.mutualFollowers[0].username,
                        count: profile.mutualFollowers.length - 1,
                      })}
                </span>
              </div>
            )}
        </div>

        {/* Official Mobile 32px Action Buttons */}
        <div className="flex items-center gap-2">
          {profile.isSelf ? (
            <>
              <Link
                href="/accounts/edit"
                className="flex-1 h-[32px] rounded-[8px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] flex items-center justify-center text-[14px] font-semibold"
              >
                {t.profile.editProfile}
              </Link>
              <button
                type="button"
                onClick={() => setShareProfileOpen(true)}
                className="flex-1 h-[32px] rounded-[8px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] flex items-center justify-center text-[14px] font-semibold"
              >
                {t.profile.shareProfile}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleFollow}
                className={`flex-1 h-[32px] rounded-[8px] flex items-center justify-center gap-1 text-[14px] font-semibold ${
                  profile.isFollowing || profile.isRequested
                    ? "bg-[var(--ig-secondary-bg)] text-[var(--ig-primary-text)]"
                    : "bg-[var(--ig-primary-button)] text-white"
                }`}
              >
                <span>
                  {profile.isFollowing
                    ? t.feed.following
                    : profile.isRequested
                      ? t.auth.requested
                      : t.feed.follow}
                </span>
                {profile.isFollowing && <ChevronDownIcon size={13} />}
              </button>
              <button
                type="button"
                onClick={openMessage}
                className="flex-1 h-[32px] rounded-[8px] bg-[var(--ig-secondary-bg)] flex items-center justify-center text-[14px] font-semibold"
              >
                {t.profile.message}
              </button>
              <button
                type="button"
                onClick={() => router.push("/explore")}
                aria-label={t.profile.recommended}
                className="w-[34px] h-[32px] rounded-[8px] bg-[var(--ig-secondary-bg)] flex items-center justify-center shrink-0"
              >
                <AddPersonIcon size={16} />
              </button>
            </>
          )}
        </div>

        {(profile.isSelf || highlights.length > 0) && (
          <div
            onWheel={(e) => {
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                e.currentTarget.scrollLeft += e.deltaY;
              }
            }}
            className="mt-4 flex items-center gap-4 overflow-x-auto no-scrollbar"
          >
            {highlights.map((hl) => (
              <button
                key={hl.id}
                type="button"
                onClick={() => setActiveHighlight(hl)}
                className="flex flex-col items-center gap-1.5 shrink-0 w-[66px] active:opacity-70"
              >
                <span className="w-[62px] h-[62px] rounded-full border border-[var(--ig-separator)] p-[3px] flex items-center justify-center">
                  <img
                    src={hl.coverUrl}
                    alt={hl.title}
                    className="w-full h-full rounded-full object-cover bg-[var(--ig-secondary-bg)]"
                  />
                </span>
                <span className="text-[12px] font-medium text-[var(--ig-primary-text)] truncate w-full text-center">
                  {hl.title}
                </span>
              </button>
            ))}
            {profile.isSelf && (
              <button
                type="button"
                onClick={() => setCreateHighlightOpen(true)}
                className="flex flex-col items-center gap-1.5 shrink-0 w-[66px] active:opacity-70"
              >
                <span className="w-[62px] h-[62px] rounded-full border border-[var(--ig-separator)] p-[3px] flex items-center justify-center">
                  <span className="w-full h-full rounded-full bg-[var(--ig-secondary-bg)]/60 flex items-center justify-center text-[var(--ig-secondary-text)] text-[28px] font-light leading-none">
                    +
                  </span>
                </span>
                <span className="text-[12px] font-medium text-[var(--ig-primary-text)] truncate w-full text-center">
                  {t.profile.newHighlight}
                </span>
              </button>
            )}
          </div>
        )}
      </header>

      {/* Desktop Profile Header (unchanged 2026 desktop fidelity) */}
      <header className="hidden md:block max-w-[680px] mx-auto mb-8">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6 sm:gap-11 mb-6">
          <div className="relative shrink-0 pt-3">
            {profile.isSelf ? (
              <button
                type="button"
                onClick={() => {
                  setViewingPeerNote(null);
                  setNoteModalOpen(true);
                }}
                className={`absolute -top-2 left-1/2 -translate-x-1/2 max-w-[144px] bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)] text-[12px] px-3 py-1.5 rounded-[14px] shadow-md overflow-visible z-10 cursor-pointer hover:scale-105 transition-transform ${
                  myNote ? "text-[var(--ig-primary-text)] font-medium" : "text-[var(--ig-secondary-text)]"
                }`}
              >
                <span className="block truncate">
                  {myNote ? myNote.text : t.profile.noteBubble}
                </span>
                <span className="absolute -bottom-1 left-4 w-2.5 h-2.5 rounded-full bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)]" />
                <span className="absolute -bottom-2.5 left-6 w-1.5 h-1.5 rounded-full bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)]" />
              </button>
            ) : profile.activeNote ? (
              <button
                type="button"
                onClick={() => {
                  setViewingPeerNote(profile.activeNote || null);
                  setNoteModalOpen(true);
                }}
                className="absolute -top-2 left-1/2 -translate-x-1/2 max-w-[144px] bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)] text-[12px] text-[var(--ig-primary-text)] font-medium px-3 py-1.5 rounded-[14px] shadow-md overflow-visible z-10 cursor-pointer hover:scale-105 transition-transform"
              >
                <span className="block truncate">{profile.activeNote.text}</span>
                <span className="absolute -bottom-1 left-4 w-2.5 h-2.5 rounded-full bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)]" />
                <span className="absolute -bottom-2.5 left-6 w-1.5 h-1.5 rounded-full bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)]" />
              </button>
            ) : null}
            <div
              className={`rounded-full p-[3px] ${
                (profile.isSelf && myNote?.audience === "close_friends") ||
                (!profile.isSelf && profile.activeNote?.audience === "close_friends")
                  ? "ring-2 ring-emerald-500"
                  : ""
              }`}
            >
              <UserAvatar
                src={profile.avatarUrl}
                alt={profile.username}
                size={150}
                hasStory={profile.hasActiveStory}
                hasUnreadStory={profile.hasUnreadStory}
                onClick={profile.hasActiveStory ? openProfileStory : undefined}
              />
            </div>
          </div>

          <div className="flex-1 min-w-0 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <h1 className="text-[25px] leading-[30px] font-bold tracking-tight flex items-center gap-1.5">
                <span>{profile.username}</span>
                {profile.isVerified && <VerifiedBadgeIcon size={18} />}
              </h1>
              {profile.isSelf ? (
                <Link
                  href="/accounts/edit"
                  className="p-1.5 hover:opacity-65"
                  aria-label={t.more.settings}
                >
                  <SettingsGearIcon size={24} />
                </Link>
              ) : (
                <button type="button" className="p-1.5 hover:opacity-65">
                  <EllipsisIcon size={24} />
                </button>
              )}
            </div>

            <div className="text-[15px] font-normal text-[var(--ig-primary-text)]">
              {profile.fullName}
            </div>

            <div className="flex items-center gap-5 text-[15px] pt-0.5">
              <div>
                <span className="font-semibold">
                  {formatCount(profile.postCount, locale)}
                </span>
                <span className="text-[var(--ig-secondary-text)] ml-1">
                  {t.profile.posts}
                </span>
              </div>
              <button
                type="button"
                onClick={() => openConnections("followers")}
                className="hover:opacity-75"
              >
                <span className="font-semibold">
                  {formatCount(profile.followerCount, locale)}
                </span>
                <span className="text-[var(--ig-secondary-text)] ml-1">
                  {t.profile.followers}
                </span>
              </button>
              <button
                type="button"
                onClick={() => openConnections("following")}
                className="hover:opacity-75"
              >
                <span className="font-semibold">
                  {formatCount(profile.followingCount, locale)}
                </span>
                <span className="text-[var(--ig-secondary-text)] ml-1">
                  {t.profile.followingCount}
                </span>
              </button>
            </div>

            <div className="text-[15px] leading-[20px] space-y-1.5 pt-1">
              {profile.bio && (
                <p className="whitespace-pre-line break-words">{profile.bio}</p>
              )}
              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                {(() => {
                  const safeUrl = getSafeExternalUrl(profile.website);
                  return safeUrl ? (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[var(--ig-link-text)] hover:underline"
                    >
                      {profile.website!.replace(/^https?:\/\//i, "")}
                    </a>
                  ) : null;
                })()}
                <a
                  href="https://www.threads.net"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-[13px] font-medium"
                >
                  <ThreadsIcon size={14} />
                  <span>{profile.username}</span>
                </a>
              </div>
              {!profile.isSelf &&
                profile.mutualFollowers &&
                profile.mutualFollowers.length > 0 && (
                  <div className="flex items-center gap-2 pt-1.5 text-[13px] leading-[16px] text-[var(--ig-secondary-text)]">
                    <span className="flex items-center -space-x-1.5 shrink-0">
                      {profile.mutualFollowers.slice(0, 3).map((mf, idx) => (
                        <img
                          key={idx}
                          src={mf.avatarUrl}
                          alt={mf.username}
                          className="w-[18px] h-[18px] rounded-full object-cover ring-2 ring-[var(--ig-primary-bg)]"
                        />
                      ))}
                    </span>
                    <span className="truncate">
                      {profile.mutualFollowers.length === 1
                        ? fmt(t.rightSidebar.followedByOne, {
                            name: profile.mutualFollowers[0].username,
                          })
                        : fmt(t.rightSidebar.followedByMany, {
                            name: profile.mutualFollowers[0].username,
                            count: profile.mutualFollowers.length - 1,
                          })}
                    </span>
                  </div>
                )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {profile.isSelf ? (
            <>
              <Link
                href="/accounts/edit"
                className="flex-1 h-[44px] rounded-[12px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] flex items-center justify-center text-[15px] font-semibold transition-colors"
              >
                {t.profile.editProfile}
              </Link>
              <button
                type="button"
                onClick={() => setShareProfileOpen(true)}
                className="flex-1 h-[44px] rounded-[12px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] flex items-center justify-center text-[15px] font-semibold transition-colors"
              >
                {t.profile.shareProfile}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleFollow}
                className={`flex-1 h-[44px] rounded-[12px] flex items-center justify-center gap-1.5 text-[15px] font-semibold transition-colors ${
                  profile.isFollowing || profile.isRequested
                    ? "bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-[var(--ig-primary-text)]"
                    : "bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-white"
                }`}
              >
                <span>
                  {profile.isFollowing
                    ? t.feed.following
                    : profile.isRequested
                      ? t.auth.requested
                      : t.feed.follow}
                </span>
                {profile.isFollowing && <ChevronDownIcon size={14} />}
              </button>
              <button
                type="button"
                onClick={openMessage}
                className="flex-1 h-[44px] rounded-[12px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] flex items-center justify-center text-[15px] font-semibold transition-colors"
              >
                {t.profile.message}
              </button>
              <button
                type="button"
                onClick={() => router.push("/explore")}
                aria-label={t.profile.recommended}
                className="w-[44px] h-[44px] rounded-[12px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] flex items-center justify-center shrink-0 transition-colors"
              >
                <AddPersonIcon size={18} />
              </button>
            </>
          )}
        </div>

        {(profile.isSelf || highlights.length > 0) && (
          <div
            onWheel={(e) => {
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                e.currentTarget.scrollLeft += e.deltaY;
              }
            }}
            className="mt-8 flex items-center gap-6 overflow-x-auto no-scrollbar"
          >
            {highlights.map((hl) => (
              <button
                key={hl.id}
                type="button"
                onClick={() => setActiveHighlight(hl)}
                className="flex flex-col items-center gap-2 shrink-0 w-[82px] hover:opacity-80 transition-opacity"
              >
                <span className="w-[77px] h-[77px] rounded-full border border-[var(--ig-separator)] p-[4px] flex items-center justify-center">
                  <img
                    src={hl.coverUrl}
                    alt={hl.title}
                    className="w-full h-full rounded-full object-cover bg-[var(--ig-secondary-bg)]"
                  />
                </span>
                <span className="text-[12px] font-semibold text-[var(--ig-primary-text)] truncate w-full text-center">
                  {hl.title}
                </span>
              </button>
            ))}
            {profile.isSelf && (
              <button
                type="button"
                onClick={() => setCreateHighlightOpen(true)}
                className="flex flex-col items-center gap-2 shrink-0 w-[82px] hover:opacity-80 transition-opacity"
              >
                <span className="w-[77px] h-[77px] rounded-full border border-[var(--ig-separator)] p-[4px] flex items-center justify-center">
                  <span className="w-full h-full rounded-full bg-[var(--ig-secondary-bg)]/50 flex items-center justify-center text-[var(--ig-secondary-text)] text-[36px] font-light leading-none">
                    +
                  </span>
                </span>
                <span className="text-[12px] font-semibold text-[var(--ig-primary-text)] truncate w-full text-center">
                  {t.profile.newHighlight}
                </span>
              </button>
            )}
          </div>
        )}
      </header>

      <div className="max-w-[1060px] mx-auto border-b border-[var(--ig-tablist-border)] flex items-center justify-around md:justify-center md:gap-28 mb-[1px] md:mb-[2px]">
        <button
          type="button"
          onClick={() => setTab("posts")}
          aria-label={t.profile.tabPosts}
          className={`w-[64px] h-[44px] flex items-center justify-center border-b-2 -mb-px transition-colors ${
            tab === "posts"
              ? "border-[var(--ig-tab-underline)] text-[var(--ig-primary-text)]"
              : "border-transparent text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
          }`}
        >
          <GridIcon size={24} />
        </button>

        <button
          type="button"
          onClick={() => setTab("reels")}
          aria-label={t.profile.tabReels}
          className={`w-[64px] h-[44px] flex items-center justify-center border-b-2 -mb-px transition-colors ${
            tab === "reels"
              ? "border-[var(--ig-tab-underline)] text-[var(--ig-primary-text)]"
              : "border-transparent text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
          }`}
        >
          <ReelsIcon size={24} active={tab === "reels"} />
        </button>

        {profile.isSelf && (
          <button
            type="button"
            onClick={() => setTab("saved")}
            aria-label={t.profile.tabSaved}
            className={`w-[64px] h-[44px] flex items-center justify-center border-b-2 -mb-px transition-colors ${
              tab === "saved"
                ? "border-[var(--ig-tab-underline)] text-[var(--ig-primary-text)]"
                : "border-transparent text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
            }`}
          >
            <BookmarkIcon size={24} active={tab === "saved"} />
          </button>
        )}

        <button
          type="button"
          onClick={() => setTab("tagged")}
          aria-label={t.profile.tabTagged}
          className={`w-[64px] h-[44px] flex items-center justify-center border-b-2 -mb-px transition-colors ${
            tab === "tagged"
              ? "border-[var(--ig-tab-underline)] text-[var(--ig-primary-text)]"
              : "border-transparent text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
          }`}
        >
          <TaggedIcon size={24} />
        </button>
      </div>

      <div className="max-w-[1060px] mx-auto">
        {tab === "saved" && profile.isSelf && !activeCollectionName ? (
          <div className="px-4 py-4 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 text-[12.5px] text-[var(--ig-secondary-text)]">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="opacity-75 shrink-0">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <span>{locale.startsWith("zh") ? "仅自己可见" : "Only you can see what you've saved"}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowNewCollectionForm((v) => !v)}
                className="inline-flex items-center gap-1 text-[13.5px] font-semibold text-[var(--ig-link-text)] hover:text-[var(--ig-link-hover)] active:opacity-70 transition-opacity shrink-0"
              >
                <span className="text-[16px] leading-none">{showNewCollectionForm ? "×" : "+"}</span>
                <span>
                  {showNewCollectionForm
                    ? t.feed.cancel
                    : locale.startsWith("zh")
                    ? "新建收藏夹"
                    : "New collection"}
                </span>
              </button>
            </div>

            {showNewCollectionForm && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const name = newCollectionName.trim();
                  if (!name || creatingCollection) return;
                  setCreatingCollection(true);
                  try {
                    const res = await fetch("/api/collections", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ name }),
                    });
                    if (res.ok) {
                      setNewCollectionName("");
                      setShowNewCollectionForm(false);
                      await loadCollections();
                      flashProfileToast(`已创建收藏夹「${name}」`);
                    }
                  } finally {
                    setCreatingCollection(false);
                  }
                }}
                className="flex items-center gap-2 p-2 rounded-[14px] bg-[var(--ig-secondary-bg)] border border-[var(--ig-separator)]/70"
              >
                <input
                  type="text"
                  autoFocus
                  maxLength={60}
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  placeholder={locale.startsWith("zh") ? "输入收藏夹名称..." : "Collection name..."}
                  className="flex-1 min-w-0 h-[36px] px-3 rounded-[10px] bg-[var(--ig-primary-bg)] text-[13.5px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none"
                />
                <button
                  type="submit"
                  disabled={!newCollectionName.trim() || creatingCollection}
                  className="h-[36px] px-4 rounded-[10px] bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-white text-[13px] font-semibold disabled:opacity-40 shrink-0 transition-colors"
                >
                  {locale.startsWith("zh") ? "创建" : "Create"}
                </button>
              </form>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 sm:gap-4">
              {collections.map((col) => {
                const hasCovers = col.covers.some(Boolean);
                return (
                  <div
                    key={col.name}
                    className="group relative rounded-[14px] overflow-hidden border border-[var(--ig-separator)]/80 bg-[var(--ig-primary-bg)] cursor-pointer hover:border-[var(--ig-secondary-text)]/50 transition-all active:scale-[0.99]"
                    onClick={() => setActiveCollectionName(col.name)}
                  >
                    {hasCovers ? (
                      <div className="aspect-square grid grid-cols-2 grid-rows-2 gap-[1.5px] bg-[var(--ig-primary-bg)]">
                        {[0, 1, 2, 3].map((i) => (
                          <div key={i} className="bg-[var(--ig-secondary-bg)] overflow-hidden">
                            {col.covers[i] && (
                              <img
                                src={col.covers[i]}
                                alt=""
                                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="aspect-square bg-[var(--ig-secondary-bg)]/80 flex flex-col items-center justify-center gap-2 text-[var(--ig-secondary-text)]">
                        <div className="w-12 h-12 rounded-full border border-[var(--ig-separator)] bg-[var(--ig-primary-bg)]/80 flex items-center justify-center">
                          <BookmarkIcon size={22} />
                        </div>
                      </div>
                    )}
                    <div className="px-3 py-2.5 flex items-center justify-between gap-2 bg-[var(--ig-primary-bg)] border-t border-[var(--ig-separator)]/50">
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold leading-[19px] text-[var(--ig-primary-text)] truncate">
                          {col.isDefault ? "所有帖子" : col.name}
                        </div>
                        <div className="text-[12px] text-[var(--ig-secondary-text)] mt-0.5">
                          {col.count} {locale.startsWith("zh") ? "篇帖子" : "posts"}
                        </div>
                      </div>
                      {!col.isDefault && (
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            const res = await fetch(
                              `/api/collections?name=${encodeURIComponent(col.name)}`,
                              { method: "DELETE" }
                            );
                            if (res.ok) {
                              await loadCollections();
                              flashProfileToast(`已删除收藏夹「${col.name}」`);
                            }
                          }}
                          className="px-2 py-1 rounded-[8px] text-[12px] font-medium text-[var(--ig-destructive)] hover:bg-[var(--ig-destructive)]/10 shrink-0 transition-colors"
                        >
                          {t.feed.delete}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
        <>
        {tab === "saved" && activeCollectionName && (
          <div className="h-[48px] px-4 grid grid-cols-[1fr_auto_1fr] items-center border-b border-[var(--ig-separator)]/60">
            <button
              type="button"
              onClick={() => setActiveCollectionName(null)}
              className="justify-self-start inline-flex items-center gap-1 text-[14px] font-semibold text-[var(--ig-primary-text)] hover:opacity-70 active:opacity-50 transition-opacity"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
              <span>{locale.startsWith("zh") ? "收藏夹" : "Saved"}</span>
            </button>
            <span className="text-[15px] font-bold text-[var(--ig-primary-text)] truncate max-w-[180px] text-center">
              {activeCollectionName === "All Posts" ? "所有帖子" : activeCollectionName}
            </span>
            <span />
          </div>
        )}
        {(() => {
          const gridPosts =
            tab === "saved" && activeCollectionName
              ? saved.filter((p) => {
                  const col = collections.find((c) => c.name === activeCollectionName);
                  return col ? col.postIds.includes(p.id) : true;
                })
              : activeItems;
          const visibleScheduled =
            profile.isSelf && (tab === "posts" || tab === "reels")
              ? tab === "reels"
                ? scheduled.filter((p) => p.type === "REEL")
                : scheduled
              : [];
          const visibleDrafts =
            profile.isSelf && (tab === "posts" || tab === "reels")
              ? tab === "reels"
                ? drafts.filter((p) => p.type === "REEL")
                : drafts
              : [];
          const pendingItems = [...visibleScheduled, ...visibleDrafts];
          const hasPendingTile = pendingItems.length > 0;

          if (gridPosts.length === 0 && !hasPendingTile) {
            return (
              <div className="py-14 md:py-20 px-6 text-center flex flex-col items-center">
                <div className="w-[62px] h-[62px] rounded-full border-[1.8px] border-[var(--ig-primary-text)]/80 flex items-center justify-center mb-4">
                  <svg
                    width="30"
                    height="30"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                    <circle cx="12" cy="13" r="4" />
                  </svg>
                </div>
                <p className="text-[22px] sm:text-[24px] font-bold mb-2">
                  {tab === "saved"
                    ? t.profile.emptySavedTitle
                    : tab === "reels"
                    ? t.profile.emptyReelsTitle
                    : tab === "tagged"
                    ? t.profile.emptyTaggedTitle
                    : t.profile.emptyPostsTitle}
                </p>
                <p className="text-[13px] text-[var(--ig-secondary-text)] max-w-[280px] leading-relaxed">
                  {tab === "saved"
                    ? t.profile.emptySavedDesc
                    : tab === "posts" && profile.isSelf
                    ? t.profile.emptySelfPostsDesc
                    : t.profile.emptyOtherDesc}
                </p>
                {tab === "posts" && profile.isSelf && (
                  <button
                    type="button"
                    onClick={() => openCreateModal("post")}
                    className="mt-4 text-[14px] font-semibold text-[var(--ig-link-text)] hover:opacity-75 transition-opacity"
                  >
                    {locale === "en" ? "Share your first photo" : "分享你的首张照片"}
                  </button>
                )}
              </div>
            );
          }

          const coverPost = pendingItems[0];
          const coverMedia = coverPost?.media[0];
          const coverThumb = coverMedia?.thumbnailUrl || coverMedia?.mediaUrl;
          const hasSched = visibleScheduled.length > 0;
          const hasDraft = visibleDrafts.length > 0;
          const folderTitle =
            hasSched && hasDraft
              ? locale === "zh-TW"
                ? "草稿與定時"
                : locale.startsWith("zh")
                ? "草稿与定时"
                : locale === "ja"
                ? "下書き・予約"
                : locale === "ko"
                ? "임시·예약"
                : "Drafts"
              : hasSched
              ? locale === "zh-TW"
                ? "定時發布"
                : locale.startsWith("zh")
                ? "定时发布"
                : locale === "ja"
                ? "予約投稿"
                : locale === "ko"
                ? "예약 게시물"
                : "Scheduled"
              : locale === "zh-TW"
              ? "草稿箱"
              : locale.startsWith("zh")
              ? "草稿箱"
              : locale === "ja"
              ? "下書き"
              : locale === "ko"
              ? "임시 저장"
              : "Drafts";

          return (
            <div className="grid grid-cols-3 gap-[2px] rounded-none md:rounded-t-[12px] overflow-hidden">
              {hasPendingTile && (
                <button
                  type="button"
                  onClick={() => {
                    setPendingFilter("all");
                    setPendingSheetOpenPersisted(true);
                  }}
                  className="group relative aspect-[3/4] overflow-hidden bg-[#18181b] block w-full text-left"
                >
                  {coverMedia?.mediaType === "VIDEO" && !coverMedia.thumbnailUrl ? (
                    <video
                      src={coverMedia.mediaUrl}
                      muted
                      className="w-full h-full object-cover scale-[1.03] group-hover:scale-[1.07] transition-transform duration-300"
                    />
                  ) : coverThumb ? (
                    <img
                      src={coverThumb}
                      alt=""
                      className="w-full h-full object-cover scale-[1.03] group-hover:scale-[1.07] transition-transform duration-300"
                    />
                  ) : null}
                  <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-black/40 to-black/55 group-hover:from-black/20 group-hover:via-black/35 group-hover:to-black/50 transition-colors" />
                  {/* Top-right private lock indicator (+ subtle count when > 1) */}
                  <span
                    className="absolute top-2 right-2 h-[22px] px-1.5 rounded-full bg-black/45 backdrop-blur-md flex items-center gap-1 text-white/90"
                    title={locale.startsWith("zh") ? "仅自己可见" : "Only visible to you"}
                  >
                    <svg width="10.5" height="10.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                    {pendingItems.length > 1 && (
                      <span className="text-[10.5px] font-semibold leading-none tabular-nums">
                        {pendingItems.length}
                      </span>
                    )}
                  </span>
                  {/* Center clean icon + single title */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-2 text-center text-white">
                    <span className="w-9 h-9 rounded-full bg-black/35 backdrop-blur-md border border-white/25 flex items-center justify-center shadow-sm">
                      {hasSched && !hasDraft ? (
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="10" />
                          <polyline points="12 6 12 12 16 14" />
                        </svg>
                      ) : (
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="4" y="4" width="13" height="13" rx="2" />
                          <path d="M9 20h9a2 2 0 0 0 2-2V9" />
                        </svg>
                      )}
                    </span>
                    <span className="text-[13px] font-semibold tracking-wide leading-tight drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)]">
                      {folderTitle}
                    </span>
                  </div>
                </button>
              )}
              {gridPosts.map((post) => {
                const m = post.media[0];
                const thumb = m?.thumbnailUrl || m?.mediaUrl;
                return (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => openPostModal(post.id)}
                    className="group relative aspect-[3/4] overflow-hidden bg-[var(--ig-secondary-bg)] block w-full"
                  >
                    {m?.mediaType === "VIDEO" && !m.thumbnailUrl ? (
                      <video src={m.mediaUrl} muted className="w-full h-full object-cover" />
                  ) : (
                    <img
                      src={thumb}
                      alt={post.caption || profile.username}
                      className="w-full h-full object-cover"
                      style={{ filter: m?.filterCss || undefined }}
                    />
                  )}

                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 text-white drop-shadow">
                    {post.isPinned && tab === "posts" && (
                      <span aria-label="Pinned" className="inline-flex">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M16 3a1 1 0 0 1 .707.293l4 4a1 1 0 0 1-.217 1.594l-3.09 1.545-.71 4.26a1 1 0 0 1-1.693.543L12.12 12.36l-5.414 5.414a1 1 0 0 1-1.414-1.414l5.414-5.414-2.875-2.875a1 1 0 0 1 .543-1.693l4.26-.71 1.545-3.09A1 1 0 0 1 16 3Z" />
                        </svg>
                      </span>
                    )}
                    {post.type === "REEL" ? (
                      <ReelsIcon size={20} active />
                    ) : post.media.length > 1 ? (
                      <CarouselIcon size={20} />
                    ) : null}
                  </div>

                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-6 text-white font-bold text-[15px]">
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
            })}
            </div>
          );
        })()}
        </>
        )}
      </div>

      {connType && (() => {
        const q = connQuery.trim().toLowerCase();
        const filteredConnUsers = q
          ? connUsers.filter(
              (u) =>
                u.username.toLowerCase().includes(q) ||
                u.fullName.toLowerCase().includes(q)
            )
          : connUsers;
        const connTitle =
          connType === "followers"
            ? t.profile.followersModal
            : t.profile.followingModal;

        const renderUserList = () =>
          connLoading ? (
            <div className="py-10 text-center text-sm text-[var(--ig-secondary-text)]">
              {t.feed.loading}
            </div>
          ) : filteredConnUsers.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--ig-secondary-text)]">
              {t.profile.noUsersYet}
            </div>
          ) : (
            filteredConnUsers.map((u) => (
              <div
                key={u.id}
                className="flex items-center justify-between gap-3 px-4 py-2 hover:bg-[var(--ig-hover-bg)] transition-colors"
              >
                <Link
                  href={`/${encodeURIComponent(u.username)}`}
                  onClick={() => setConnType(null)}
                  className="flex items-center gap-3 min-w-0 flex-1"
                >
                  <UserAvatar
                    src={u.avatarUrl}
                    alt={u.username}
                    size={44}
                    hasStory={u.hasActiveStory}
                    hasUnreadStory={u.hasUnreadStory}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 font-semibold text-[14px] leading-[20px] truncate">
                      <span className="truncate">{u.username}</span>
                      {u.isVerified && <VerifiedBadgeIcon size={13} className="shrink-0" />}
                    </div>
                    {u.fullName && (
                      <div className="text-[14px] leading-[20px] text-[var(--ig-secondary-text)] truncate">
                        {u.fullName}
                      </div>
                    )}
                  </div>
                </Link>

                {user && user.id !== u.id && (
                  <button
                    type="button"
                    onClick={() => toggleConnFollow(u.username)}
                    className={`min-w-[78px] h-[32px] px-4 rounded-[8px] text-[14px] font-semibold shrink-0 transition-colors ${
                      u.isFollowing || u.isRequested
                        ? "bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-[var(--ig-primary-text)]"
                        : "bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-white"
                    }`}
                  >
                    {u.isFollowing
                      ? t.feed.following
                      : u.isRequested
                      ? t.auth.requested
                      : t.feed.follow}
                  </button>
                )}
              </div>
            ))
          );

        return (
          <>
            {/* Official 2026 Mobile Full-Screen Connections Page (< md, full-bleed inset-0 so nothing peeks behind floating iOS glass nav) */}
            <div className="md:hidden fixed inset-0 z-[35] bg-[var(--ig-primary-bg)] text-[var(--ig-primary-text)] flex flex-col">
              {/* Official 44px Top Bar: `<` | centered `关注`/`粉丝` | empty right spacer */}
              <header className="ios-liquid-glass-header border-b border-[var(--ig-separator)]/35 shrink-0">
                <div className="h-[44px] px-4 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setConnType(null)}
                    aria-label={t.more.back}
                    className="w-8 h-8 -ml-1.5 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
                  >
                    <SettingsBackChevronIcon size={24} />
                  </button>
                  <h1 className="text-[16px] leading-[22px] font-semibold text-[var(--ig-primary-text)]">
                    {connTitle}
                  </h1>
                  <span className="w-8" aria-hidden="true" />
                </div>
              </header>

              {/* Official Search Input Bar */}
              <div className="px-4 pt-1 pb-2.5 shrink-0">
                <div className="h-[36px] rounded-[10px] bg-[var(--ig-secondary-bg)] px-3 flex items-center gap-2">
                  <SearchIcon
                    size={16}
                    className="text-[var(--ig-secondary-text)] shrink-0"
                  />
                  <input
                    type="text"
                    value={connQuery}
                    onChange={(e) => setConnQuery(e.target.value)}
                    placeholder={t.nav.search}
                    aria-label={t.nav.search}
                    className="w-full bg-transparent text-[15px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none"
                  />
                  {connQuery && (
                    <button
                      type="button"
                      onClick={() => setConnQuery("")}
                      aria-label={t.feed.cancel}
                      className="text-xs text-[var(--ig-secondary-text)] shrink-0"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable User List with bottom clearance for floating iOS glass nav or 49px web dock */}
              <div
                className={`flex-1 overflow-y-auto ${
                  isIOS ? "pb-[calc(92px+env(safe-area-inset-bottom,0px))]" : "pb-[58px]"
                }`}
              >
                {renderUserList()}
              </div>
            </div>

            {/* Official 2026 Desktop Centered Modal (md+) */}
            <div
              className="hidden md:flex fixed inset-0 z-50 bg-[var(--ig-overlay)] items-center justify-center p-4"
              onClick={() => setConnType(null)}
            >
              <div
                className="w-full max-w-[400px] rounded-[16px] bg-[var(--ig-menu-bg)] border border-[var(--ig-subtle-border)] overflow-hidden"
                style={{ boxShadow: "var(--ig-shadow)" }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between px-4 h-[44px] border-b border-[var(--ig-elevated-separator)]">
                  <span className="w-6" />
                  <h3 className="font-semibold text-[16px]">{connTitle}</h3>
                  <button
                    type="button"
                    onClick={() => setConnType(null)}
                    aria-label={t.feed.cancel}
                    className="w-6 h-6 flex items-center justify-center hover:opacity-70"
                  >
                    <CloseIcon size={18} />
                  </button>
                </div>

                <div className="px-4 py-2.5">
                  <div className="h-[34px] rounded-[8px] bg-[var(--ig-secondary-bg)] px-3 flex items-center gap-2">
                    <SearchIcon
                      size={14}
                      className="text-[var(--ig-secondary-text)] shrink-0"
                    />
                    <input
                      type="text"
                      value={connQuery}
                      onChange={(e) => setConnQuery(e.target.value)}
                      placeholder={t.nav.search}
                      aria-label={t.nav.search}
                      className="w-full bg-transparent text-[14px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none"
                    />
                  </div>
                </div>

                <div className="max-h-[360px] overflow-y-auto pb-2">
                  {renderUserList()}
                </div>
              </div>
            </div>
          </>
        );
      })()}
      <div className="hidden md:block mt-12">
        <SettingsFooter />
      </div>

      <AccountSwitcherModal
        open={switcherOpen}
        onClose={() => setSwitcherOpen(false)}
      />
      <NoteComposerModal
        open={noteModalOpen}
        existingNote={myNote}
        viewingPeerNote={viewingPeerNote}
        onClose={() => {
          setNoteModalOpen(false);
          setViewingPeerNote(null);
        }}
        onNoteUpdated={(note) => {
          setMyNote(note);
          if (profile.isSelf) {
            setProfile((p) => (p ? { ...p, activeNote: note } : null));
          }
        }}
        onReplyToPeerNote={handleReplyPeerNote}
      />
      {storyGroups && (
        <StoryViewer
          groups={storyGroups}
          initialGroupIndex={0}
          onClose={() => setStoryGroups(null)}
          onStoryUpdated={() => {
            setProfile((p) => (p ? { ...p, hasUnreadStory: false } : null));
          }}
        />
      )}
      <CreateHighlightModal
        open={createHighlightOpen}
        posts={posts}
        locale={locale}
        onClose={() => setCreateHighlightOpen(false)}
        onCreated={(hl) => setHighlights((prev) => [hl, ...prev])}
      />
      <HighlightViewerModal
        highlight={activeHighlight}
        isOwner={Boolean(profile.isSelf)}
        locale={locale}
        onClose={() => setActiveHighlight(null)}
        onDeleted={(id) => setHighlights((prev) => prev.filter((h) => h.id !== id))}
      />

      {/* Other User Profile Options Bottom Sheet */}
      {profileMenuOpen && !profile.isSelf && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 flex items-end md:items-center justify-center p-0 md:p-4"
          onClick={() => setProfileMenuOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full md:max-w-[360px] rounded-t-[20px] md:rounded-[16px] bg-[var(--ig-elevated-bg)] text-[var(--ig-primary-text)] overflow-hidden shadow-2xl safe-pb divide-y divide-[var(--ig-separator)]"
          >
            <div className="md:hidden flex justify-center pt-2.5 pb-1">
              <span className="w-10 h-1 rounded-full bg-[var(--ig-secondary-text)]/40" />
            </div>
            <button
              type="button"
              onClick={handleBlockProfileUser}
              className="w-full h-[50px] text-[15px] font-semibold text-[var(--ig-destructive)] hover:bg-[var(--ig-hover-bg)]"
            >
              {t.feed.blockUser}
            </button>
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                if (!user) {
                  router.push("/login");
                  return;
                }
                setProfileReportOpen(true);
              }}
              className="w-full h-[50px] text-[15px] font-semibold text-[var(--ig-destructive)] hover:bg-[var(--ig-hover-bg)]"
            >
              {t.feed.report}
            </button>
            <button
              type="button"
              onClick={() => {
                const url = `${window.location.origin}/${encodeURIComponent(profile.username)}`;
                navigator.clipboard?.writeText(url);
                setProfileMenuOpen(false);
                flashProfileToast(t.feed.profileLinkCopied);
              }}
              className="w-full h-[50px] text-[15px] hover:bg-[var(--ig-hover-bg)]"
            >
              {t.feed.copyProfileLink}
            </button>
            <button
              type="button"
              onClick={() => setProfileMenuOpen(false)}
              className="w-full h-[50px] text-[15px] text-[var(--ig-secondary-text)] hover:bg-[var(--ig-hover-bg)]"
            >
              {t.feed.cancel}
            </button>
          </div>
        </div>
      )}

      <ShareProfileModal
        open={shareProfileOpen}
        username={profile.username}
        fullName={profile.fullName}
        avatarUrl={profile.avatarUrl}
        onClose={() => setShareProfileOpen(false)}
      />

      <ReportModal
        open={profileReportOpen}
        targetType="USER"
        targetId={profile.id}
        targetUserId={profile.id}
        targetUsername={profile.username}
        onClose={() => setProfileReportOpen(false)}
        onReported={() => flashProfileToast(t.feed.reportedNotice)}
      />

      {pendingSheetOpen && profile.isSelf && (() => {
        const scopedScheduled =
          tab === "reels"
            ? scheduled.filter((p) => p.type === "REEL")
            : scheduled;
        const scopedDrafts =
          tab === "reels"
            ? drafts.filter((p) => p.type === "REEL")
            : drafts;
        const allPending = [...scopedScheduled, ...scopedDrafts];
        const filteredPending =
          pendingFilter === "scheduled"
            ? scopedScheduled
            : pendingFilter === "draft"
            ? scopedDrafts
            : allPending;
        const showTabs = scopedScheduled.length > 0 && scopedDrafts.length > 0;

        const privacyNoticeText =
          locale === "zh-TW"
            ? "僅自己可見，發布前不會對外展示"
            : locale.startsWith("zh")
            ? "仅自己可见，发布前不会对外展示"
            : locale === "ja"
            ? "自分のみ表示され、公開前は他のユーザーに表示されません"
            : locale === "ko"
            ? "나만 볼 수 있으며 게시 전까지 다른 사람에게 표시되지 않습니다"
            : "Only visible to you and hidden from others until published";

        const closePendingSheet = () => {
          setPendingSheetOpenPersisted(false);
          setEditingPendingPost(null);
          setPendingInfoTipOpen(false);
          setEditPendingError("");
        };

        const savePendingEdits = async (publishAfter = false) => {
          if (!editingPendingPost || editPendingSaving) return;
          setEditPendingError("");

          if (!publishAfter && editPendingScheduled) {
            const dt = editPendingAtLocal ? new Date(editPendingAtLocal) : null;
            if (!dt || !Number.isFinite(dt.getTime()) || dt.getTime() <= Date.now()) {
              setEditPendingError(
                locale === "zh-TW"
                  ? "請選擇晚於目前時間的定時發布時間"
                  : locale.startsWith("zh")
                  ? "请选择晚于当前时间的定时发布时间"
                  : locale === "ja"
                  ? "現在より後の予約日時を選択してください"
                  : locale === "ko"
                  ? "현재 시간 이후의 예약 시간을 선택하세요"
                  : "Please select a future date and time"
              );
              return;
            }
          }

          setEditPendingSaving(true);
          try {
            const patchRes = await fetch(`/api/posts/${editingPendingPost.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                caption: editPendingCaption,
                location: editPendingLocation,
                ...(publishAfter
                  ? {}
                  : editPendingScheduled
                  ? {
                      status: "SCHEDULED",
                      scheduledAt: new Date(editPendingAtLocal).toISOString(),
                    }
                  : {
                      status: "DRAFT",
                      scheduledAt: null,
                    }),
              }),
            });
            if (!patchRes.ok) {
              const errBody = await patchRes.json().catch(() => null);
              setEditPendingError(
                typeof errBody?.error === "string"
                  ? errBody.error
                  : locale.startsWith("zh")
                  ? "保存失败，请重试"
                  : "Failed to save"
              );
              return;
            }

            if (publishAfter) {
              const pubRes = await fetch(`/api/posts/${editingPendingPost.id}/publish`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({}),
              });
              if (pubRes.ok) {
                flashProfileToast(
                  locale.startsWith("zh") ? "已立即发布" : "Published now"
                );
                setEditingPendingPost(null);
                await loadProfile(true);
                if (allPending.length <= 1) {
                  closePendingSheet();
                }
              }
            } else {
              flashProfileToast(
                locale === "zh-TW"
                  ? "已儲存修改"
                  : locale.startsWith("zh")
                  ? "已保存修改"
                  : locale === "ja"
                  ? "変更を保存しました"
                  : locale === "ko"
                  ? "변경 사항이 저장되었습니다"
                  : "Changes saved"
              );
              setEditingPendingPost(null);
              await loadProfile(true);
            }
          } finally {
            setEditPendingSaving(false);
          }
        };

        return (
          <div
            className="fixed inset-0 z-[85] bg-black/60 backdrop-blur-[2px] flex items-end md:items-center justify-center p-0 md:p-4"
            onClick={closePendingSheet}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full md:max-w-[460px] max-h-[85dvh] rounded-t-[20px] md:rounded-[16px] bg-[var(--ig-elevated-bg)] border-t md:border border-[var(--ig-subtle-border)] flex flex-col overflow-hidden shadow-2xl ig-sheet-up md:ig-modal-in"
            >
              {/* Mobile drag handle */}
              <div className="md:hidden pt-2.5 pb-1 flex justify-center shrink-0">
                <span className="w-9 h-1 rounded-full bg-[var(--ig-secondary-text)]/35" />
              </div>

              {/* Header */}
              <div className="px-4 py-3 border-b border-[var(--ig-separator)] flex items-center justify-between gap-2 shrink-0">
                {editingPendingPost ? (
                  <div className="w-full grid grid-cols-[1fr_auto_1fr] items-center">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPendingPost(null);
                        setEditPendingError("");
                      }}
                      className="justify-self-start inline-flex items-center gap-0.5 text-[14px] font-medium text-[var(--ig-primary-text)] hover:opacity-70 transition-opacity"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="15 18 9 12 15 6" />
                      </svg>
                      <span>{t.more.back}</span>
                    </button>
                    <h3 className="text-[15.5px] font-bold text-[var(--ig-primary-text)] truncate text-center">
                      {editingPendingPost.status === "DRAFT"
                        ? locale === "zh-TW"
                          ? "編輯草稿"
                          : locale.startsWith("zh")
                          ? "编辑草稿"
                          : locale === "ja"
                          ? "下書きを編集"
                          : locale === "ko"
                          ? "임시 저장 편집"
                          : "Edit draft"
                        : locale === "zh-TW"
                        ? "編輯定時貼文"
                        : locale.startsWith("zh")
                        ? "编辑定时帖子"
                        : locale === "ja"
                        ? "予約投稿を編集"
                        : locale === "ko"
                        ? "예약 게시물 편집"
                        : "Edit scheduled"}
                    </h3>
                    <button
                      type="button"
                      onClick={closePendingSheet}
                      aria-label={t.feed.cancel}
                      className="justify-self-end w-8 h-8 rounded-full hover:bg-[var(--ig-hover-bg)] flex items-center justify-center text-[var(--ig-primary-text)]"
                    >
                      <CloseIcon size={18} />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="relative flex items-center gap-1.5 min-w-0">
                      <h3 className="text-[15.5px] font-bold text-[var(--ig-primary-text)] truncate">
                        {locale === "zh-TW"
                          ? `草稿與定時發布 (${allPending.length})`
                          : locale.startsWith("zh")
                          ? `草稿与定时发布 (${allPending.length})`
                          : locale === "ja"
                          ? `下書き・予約投稿 (${allPending.length})`
                          : locale === "ko"
                          ? `임시 저장 및 예약 (${allPending.length})`
                          : `Drafts & Scheduled (${allPending.length})`}
                      </h3>
                      <button
                        type="button"
                        aria-label={privacyNoticeText}
                        onPointerDown={() => {
                          if (pendingInfoTimerRef.current) {
                            clearTimeout(pendingInfoTimerRef.current);
                          }
                          pendingInfoTimerRef.current = setTimeout(() => {
                            setPendingInfoTipOpen(true);
                          }, 300);
                        }}
                        onPointerUp={() => {
                          if (pendingInfoTimerRef.current) {
                            clearTimeout(pendingInfoTimerRef.current);
                            pendingInfoTimerRef.current = null;
                          }
                        }}
                        onPointerLeave={() => {
                          if (pendingInfoTimerRef.current) {
                            clearTimeout(pendingInfoTimerRef.current);
                            pendingInfoTimerRef.current = null;
                          }
                          setPendingInfoTipOpen(false);
                        }}
                        onPointerCancel={() => {
                          if (pendingInfoTimerRef.current) {
                            clearTimeout(pendingInfoTimerRef.current);
                            pendingInfoTimerRef.current = null;
                          }
                        }}
                        onClick={() => setPendingInfoTipOpen((v) => !v)}
                        className="w-5 h-5 rounded-full flex items-center justify-center text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)] active:scale-95 transition-colors shrink-0 select-none"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="10" />
                          <line x1="12" y1="8" x2="12" y2="12" />
                          <circle cx="12" cy="16" r="0.8" fill="currentColor" stroke="none" />
                        </svg>
                      </button>
                      {pendingInfoTipOpen && (
                        <div className="absolute left-0 top-full mt-2 z-30 w-max max-w-[260px] px-3 py-2 rounded-[10px] bg-[#1c1e21] text-white text-[12px] leading-[17px] shadow-xl border border-white/10">
                          {privacyNoticeText}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={closePendingSheet}
                      aria-label={t.feed.cancel}
                      className="w-8 h-8 rounded-full hover:bg-[var(--ig-hover-bg)] flex items-center justify-center text-[var(--ig-primary-text)] shrink-0"
                    >
                      <CloseIcon size={18} />
                    </button>
                  </>
                )}
              </div>

              {editingPendingPost ? (
                /* Inline Draft / Scheduled Post Editor */
                <>
                  <div className="flex-1 overflow-y-auto divide-y divide-[var(--ig-separator)]/70">
                    {editPendingError && (
                      <div className="px-4 py-2.5 bg-[var(--ig-destructive)]/10 text-[var(--ig-destructive)] text-[12.5px] font-medium">
                        {editPendingError}
                      </div>
                    )}

                    {/* Media preview + Caption (aligned heights, Instagram composer style) */}
                    <div className="px-4 py-3.5 flex items-start gap-3">
                      <div className="w-[74px] h-[94px] rounded-[10px] overflow-hidden bg-[var(--ig-secondary-bg)] shrink-0 ring-1 ring-black/5">
                        {editingPendingPost.media[0]?.mediaType === "VIDEO" &&
                        !editingPendingPost.media[0]?.thumbnailUrl ? (
                          <video
                            src={editingPendingPost.media[0].mediaUrl}
                            muted
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img
                            src={
                              editingPendingPost.media[0]?.thumbnailUrl ||
                              editingPendingPost.media[0]?.mediaUrl ||
                              ""
                            }
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col">
                        <textarea
                          value={editPendingCaption}
                          onChange={(e) => setEditPendingCaption(e.target.value)}
                          maxLength={2200}
                          rows={4}
                          placeholder={t.createModal.postCaptionPlaceholder}
                          className="w-full h-[80px] bg-transparent text-[14px] leading-[20px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none resize-none"
                        />
                        <div className="text-right text-[11px] text-[var(--ig-secondary-text)] tabular-nums">
                          {editPendingCaption.length}/2,200
                        </div>
                      </div>
                    </div>

                    {/* Location inline row with POI search */}
                    <div className="relative px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <svg
                          width="17"
                          height="17"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.9"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="text-[var(--ig-secondary-text)] shrink-0"
                        >
                          <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                          <circle cx="12" cy="10" r="3" />
                        </svg>
                        <input
                          type="text"
                          value={editPendingLocation}
                          onFocus={() => setEditPendingLocFocused(true)}
                          onBlur={() => setTimeout(() => setEditPendingLocFocused(false), 180)}
                          onChange={(e) => {
                            setEditPendingLocation(e.target.value);
                            setEditPendingLocFocused(true);
                          }}
                          maxLength={120}
                          placeholder={t.createModal.addLocation}
                          className="flex-1 min-w-0 h-[30px] bg-transparent text-[14px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none"
                        />
                        {editPendingLocation && (
                          <button
                            type="button"
                            onClick={() => setEditPendingLocation("")}
                            className="text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)] p-1"
                          >
                            <CloseIcon size={13} />
                          </button>
                        )}
                      </div>
                      {editPendingLocFocused && (editPendingLocSearching || editPendingLocResults.length > 0) && (
                        <div className="mt-2 rounded-[10px] border border-[var(--ig-separator)] bg-[var(--ig-primary-bg)] max-h-[168px] overflow-y-auto divide-y divide-[var(--ig-separator)]/50 shadow-md">
                          {editPendingLocSearching && editPendingLocResults.length === 0 ? (
                            <div className="px-3 py-2 text-[12px] text-[var(--ig-secondary-text)]">
                              {t.feed.loading}
                            </div>
                          ) : (
                            editPendingLocResults.map((place) => (
                              <button
                                key={place.id}
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  setEditPendingLocation(place.fullLabel);
                                  setEditPendingLocFocused(false);
                                }}
                                className="w-full px-3 py-2 text-left hover:bg-[var(--ig-hover-bg)] transition-colors"
                              >
                                <div className="text-[13px] font-semibold text-[var(--ig-primary-text)] truncate">
                                  {place.name}
                                </div>
                                {place.subtitle && (
                                  <div className="text-[11px] text-[var(--ig-secondary-text)] truncate">
                                    {place.subtitle}
                                  </div>
                                )}
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>

                    {/* Schedule toggle + custom picker */}
                    <div className="px-4 py-3.5 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-2.5 text-[14.5px] font-normal text-[var(--ig-primary-text)]">
                          <svg
                            width="17"
                            height="17"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.9"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="text-[var(--ig-secondary-text)] shrink-0"
                          >
                            <circle cx="12" cy="12" r="10" />
                            <polyline points="12 6 12 12 16 14" />
                          </svg>
                          <span>
                            {locale === "zh-TW"
                              ? "定時發布"
                              : locale.startsWith("zh")
                              ? "定时发布"
                              : locale === "ja"
                              ? "投稿を予約"
                              : locale === "ko"
                              ? "게시물 예약"
                              : "Schedule post"}
                          </span>
                        </span>
                        <IgSwitch
                          checked={editPendingScheduled}
                          onChange={(next) => {
                            setEditPendingScheduled(next);
                            setEditPendingError("");
                            if (next) {
                              const ms = editPendingAtLocal
                                ? new Date(editPendingAtLocal).getTime()
                                : 0;
                              if (!Number.isFinite(ms) || ms <= Date.now() + 30_000) {
                                setEditPendingAtLocal(
                                  formatLocalDateTimeValue(new Date(Date.now() + 10 * 60_000))
                                );
                              }
                            }
                          }}
                          ariaLabel={locale.startsWith("zh") ? "定时发布" : "Schedule post"}
                        />
                      </div>
                      {editPendingScheduled && (
                        <ScheduleDateTimePicker
                          value={editPendingAtLocal}
                          onChange={(v) => {
                            setEditPendingAtLocal(v);
                            setEditPendingError("");
                          }}
                          locale={locale}
                        />
                      )}
                    </div>
                  </div>

                  {/* Sticky footer action bar with breathing room */}
                  <div className="px-4 pt-3 pb-[calc(20px+env(safe-area-inset-bottom,0px))] border-t border-[var(--ig-separator)]/70 bg-[var(--ig-elevated-bg)] flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      disabled={editPendingSaving}
                      onClick={() => void savePendingEdits(false)}
                      className="flex-1 h-[42px] rounded-[12px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-hover-bg)] text-[14px] font-semibold text-[var(--ig-primary-text)] disabled:opacity-40 active:scale-[0.99] transition-all"
                    >
                      {editPendingScheduled
                        ? locale === "zh-TW"
                          ? "儲存定時"
                          : locale.startsWith("zh")
                          ? "保存定时"
                          : locale === "ja"
                          ? "予約を保存"
                          : locale === "ko"
                          ? "예약 저장"
                          : "Save schedule"
                        : locale === "zh-TW"
                        ? "儲存草稿"
                        : locale.startsWith("zh")
                        ? "保存草稿"
                        : locale === "ja"
                        ? "下書きを保存"
                        : locale === "ko"
                        ? "임시 저장"
                        : "Save draft"}
                    </button>
                    <button
                      type="button"
                      disabled={editPendingSaving}
                      onClick={() => void savePendingEdits(true)}
                      className="flex-1 h-[42px] rounded-[12px] bg-[#0095F6] hover:bg-[#1877F2] text-white text-[14px] font-semibold disabled:opacity-40 active:scale-[0.99] transition-all"
                    >
                      {locale === "zh-TW"
                        ? "立即發布"
                        : locale.startsWith("zh")
                        ? "立即发布"
                        : locale === "ja"
                        ? "今すぐ公開"
                        : locale === "ko"
                        ? "지금 게시"
                        : "Publish now"}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {/* Filter pills when both drafts & scheduled exist */}
                  {showTabs && (
                    <div className="px-4 pt-2.5 pb-1.5 flex items-center gap-2 shrink-0">
                      {(
                        [
                          {
                            id: "all",
                            label: locale.startsWith("zh")
                              ? `全部 ${allPending.length}`
                              : `All ${allPending.length}`,
                          },
                          {
                            id: "scheduled",
                            label: locale.startsWith("zh")
                              ? `定时 ${scopedScheduled.length}`
                              : `Scheduled ${scopedScheduled.length}`,
                          },
                          {
                            id: "draft",
                            label: locale.startsWith("zh")
                              ? `草稿 ${scopedDrafts.length}`
                              : `Drafts ${scopedDrafts.length}`,
                          },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setPendingFilter(item.id)}
                          className={`h-[30px] px-3.5 rounded-full text-[12.5px] font-semibold transition-all ${
                            pendingFilter === item.id
                              ? "bg-[var(--ig-primary-text)] text-[var(--ig-primary-bg)] shadow-xs"
                              : "bg-[var(--ig-secondary-bg)] text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Scrollable list */}
                  <div className="flex-1 overflow-y-auto px-3 pt-2 pb-[calc(18px+env(safe-area-inset-bottom,0px))] space-y-2">
                    {filteredPending.length === 0 ? (
                      <div className="py-12 text-center text-[13px] text-[var(--ig-secondary-text)]">
                        {locale.startsWith("zh") ? "暂无待发布内容" : "No pending items"}
                      </div>
                    ) : (
                      filteredPending.map((post) => {
                        const m = post.media[0];
                        const thumb = m?.thumbnailUrl || m?.mediaUrl;
                        const busy = scheduledBusyId === post.id;
                        const isDraft = post.status === "DRAFT";
                        const hasCaption = Boolean(post.caption?.trim());
                        const timeStr =
                          !isDraft && post.scheduledAt
                            ? new Date(post.scheduledAt).toLocaleString(undefined, {
                                month: "2-digit",
                                day: "2-digit",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "";
                        return (
                          <div
                            key={post.id}
                            className="p-2.5 rounded-[14px] bg-[var(--ig-secondary-bg)]/55 hover:bg-[var(--ig-secondary-bg)] border border-[var(--ig-separator)]/50 flex items-center gap-3 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => startEditingPending(post)}
                              className="relative w-[54px] h-[68px] rounded-[10px] overflow-hidden bg-[var(--ig-secondary-bg)] shrink-0 ring-1 ring-black/5"
                            >
                              {m?.mediaType === "VIDEO" && !m.thumbnailUrl ? (
                                <video
                                  src={m.mediaUrl}
                                  muted
                                  className="w-full h-full object-cover"
                                />
                              ) : thumb ? (
                                <img
                                  src={thumb}
                                  alt=""
                                  className="w-full h-full object-cover"
                                />
                              ) : null}
                              {post.type === "REEL" && (
                                <span className="absolute top-1 right-1 text-white drop-shadow">
                                  <ReelsIcon size={12} active />
                                </span>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => startEditingPending(post)}
                              className="flex-1 min-w-0 text-left space-y-1"
                            >
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                                    isDraft
                                      ? "bg-[var(--ig-primary-bg)] text-[var(--ig-secondary-text)] border border-[var(--ig-separator)]/70"
                                      : "bg-[#0095F6]/12 text-[#0095F6]"
                                  }`}
                                >
                                  {isDraft ? (
                                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                      <polyline points="14 2 14 8 20 8" />
                                    </svg>
                                  ) : (
                                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                      <circle cx="12" cy="12" r="10" />
                                      <polyline points="12 6 12 12 16 14" />
                                    </svg>
                                  )}
                                  <span>
                                    {isDraft
                                      ? locale === "zh-TW"
                                        ? "草稿"
                                        : locale.startsWith("zh")
                                        ? "草稿"
                                        : locale === "ja"
                                        ? "下書き"
                                        : locale === "ko"
                                        ? "임시 저장"
                                        : "Draft"
                                      : timeStr}
                                  </span>
                                </span>
                              </div>
                              <p
                                className={`text-[13.5px] truncate leading-[18px] ${
                                  hasCaption
                                    ? "font-medium text-[var(--ig-primary-text)]"
                                    : "text-[var(--ig-secondary-text)]"
                                }`}
                              >
                                {hasCaption
                                  ? post.caption?.trim()
                                  : locale.startsWith("zh")
                                  ? "未填写文案"
                                  : "No caption"}
                              </p>
                              {post.location && (
                                <p className="text-[11.5px] text-[var(--ig-secondary-text)] truncate">
                                  {post.location}
                                </p>
                              )}
                            </button>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => startEditingPending(post)}
                                aria-label={locale.startsWith("zh") ? "编辑" : "Edit"}
                                title={locale.startsWith("zh") ? "编辑" : "Edit"}
                                className="w-8 h-8 rounded-full bg-[var(--ig-primary-bg)] hover:bg-[var(--ig-hover-bg)] border border-[var(--ig-separator)]/70 text-[var(--ig-primary-text)] flex items-center justify-center disabled:opacity-40 active:scale-95 transition-all"
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M12 20h9" />
                                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                </svg>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setScheduledBusyId(post.id);
                                  try {
                                    const res = await fetch(`/api/posts/${post.id}/publish`, {
                                      method: "POST",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({}),
                                    });
                                    if (res.ok) {
                                      flashProfileToast(
                                        locale.startsWith("zh") ? "已立即发布" : "Published now"
                                      );
                                      await loadProfile(true);
                                      if (allPending.length <= 1) {
                                        closePendingSheet();
                                      }
                                    }
                                  } finally {
                                    setScheduledBusyId(null);
                                  }
                                }}
                                className="h-8 px-3.5 rounded-full bg-[#0095F6] hover:bg-[#1877F2] text-white text-[12px] font-semibold disabled:opacity-40 active:scale-95 transition-all"
                              >
                                {locale === "zh-TW"
                                  ? "發布"
                                  : locale.startsWith("zh")
                                  ? "发布"
                                  : locale === "ja"
                                  ? "公開"
                                  : locale === "ko"
                                  ? "게시"
                                  : "Post"}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmDeletePending(post)}
                                aria-label={t.feed.delete}
                                title={t.feed.delete}
                                className="w-8 h-8 rounded-full bg-[var(--ig-primary-bg)] hover:bg-[var(--ig-destructive)]/12 border border-[var(--ig-separator)]/70 text-[var(--ig-secondary-text)] hover:text-[var(--ig-destructive)] hover:border-[var(--ig-destructive)]/30 flex items-center justify-center disabled:opacity-40 active:scale-95 transition-all"
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="3 6 5 6 21 6" />
                                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                  <path d="M10 11v6" />
                                  <path d="M14 11v6" />
                                </svg>
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {confirmDeletePending && (
        <div
          className="fixed inset-0 z-[92] bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-6"
          onClick={() => setConfirmDeletePending(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[320px] rounded-[16px] bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)] overflow-hidden text-center shadow-2xl ig-modal-in"
          >
            <div className="px-6 pt-6 pb-5">
              <h4 className="text-[16.5px] font-bold text-[var(--ig-primary-text)]">
                {confirmDeletePending.status === "DRAFT"
                  ? locale === "zh-TW"
                    ? "刪除草稿？"
                    : locale.startsWith("zh")
                    ? "删除草稿？"
                    : locale === "ja"
                    ? "下書きを削除しますか？"
                    : locale === "ko"
                    ? "임시 저장을 삭제할까요?"
                    : "Delete draft?"
                  : locale === "zh-TW"
                  ? "取消定時發布？"
                  : locale.startsWith("zh")
                  ? "取消定时发布？"
                  : locale === "ja"
                  ? "予約投稿を削除しますか？"
                  : locale === "ko"
                  ? "예약 게시물을 삭제할까요?"
                  : "Delete scheduled post?"}
              </h4>
              <p className="mt-1.5 text-[13px] leading-[18px] text-[var(--ig-secondary-text)]">
                {confirmDeletePending.status === "DRAFT"
                  ? locale === "zh-TW"
                    ? "刪除後將無法恢復此草稿。"
                    : locale.startsWith("zh")
                    ? "删除后将无法恢复此草稿。"
                    : locale === "ja"
                    ? "削除すると元に戻すことはできません。"
                    : locale === "ko"
                    ? "삭제하면 복구할 수 없습니다."
                    : "This draft will be permanently deleted and cannot be recovered."
                  : locale === "zh-TW"
                  ? "取消後此定時貼文將被永久刪除，無法恢復。"
                  : locale.startsWith("zh")
                  ? "取消后该定时帖子将被永久删除，无法恢复。"
                  : locale === "ja"
                  ? "この予約投稿は完全に削除され、元に戻せません。"
                  : locale === "ko"
                  ? "이 예약 게시물은 영구적으로 삭제되며 복구할 수 없습니다."
                  : "This scheduled post will be permanently deleted and will not be published."}
              </p>
            </div>
            <div className="border-t border-[var(--ig-separator)] divide-y divide-[var(--ig-separator)]">
              <button
                type="button"
                disabled={scheduledBusyId === confirmDeletePending.id}
                onClick={async () => {
                  const target = confirmDeletePending;
                  const isDraft = target.status === "DRAFT";
                  setScheduledBusyId(target.id);
                  try {
                    const res = await fetch(`/api/posts/${target.id}`, {
                      method: "DELETE",
                    });
                    if (res.ok) {
                      const remainingCount = scheduled.length + drafts.length - 1;
                      if (isDraft) {
                        setDrafts((prev) => prev.filter((x) => x.id !== target.id));
                        flashProfileToast(
                          locale.startsWith("zh") ? "已删除草稿" : "Draft deleted"
                        );
                      } else {
                        setScheduled((prev) => prev.filter((x) => x.id !== target.id));
                        flashProfileToast(
                          locale.startsWith("zh")
                            ? "已取消定时发布"
                            : "Scheduled post deleted"
                        );
                      }
                      setConfirmDeletePending(null);
                      if (remainingCount <= 0) {
                        setPendingSheetOpen(false);
                      }
                    }
                  } finally {
                    setScheduledBusyId(null);
                  }
                }}
                className="w-full h-[46px] text-[14.5px] font-bold text-[var(--ig-destructive)] hover:bg-[var(--ig-hover-bg)] disabled:opacity-40 transition-colors"
              >
                {t.feed.delete}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeletePending(null)}
                className="w-full h-[46px] text-[14.5px] font-medium text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
              >
                {t.feed.cancel}
              </button>
            </div>
          </div>
        </div>
      )}

      {profileToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[95] px-4 py-2 rounded-full bg-black/80 text-white text-[13px] font-medium shadow-lg">
          {profileToast}
        </div>
      )}
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--ig-primary-bg)]" />}>
      <ProfileContent />
    </Suspense>
  );
}
