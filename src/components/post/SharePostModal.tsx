"use client";

import React, { useState, useEffect, useRef } from "react";
import { useApp } from "@/context/AppContext";
import { useSwipeDownDismiss } from "@/hooks/useMobileGestures";
import { useModalEffect } from "@/hooks/useModalEffect";
import { fmt } from "@/i18n";
import { UserAvatar } from "@/components/common/UserAvatar";
import { RealQrSvg } from "@/components/common/RealQrSvg";
import {
  CloseIcon,
  SearchIcon,
  VerifiedBadgeIcon,
  LinkChainIcon,
  FacebookCircleIcon,
  MessengerCircleIcon,
  WhatsAppIcon,
  EmailIcon,
  ThreadsIcon,
  XSocialIcon,
  ChevronRightIcon,
} from "@/components/icons/InstagramIcons";
import type { PostDTO, UserSummary } from "@/types/instagram";

interface SharePostModalProps {
  post: PostDTO | null;
  onClose: () => void;
}

export function SharePostModal({ post, onClose }: SharePostModalProps) {
  const { user, bumpFeedVersion, bumpStoryVersion, t, locale } = useApp();
  const { dragY, swipeHandlers } = useSwipeDownDismiss(onClose, Boolean(post));
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [recentUsers, setRecentUsers] = useState<UserSummary[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [addingToStory, setAddingToStory] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const actionsRowRef = useRef<HTMLDivElement>(null);

  const updateScrollState = () => {
    const el = actionsRowRef.current;
    if (!el) return;
    setCanScrollRight(el.scrollWidth - el.scrollLeft - el.clientWidth > 6);
  };

  useEffect(() => {
    if (!post || selectedIds.length > 0) return;
    const id = requestAnimationFrame(updateScrollState);
    window.addEventListener("resize", updateScrollState);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("resize", updateScrollState);
    };
  }, [post, selectedIds.length]);

  // Load recent DM contacts + fallback accounts once when modal opens
  useEffect(() => {
    if (!post) return;
    setSelectedIds([]);
    setNote("");
    setQuery("");
    setCopiedLink(false);
    setQrOpen(false);
    setFeedbackMsg(null);

    let cancelled = false;
    Promise.all([
      user
        ? fetch("/api/conversations", { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : { conversations: [] }))
            .catch(() => ({ conversations: [] }))
        : Promise.resolve({ conversations: [] }),
      fetch("/api/users/suggestions", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { users: [] }))
        .catch(() => ({ users: [] })),
      fetch("/api/auth/switch", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { accounts: [] }))
        .catch(() => ({ accounts: [] })),
    ]).then(([convData, sugData, switchData]) => {
      if (cancelled) return;
      const merged: UserSummary[] = [];
      const seen = new Set<string>();
      const pushUser = (u?: UserSummary | null) => {
        if (!u || !u.id || u.id === user?.id || seen.has(u.id)) return;
        seen.add(u.id);
        merged.push(u);
      };
      const convs = Array.isArray(convData?.conversations) ? convData.conversations : [];
      for (const c of convs) {
        if (Array.isArray(c.otherUsers)) {
          for (const ou of c.otherUsers) pushUser(ou);
        }
      }
      const sugs = Array.isArray(sugData?.users) ? sugData.users : [];
      for (const su of sugs) pushUser(su);
      const accs = Array.isArray(switchData?.accounts) ? switchData.accounts : [];
      for (const ac of accs) pushUser(ac);

      setRecentUsers(merged);
      setUsers(merged);
    });
    return () => {
      cancelled = true;
    };
  }, [post, user]);

  // Live search filter when query changes
  useEffect(() => {
    if (!post) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setUsers(recentUsers);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { users: [] }))
        .then((data) => {
          if (cancelled) return;
          const list: UserSummary[] = Array.isArray(data.users) ? data.users : [];
          setUsers(list.filter((u) => u.id !== user?.id));
        })
        .catch(() => {});
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [post, query, user?.id, recentUsers]);

  useModalEffect(Boolean(post), onClose);

  if (!post) return null;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSendSelected = async () => {
    if (selectedIds.length === 0 || sending) return;
    setSending(true);
    setFeedbackMsg(null);
    let okCount = 0;
    let failCount = 0;
    try {
      for (const targetId of selectedIds) {
        try {
          const convRes = await fetch("/api/conversations", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ targetUserId: targetId }),
          });
          if (!convRes.ok) {
            failCount++;
            continue;
          }
          const { conversationId } = await convRes.json();
          if (!conversationId) {
            failCount++;
            continue;
          }
          const msgRes = await fetch(`/api/conversations/${conversationId}/messages`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sharedPostId: post.id,
              content:
                note.trim() ||
                fmt(t.shareModal.sharedPostFallback, { username: post.author.username }),
              messageType: "POST_SHARE",
            }),
          });
          if (msgRes.ok) {
            okCount++;
          } else {
            failCount++;
          }
        } catch {
          failCount++;
        }
      }

      if (okCount === 0) {
        setFeedbackMsg({
          type: "error",
          text: locale.startsWith("zh")
            ? "发送失败，请检查网络或登录状态后重试"
            : "Failed to send. Please try again.",
        });
        return;
      }

      bumpFeedVersion();
      if (failCount > 0) {
        setFeedbackMsg({
          type: "error",
          text: locale.startsWith("zh")
            ? `已发送 ${okCount} 人，${failCount} 人发送失败`
            : `Sent to ${okCount}, failed for ${failCount}.`,
        });
        return;
      }
      onClose();
    } finally {
      setSending(false);
    }
  };

  const postUrl =
    typeof window !== "undefined" ? `${window.location.origin}/p/${post.id}` : `/p/${post.id}`;

  const handleCopyLink = async () => {
    setFeedbackMsg(null);
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(postUrl);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied && typeof document !== "undefined") {
      try {
        const ta = document.createElement("textarea");
        ta.value = postUrl;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedLink(true);
      setFeedbackMsg({
        type: "ok",
        text: t.feed.linkCopied,
      });
      setTimeout(() => setCopiedLink(false), 1800);
    } else {
      setFeedbackMsg({
        type: "error",
        text: locale.startsWith("zh")
          ? "复制失败，当前浏览器限制访问剪贴板"
          : "Copy failed. Clipboard access was blocked.",
      });
    }
  };

  const handleAddToStory = async () => {
    if (!user || addingToStory) return;
    const primaryMedia = post.media[0];
    if (!primaryMedia?.mediaUrl) return;
    setAddingToStory(true);
    setFeedbackMsg(null);
    try {
      const res = await fetch("/api/stories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaUrl: primaryMedia.mediaUrl,
          mediaType: primaryMedia.mediaType,
          caption: `@${post.author.username} ${post.caption || ""}`.trim().slice(0, 280),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setFeedbackMsg({
          type: "error",
          text:
            data.error ||
            (locale.startsWith("zh") ? "添加到快拍失败" : "Failed to add to story"),
        });
        return;
      }
      bumpStoryVersion();
      setFeedbackMsg({
        type: "ok",
        text: locale.startsWith("zh") ? "已添加到你的快拍" : "Added to your story",
      });
      setTimeout(() => onClose(), 900);
    } catch {
      setFeedbackMsg({
        type: "error",
        text: locale.startsWith("zh") ? "添加到快拍失败" : "Failed to add to story",
      });
    } finally {
      setAddingToStory(false);
    }
  };

  const externalTargets = [
    {
      key: "add-story",
      label: locale.startsWith("zh") ? "添加到快拍" : "Add to story",
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" strokeDasharray="4 2.5" />
          <line x1="12" y1="8" x2="12" y2="16" />
          <line x1="8" y1="12" x2="16" y2="12" />
        </svg>
      ),
      onClick: () => void handleAddToStory(),
    },
    {
      key: "qr",
      label: locale.startsWith("zh") ? "二维码" : "QR code",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="7" height="7" />
          <rect x="14" y="3" width="7" height="7" />
          <rect x="3" y="14" width="7" height="7" />
          <path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2" />
        </svg>
      ),
      onClick: () => setQrOpen((o) => !o),
    },
    {
      key: "copy",
      label: copiedLink ? t.feed.linkCopied : t.feed.copyLink,
      icon: <LinkChainIcon size={22} />,
      onClick: () => void handleCopyLink(),
    },
    {
      key: "facebook",
      label: "Facebook",
      icon: <FacebookCircleIcon size={22} />,
      onClick: () =>
        window.open(
          `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(postUrl)}`,
          "_blank"
        ),
    },
    {
      key: "messenger",
      label: "Messenger",
      icon: <MessengerCircleIcon size={22} />,
      onClick: () =>
        window.open(
          `https://www.messenger.com/`,
          "_blank"
        ),
    },
    {
      key: "whatsapp",
      label: "WhatsApp",
      icon: <WhatsAppIcon size={22} />,
      onClick: () =>
        window.open(
          `https://wa.me/?text=${encodeURIComponent(postUrl)}`,
          "_blank"
        ),
    },
    {
      key: "email",
      label: t.shareModal.email,
      icon: <EmailIcon size={22} />,
      onClick: () => {
        window.location.href = `mailto:?subject=Folio&body=${encodeURIComponent(postUrl)}`;
      },
    },
    {
      key: "threads",
      label: "Threads",
      icon: <ThreadsIcon size={20} />,
      onClick: () =>
        window.open(
          `https://www.threads.net/intent/post?text=${encodeURIComponent(postUrl)}`,
          "_blank"
        ),
    },
    {
      key: "x",
      label: "X",
      icon: <XSocialIcon size={18} />,
      onClick: () =>
        window.open(
          `https://twitter.com/intent/tweet?url=${encodeURIComponent(postUrl)}`,
          "_blank"
        ),
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[95] bg-[var(--ig-overlay)] ig-backdrop-in flex items-end md:items-center justify-center p-0 md:p-4"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-[548px] max-h-[85dvh] md:max-h-[780px] rounded-t-[24px] md:rounded-[24px] bg-[var(--ig-elevated-bg)] border-t md:border border-[var(--ig-subtle-border)] overflow-hidden flex flex-col safe-pb md:pb-0 transition-transform duration-150 ig-sheet-up md:ig-modal-in"
        style={{
          boxShadow: "var(--ig-shadow)",
          transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div {...swipeHandlers}>
          <div className="md:hidden flex justify-center pt-2.5 pb-1">
            <span className="w-10 h-1 rounded-full bg-[var(--ig-secondary-text)]/40" />
          </div>

          <div className="relative h-[56px] px-5 flex items-center justify-center shrink-0">
            <button
              type="button"
              onClick={onClose}
              aria-label={t.feed.cancel}
              className="absolute left-5 p-1 text-[var(--ig-primary-text)] hover:opacity-70"
            >
              <CloseIcon size={20} />
            </button>
            <h3 className="font-bold text-[16px] text-[var(--ig-primary-text)]">
              {t.shareModal.title}
            </h3>
          </div>
        </div>

        <div className="px-4 pb-3 shrink-0">
          <div className="flex items-center gap-2.5 h-[40px] px-3.5 rounded-[12px] bg-[var(--ig-secondary-bg)]">
            <SearchIcon size={16} className="text-[var(--ig-secondary-text)] shrink-0" />
            <input
              type="text"
              name="share-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.explore.searchPlaceholder}
              className="flex-1 bg-transparent text-[15px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
              >
                <CloseIcon size={12} />
              </button>
            )}
          </div>
        </div>

        {feedbackMsg && (
          <div
            className={`mx-4 mb-2 px-3 py-2 rounded-[10px] text-[13px] font-medium text-center ${
              feedbackMsg.type === "error"
                ? "bg-[var(--ig-destructive)]/12 text-[var(--ig-destructive)]"
                : "bg-emerald-500/15 text-emerald-500"
            }`}
          >
            {feedbackMsg.text}
          </div>
        )}

        {qrOpen ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6 py-8 min-h-[260px]">
            <div className="p-4 rounded-[18px] bg-white shadow-md">
              <RealQrSvg value={postUrl} className="w-[184px] h-[184px]" fgColor="#111112" bgColor="#ffffff" />
            </div>
            <div className="text-center space-y-1">
              <div className="text-[14px] font-semibold">@{post.author.username}</div>
              <div className="text-[12px] text-[var(--ig-secondary-text)] break-all max-w-[300px]">
                {postUrl}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="h-[36px] px-4 rounded-[10px] bg-[var(--ig-primary-button)] text-white text-[13px] font-semibold"
              >
                {t.feed.copyLink}
              </button>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="h-[36px] px-4 rounded-[10px] bg-[var(--ig-secondary-bg)] text-[var(--ig-primary-text)] text-[13px] font-semibold"
              >
                {t.more.back}
              </button>
            </div>
          </div>
        ) : (
        <div className="flex-1 overflow-y-auto px-5 py-3 min-h-[260px]">
          {users.length === 0 ? (
            <div className="space-y-5">
              <div className="pt-6 pb-2 text-center text-[14px] text-[var(--ig-secondary-text)]">
                {t.explore.noResults}
              </div>
              {recentUsers.length > 0 && (
                <div>
                  <div className="text-[12px] font-semibold text-[var(--ig-secondary-text)] mb-3">
                    {locale.startsWith("zh") ? "最近联系人" : "Recent contacts"}
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-4 gap-y-5">
                    {recentUsers.slice(0, 8).map((u) => {
                      const isSelected = selectedIds.includes(u.id);
                      return (
                        <button
                          key={`recent-${u.id}`}
                          type="button"
                          onClick={() => toggleSelect(u.id)}
                          className="flex flex-col items-center text-center group"
                        >
                          <div className="relative mb-2">
                            <div
                              className={`rounded-full p-[2px] transition-transform group-hover:scale-[1.03] ${
                                isSelected ? "ring-2 ring-[var(--ig-primary-button)]" : ""
                              }`}
                            >
                              <UserAvatar src={u.avatarUrl} alt={u.username} size={72} />
                            </div>
                            {isSelected && (
                              <span className="absolute bottom-0 right-0 w-[22px] h-[22px] rounded-full bg-[var(--ig-primary-button)] text-white border-2 border-[var(--ig-elevated-bg)] flex items-center justify-center text-[12px] font-bold">
                                ✓
                              </span>
                            )}
                          </div>
                          <div className="w-full text-[13px] leading-[17px] text-[var(--ig-primary-text)] line-clamp-2 break-words">
                            <span>{u.fullName || u.username}</span>
                            {u.isVerified && (
                              <VerifiedBadgeIcon
                                size={12}
                                className="inline-block ml-1 align-[-1px]"
                              />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-4 gap-y-5">
              {users.map((u) => {
                const isSelected = selectedIds.includes(u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => toggleSelect(u.id)}
                    className="flex flex-col items-center text-center group"
                  >
                    <div className="relative mb-2">
                      <div
                        className={`rounded-full p-[2px] transition-transform group-hover:scale-[1.03] ${isSelected ? "ring-2 ring-[var(--ig-primary-button)]" : ""
                          }`}
                      >
                        <UserAvatar src={u.avatarUrl} alt={u.username} size={72} />
                      </div>
                      {isSelected && (
                        <span className="absolute bottom-0 right-0 w-[22px] h-[22px] rounded-full bg-[var(--ig-primary-button)] text-white border-2 border-[var(--ig-elevated-bg)] flex items-center justify-center text-[12px] font-bold">
                          ✓
                        </span>
                      )}
                    </div>
                    <div className="w-full text-[13px] leading-[17px] text-[var(--ig-primary-text)] line-clamp-2 break-words">
                      <span>{u.fullName || u.username}</span>
                      {u.isVerified && (
                        <VerifiedBadgeIcon
                          size={12}
                          className="inline-block ml-1 align-[-1px]"
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        )}

        {selectedIds.length > 0 ? (
          <div className="px-5 py-4 border-t border-[var(--ig-elevated-separator)] space-y-3 shrink-0">
            <input
              type="text"
              name="share-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t.shareModal.writeMessage}
              className="w-full bg-transparent text-[14px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none py-1"
            />
            <button
              type="button"
              disabled={sending}
              onClick={handleSendSelected}
              className="w-full h-[40px] rounded-[10px] bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] disabled:opacity-50 text-white text-[15px] font-semibold transition-colors"
            >
              {t.shareModal.send}
            </button>
          </div>
        ) : (
          <div className="relative px-4 pt-3 pb-5 border-t border-[var(--ig-elevated-separator)]/70 shrink-0">
            <div
              ref={actionsRowRef}
              onScroll={updateScrollState}
              onWheel={(e) => {
                if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                  e.currentTarget.scrollLeft += e.deltaY;
                }
              }}
              className="flex items-start justify-between sm:justify-start gap-4 overflow-x-auto no-scrollbar"
            >
              {externalTargets.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={item.onClick}
                  className="flex flex-col items-center gap-2 shrink-0 w-[60px] group"
                >
                  <span className="w-[52px] h-[52px] rounded-full bg-[var(--ig-secondary-bg)] group-hover:bg-[var(--ig-highlight-hover)] text-[var(--ig-primary-text)] flex items-center justify-center transition-colors">
                    {item.icon}
                  </span>
                  <span className="text-[12px] leading-[15px] text-[var(--ig-primary-text)] text-center truncate w-full">
                    {item.label}
                  </span>
                </button>
              ))}
            </div>
            {canScrollRight && (
              <button
                type="button"
                onClick={() =>
                  actionsRowRef.current?.scrollBy({ left: 180, behavior: "smooth" })
                }
                aria-label="Scroll right"
                className="hidden sm:flex absolute right-3 top-[28px] w-7 h-7 rounded-full bg-white text-black shadow-md items-center justify-center hover:scale-105 transition-transform"
              >
                <ChevronRightIcon size={16} />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
