"use client";

import React, { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { uploadMedia } from "@/lib/upload-client";
import { UserAvatar } from "@/components/common/UserAvatar";
import { HiFiEmoji, EmojiText } from "@/components/common/HiFiEmoji";
import {
  HiFiEmojiInput,
  type HiFiEmojiInputHandle,
} from "@/components/common/HiFiEmojiInput";
import { useMediaPermission } from "@/components/common/MediaPermissionModal";
import { AccountSwitcherModal } from "@/components/common/AccountSwitcherModal";
import { NoteComposerModal } from "@/components/direct/NoteComposerModal";
import { NewMessageModal } from "@/components/direct/NewMessageModal";
import { ChatPickerPopover, type ChatPickerTab } from "@/components/direct/ChatPickerPopover";
import { CallOverlayModal } from "@/components/direct/CallOverlayModal";
import { StickerArtwork } from "@/components/direct/StickerArtwork";
import { fmt } from "@/i18n";
import {
  NewMessageIcon,
  DirectEmptyPlaneIcon,
  ImageUploadIcon,
  EmojiIcon,
  SearchIcon,
  ChevronDownIcon,
  VerifiedBadgeIcon,
  BackArrowIcon,
  EllipsisIcon,
  HeartIcon,
  StickerIcon,
  CloseIcon,
} from "@/components/icons/InstagramIcons";
import {
  SettingsHideStoryIcon,
  SettingsRightChevronIcon,
  SettingsMoreInfoIcon,
} from "@/components/icons/SettingsIcons";
import { formatRelativeTime } from "@/lib/format";
import {
  encodeCallRecord,
  parseCallRecord,
  getCallRecordDisplay,
  formatCallRecordPreview,
} from "@/lib/call-record";
import {
  encodeVoicePayload,
  parseVoicePayload,
  formatVoicePreview,
} from "@/lib/voice-message";
import type { ConversationDTO, MessageDTO, UserNoteDTO } from "@/types/instagram";

type ListFolderView = "inbox" | "requests" | "hidden_requests";

const REACTION_EMOJIS = ["❤️", "😂", "😮", "😢", "😡", "👍"];

let activeVoiceAudioEl: HTMLAudioElement | null = null;

function buildVoiceWaveform(seed: string, count = 22): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    const pos = i / (count - 1);
    const env = 0.55 + 0.45 * Math.sin(pos * Math.PI);
    const rand = ((hash >>> 0) % 100) / 100;
    const h = Math.round((6 + rand * 18) * env);
    bars.push(Math.max(5, Math.min(22, h)));
  }
  return bars;
}

function VoiceMessageBubble({
  src,
  durationSec,
  isMine,
  locale,
  transcriptState,
  onCollapseTranscript,
}: {
  src: string;
  durationSec: number;
  isMine: boolean;
  locale: string;
  transcriptState?: {
    open: boolean;
    loading: boolean;
    text: string;
    empty?: boolean;
  };
  onCollapseTranscript?: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const waveformFillRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const progressRef = useRef(0);
  const lastDisplayedSecRef = useRef(-1);
  const [playing, setPlaying] = useState(false);
  const [displaySec, setDisplaySec] = useState(() => Math.max(1, Math.round(durationSec)));
  const [rate, setRate] = useState<1 | 1.5 | 2>(1);

  const barCount = Math.min(20, Math.max(14, 12 + Math.round(durationSec / 2)));
  const bars = React.useMemo(() => buildVoiceWaveform(src, barCount), [src, barCount]);
  const baseWidth = Math.min(268, Math.max(188, 172 + Math.round(durationSec * 4)));
  const bubbleWidth = playing ? Math.min(292, baseWidth + 28) : baseWidth;

  const applyClipProgress = (ratio: number) => {
    const clamped = Math.max(0, Math.min(1, ratio));
    progressRef.current = clamped;
    if (waveformFillRef.current) {
      waveformFillRef.current.style.clipPath = `inset(0 ${((1 - clamped) * 100).toFixed(2)}% 0 0)`;
    }
  };

  // Silky-smooth 60fps/120fps progress sweep via requestAnimationFrame (zero per-frame React re-renders)
  useEffect(() => {
    if (!playing) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      const a = audioRef.current;
      if (a && !a.paused) {
        const total =
          a.duration > 0 && Number.isFinite(a.duration) ? a.duration : durationSec;
        if (total > 0) {
          applyClipProgress(a.currentTime / total);
          const remaining = Math.max(0, Math.ceil(total - a.currentTime));
          if (remaining !== lastDisplayedSecRef.current) {
            lastDisplayedSecRef.current = remaining;
            setDisplaySec(remaining);
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [playing, durationSec]);

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      if (activeVoiceAudioEl && activeVoiceAudioEl !== el) {
        activeVoiceAudioEl.pause();
      }
      activeVoiceAudioEl = el;
      el.playbackRate = rate;
      el.play().catch(() => {});
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const el = audioRef.current;
    if (!el) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const total =
      el.duration > 0 && Number.isFinite(el.duration) ? el.duration : durationSec;
    if (total > 0) {
      el.currentTime = ratio * total;
      applyClipProgress(ratio);
      const remaining = Math.max(0, Math.ceil(total - ratio * total));
      lastDisplayedSecRef.current = remaining;
      setDisplaySec(remaining);
    }
  };

  const cycleRate = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next: 1 | 1.5 | 2 = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
    setRate(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  };

  const mins = Math.floor(displaySec / 60);
  const secs = displaySec % 60;
  const label = mins > 0 ? `${mins}:${secs < 10 ? "0" : ""}${secs}` : `${secs}"`;
  const isZh = locale.startsWith("zh");

  return (
    <div className={`flex flex-col gap-1.5 ${isMine ? "items-end" : "items-start"}`}>
      <div
        style={{ width: `${bubbleWidth}px`, maxWidth: "100%" }}
        className={`flex items-center gap-2.5 px-3 py-2 rounded-[20px] overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-[width,background-color] duration-200 ease-out ${
          isMine
            ? "bg-[var(--ig-message-self)] text-white"
            : "bg-[var(--ig-message-other)] text-[var(--ig-primary-text)] border border-[var(--ig-subtle-border)]/40"
        }`}
      >
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            applyClipProgress(0);
            const resetSec = Math.max(1, Math.round(durationSec));
            lastDisplayedSecRef.current = resetSec;
            setDisplaySec(resetSec);
          }}
        />
        <button
          type="button"
          onClick={toggle}
          className={`w-[30px] h-[30px] rounded-full flex items-center justify-center shrink-0 active:scale-90 transition-transform ${
            isMine
              ? "bg-white text-[var(--ig-message-self)] shadow-sm"
              : "bg-[var(--ig-primary-text)] text-[var(--ig-primary-bg)]"
          }`}
          aria-label={playing ? "Pause voice" : "Play voice"}
        >
          {playing ? (
            <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
              <rect x="5" y="4" width="4.5" height="16" rx="1.4" />
              <rect x="14.5" y="4" width="4.5" height="16" rx="1.4" />
            </svg>
          ) : (
            <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" className="translate-x-[1px]">
              <path d="M6.5 4.8c0-1 1.1-1.6 2-1.1l11.2 7.2c.8.5.8 1.7 0 2.2L8.5 20.3c-.9.5-2-.1-2-1.1V4.8Z" />
            </svg>
          )}
        </button>

        {/* Seekable organic waveform with 60fps GPU-composited clip-path sweep */}
        <div
          onClick={handleSeek}
          role="slider"
          aria-label="Voice progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progressRef.current * 100)}
          className="relative flex-1 min-w-0 h-6 cursor-pointer py-0.5 overflow-hidden"
        >
          {/* Base dim waveform */}
          <div className="flex items-center justify-between gap-[2px] h-full w-full">
            {bars.map((h, i) => (
              <span
                key={i}
                style={{ height: `${h}px` }}
                className={`w-[2.5px] rounded-full ${
                  isMine ? "bg-white/35" : "bg-[var(--ig-secondary-text)]/35"
                }`}
              />
            ))}
          </div>
          {/* Smoothly clipped active waveform overlay */}
          <div
            ref={waveformFillRef}
            style={{ clipPath: "inset(0 100% 0 0)" }}
            className="pointer-events-none absolute inset-0 py-0.5 flex items-center justify-between gap-[2px] will-change-[clip-path]"
          >
            {bars.map((h, i) => (
              <span
                key={i}
                style={{ height: `${h}px` }}
                className={`w-[2.5px] rounded-full ${
                  isMine ? "bg-white" : "bg-[var(--ig-primary-text)]"
                }`}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {playing && (
            <button
              type="button"
              onClick={cycleRate}
              className={`px-1.5 h-[18px] rounded-full text-[10px] font-bold tabular-nums leading-none transition-colors ${
                isMine
                  ? "bg-white/20 hover:bg-white/30 text-white"
                  : "bg-[var(--ig-primary-text)]/10 hover:bg-[var(--ig-primary-text)]/18 text-[var(--ig-primary-text)]"
              }`}
              title={isZh ? "切换倍速" : "Playback speed"}
            >
              {rate}x
            </button>
          )}
          <span className="text-[12px] font-medium tabular-nums opacity-90 min-w-[22px] text-right">
            {label}
          </span>
        </div>
      </div>

      {/* WeChat-style Speech-to-Text Result Card */}
      {transcriptState?.open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="max-w-[280px] rounded-[14px] px-3 py-2 bg-[var(--ig-secondary-bg)] border border-[var(--ig-subtle-border)] text-[13px] leading-[19px] text-[var(--ig-primary-text)] shadow-sm select-text"
        >
          {transcriptState.loading ? (
            <div className="flex items-center gap-1.5 text-[12px] text-[var(--ig-secondary-text)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--ig-secondary-text)] animate-pulse" />
              <span>{isZh ? "正在转换文字..." : "Transcribing..."}</span>
            </div>
          ) : transcriptState.text ? (
            <div className="space-y-1.5">
              <p className="whitespace-pre-wrap break-words">{transcriptState.text}</p>
              <div className="flex items-center justify-between gap-3 pt-0.5 text-[11px] text-[var(--ig-secondary-text)]">
                <span>{isZh ? "语音转文字" : "Transcribed"}</span>
                {onCollapseTranscript && (
                  <button
                    type="button"
                    onClick={onCollapseTranscript}
                    className="hover:text-[var(--ig-primary-text)] transition-colors"
                  >
                    {isZh ? "收起" : "Hide"}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 text-[12px] text-[var(--ig-secondary-text)]">
              <span>{isZh ? "未识别到语音文字" : "No speech detected"}</span>
              {onCollapseTranscript && (
                <button
                  type="button"
                  onClick={onCollapseTranscript}
                  className="hover:text-[var(--ig-primary-text)] transition-colors shrink-0"
                >
                  {isZh ? "收起" : "Hide"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function InboxContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    user,
    authLoading,
    setUnreadMessages,
    openPostModal,
    subscribeRealtimeMessage,
    subscribeRealtimeDirectEvent,
    t,
    locale,
  } = useApp();

  const [folderView, setFolderView] = useState<ListFolderView>("inbox");
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [requests, setRequests] = useState<ConversationDTO[]>([]);
  const [hiddenRequests, setHiddenRequests] = useState<ConversationDTO[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(
    searchParams.get("conv")
  );
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [inputText, setInputText] = useState("");
  const [filterText, setFilterText] = useState("");
  const [sending, setSending] = useState(false);
  const [uploadingMediaType, setUploadingMediaType] = useState<null | "photo" | "voice">(null);
  const uploadingPhoto = uploadingMediaType !== null;
  const [sendError, setSendError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<ChatPickerTab>("emoji");
  const [infoOpen, setInfoOpen] = useState(false);
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [reactMenuMsgId, setReactMenuMsgId] = useState<string | null>(null);
  const [replyTarget, setReplyTarget] = useState<MessageDTO | null>(null);

  // Close WeChat-style message popover on outside click or Escape
  useEffect(() => {
    if (!reactMenuMsgId) return;
    const close = () => setReactMenuMsgId(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setReactMenuMsgId(null);
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [reactMenuMsgId]);
  const [peerLastReadAt, setPeerLastReadAt] = useState<string | null>(null);
  const [peerTyping, setPeerTyping] = useState(false);
  const [callState, setCallState] = useState<null | "audio" | "video">(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [voiceTranscripts, setVoiceTranscripts] = useState<
    Record<string, { open: boolean; loading: boolean; text: string; empty?: boolean }>
  >({});

  const typingExpireTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSentRef = useRef(0);
  const msgLongPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingSecRef = useRef(0);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);
  const recordedTranscriptRef = useRef("");

  const [newChatOpen, setNewChatOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  // Notes state (100% MySQL backed via /api/notes)
  const [myNote, setMyNote] = useState<UserNoteDTO | null>(null);
  const [peerNotes, setPeerNotes] = useState<UserNoteDTO[]>([]);
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [viewingPeerNote, setViewingPeerNote] = useState<UserNoteDTO | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const chatInputRef = useRef<HiFiEmojiInputHandle>(null);
  const { requestAccess, permissionModal } = useMediaPermission();
  const isComposingRef = useRef(false);
  const mobileInfoMenuRef = useRef<HTMLDivElement>(null);
  const desktopInfoMenuRef = useRef<HTMLDivElement>(null);
  const pickerPopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!infoOpen && !pickerOpen && !lightboxImageUrl) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        infoOpen &&
        !mobileInfoMenuRef.current?.contains(e.target as Node) &&
        !desktopInfoMenuRef.current?.contains(e.target as Node)
      ) {
        setInfoOpen(false);
      }
      if (pickerOpen && pickerPopoverRef.current && !pickerPopoverRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setInfoOpen(false);
        setPickerOpen(false);
        setLightboxImageUrl(null);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [infoOpen, pickerOpen, lightboxImageUrl]);

  const loadConversations = async () => {
    const res = await fetch("/api/conversations", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const primaryList: ConversationDTO[] = data.conversations || [];
      const reqList: ConversationDTO[] = data.requests || [];
      const hiddenList: ConversationDTO[] = data.hiddenRequests || [];
      setConversations(primaryList);
      setRequests(reqList);
      setHiddenRequests(hiddenList);
      const primaryUnread = primaryList.reduce((sum, c) => sum + c.unreadCount, 0);
      const requestUnread = reqList.reduce((sum, c) => sum + Math.max(c.unreadCount, 1), 0);
      setUnreadMessages(primaryUnread + requestUnread);
    }
    setLoadingConvs(false);
  };

  const loadNotes = async () => {
    const res = await fetch("/api/notes", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setMyNote(data.myNote || null);
      setPeerNotes(data.notes || []);
    }
  };

  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/login");
      return;
    }
    if (user) {
      setActiveConvId(searchParams.get("conv"));
      setFolderView("inbox");
      loadConversations();
      loadNotes();
    }
  }, [user, authLoading]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const paramConv = searchParams.get("conv");
    if (paramConv) setActiveConvId(paramConv);
  }, [searchParams]);

  useEffect(() => {
    if (!activeConvId || !user) return;
    setInfoOpen(false);
    setReplyTarget(null);
    setReactMenuMsgId(null);
    setPeerTyping(false);
    setLoadingMsgs(true);
    fetch(`/api/conversations/${activeConvId}/messages`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { messages: [], peerLastReadAt: null }))
      .then((data) => {
        setMessages(data.messages || []);
        setPeerLastReadAt(data.peerLastReadAt || null);
        setConversations((prev) =>
          prev.map((c) => (c.id === activeConvId ? { ...c, unreadCount: 0 } : c))
        );
      })
      .finally(() => {
        setLoadingMsgs(false);
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "auto" }), 50);
      });
  }, [activeConvId, user]);

  useEffect(() => {
    return subscribeRealtimeDirectEvent(({ type, payload }) => {
      if (payload.conversationId !== activeConvId) return;
      if (type === "typing") {
        setPeerTyping(true);
        if (typingExpireTimerRef.current) clearTimeout(typingExpireTimerRef.current);
        typingExpireTimerRef.current = setTimeout(() => setPeerTyping(false), 4000);
      } else if (type === "read_receipt" && typeof payload.readAt === "string") {
        setPeerLastReadAt(payload.readAt);
      } else if (type === "message_reaction" && typeof payload.messageId === "string") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === payload.messageId
              ? {
                  ...m,
                  reactions: (payload.reactions as Record<string, string>) || {},
                  isLiked: Boolean(payload.isLiked),
                }
              : m
          )
        );
      }
    });
  }, [activeConvId, subscribeRealtimeDirectEvent]);

  useEffect(() => {
    return () => {
      if (typingExpireTimerRef.current) clearTimeout(typingExpireTimerRef.current);
      if (msgLongPressRef.current) clearTimeout(msgLongPressRef.current);
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    };
  }, []);

  useEffect(() => {
    return subscribeRealtimeMessage(({ conversationId, message }) => {
      if (conversationId === activeConvId) {
        setMessages((prev) =>
          prev.some((m) => m.id === message.id) ? prev : [...prev, message]
        );
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
      }
      loadConversations();
    });
  }, [activeConvId, subscribeRealtimeMessage]); // eslint-disable-line react-hooks/exhaustive-deps

  const allConversations = [...conversations, ...requests, ...hiddenRequests];
  const activeConv = allConversations.find((c) => c.id === activeConvId) ?? null;
  const activePeer = activeConv?.otherUsers[0] ?? null;
  const isActiveRequest =
    activeConv?.folder === "request" || activeConv?.folder === "hidden_request";

  const currentList =
    folderView === "inbox"
      ? conversations
      : folderView === "requests"
      ? requests
      : hiddenRequests;

  const filteredList = currentList.filter((c) => {
    if (!filterText.trim()) return true;
    const q = filterText.toLowerCase();
    return (
      (c.title && c.title.toLowerCase().includes(q)) ||
      c.otherUsers.some(
        (u) =>
          u.username.toLowerCase().includes(q) ||
          u.fullName.toLowerCase().includes(q)
      )
    );
  });

  const getConversationTitle = (conv: ConversationDTO) => {
    if (conv.title) return conv.title;
    if (conv.otherUsers.length === 0) return "Folio";
    if (conv.isGroup && conv.otherUsers.length > 1) {
      const sep = locale === "zh-CN" || locale === "zh-TW" || locale === "ja" ? "、" : ", ";
      return conv.otherUsers.map((u) => u.fullName || u.username).join(sep);
    }
    return conv.otherUsers[0].fullName || conv.otherUsers[0].username;
  };

  const flashSendError = (msg: string) => {
    setSendError(msg);
    setTimeout(() => {
      setSendError((curr) => (curr === msg ? null : curr));
    }, 3000);
  };

  const insertEmojiAtCursor = (emoji: string) => {
    if (chatInputRef.current) {
      chatInputRef.current.insertEmoji(emoji);
      return;
    }
    setInputText((prev) => prev + emoji);
  };

  const sendMessage = async (payload: {
    content?: string;
    stickerId?: string;
    mediaUrl?: string;
    replyToId?: string;
    messageType?: "TEXT" | "IMAGE" | "STICKER" | "HEART";
  }) => {
    if (!activeConvId || sending) return;
    setSending(true);
    setSendError(null);
    const bodyPayload = {
      ...payload,
      ...(replyTarget && !payload.replyToId ? { replyToId: replyTarget.id } : {}),
    };
    try {
      const res = await fetch(`/api/conversations/${activeConvId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      if (res.ok) {
        const data = await res.json();
        setMessages((prev) =>
          prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
        );
        if (payload.messageType === "TEXT" || !payload.messageType) {
          setInputText("");
        }
        setReplyTarget(null);
        if (payload.messageType === "STICKER") {
          setPickerOpen(false);
        }
        loadConversations();
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
      } else {
        const errData = await res.json().catch(() => null);
        flashSendError(errData?.error || t.direct.sendFailed);
      }
    } catch {
      flashSendError(t.direct.sendFailed);
    } finally {
      setSending(false);
    }
  };

  const notifyTyping = () => {
    if (!activeConvId) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current < 2500) return;
    lastTypingSentRef.current = now;
    fetch(`/api/conversations/${activeConvId}/typing`, { method: "POST" }).catch(() => {});
  };

  const reactToMessage = async (messageId: string, emoji: string) => {
    if (!user) return;
    setReactMenuMsgId(null);
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        const next = { ...(m.reactions || {}) };
        if (next[user.id] === emoji) delete next[user.id];
        else next[user.id] = emoji;
        return {
          ...m,
          reactions: next,
          isLiked: Object.values(next).includes("❤️"),
        };
      })
    );
    const res = await fetch(`/api/messages/${messageId}/react`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emoji }),
    });
    if (res.ok) {
      const data = await res.json();
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, reactions: data.reactions || {}, isLiked: Boolean(data.isLiked) }
            : m
        )
      );
    }
  };

  const startVoiceRecording = async () => {
    if (!activeConvId || isRecording || sending) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      flashSendError(t.direct.micPermissionHint);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      recordingSecRef.current = 0;
      recordedTranscriptRef.current = "";
      setRecordingSec(0);
      setIsRecording(true);
      recordTimerRef.current = setInterval(() => {
        recordingSecRef.current += 1;
        setRecordingSec(recordingSecRef.current);
      }, 1000);

      // Run browser SpeechRecognition alongside recording to capture real transcript for "转文字"
      try {
        const w = window as unknown as {
          SpeechRecognition?: new () => {
            lang: string;
            continuous: boolean;
            interimResults: boolean;
            onresult: ((e: { results: ArrayLike<{ 0?: { transcript?: string } }> }) => void) | null;
            onerror: (() => void) | null;
            start: () => void;
            stop: () => void;
          };
          webkitSpeechRecognition?: new () => {
            lang: string;
            continuous: boolean;
            interimResults: boolean;
            onresult: ((e: { results: ArrayLike<{ 0?: { transcript?: string } }> }) => void) | null;
            onerror: (() => void) | null;
            start: () => void;
            stop: () => void;
          };
        };
        const SpeechRecCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
        if (SpeechRecCtor) {
          const rec = new SpeechRecCtor();
          rec.lang =
            locale === "zh-TW"
              ? "zh-TW"
              : locale === "en"
              ? "en-US"
              : locale === "ja"
              ? "ja-JP"
              : locale === "ko"
              ? "ko-KR"
              : "zh-CN";
          rec.continuous = true;
          rec.interimResults = true;
          rec.onresult = (ev) => {
            let full = "";
            for (let i = 0; i < ev.results.length; i++) {
              full += ev.results[i]?.[0]?.transcript || "";
            }
            recordedTranscriptRef.current = full.trim();
          };
          rec.onerror = () => {};
          rec.start();
          speechRecRef.current = rec;
        }
      } catch {
        // non-fatal if browser doesn't support SpeechRecognition
      }
    } catch {
      flashSendError(t.direct.micPermissionHint);
    }
  };

  const stopVoiceRecording = async (shouldSend: boolean) => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    const dur = Math.max(1, recordingSecRef.current);
    setIsRecording(false);
    setRecordingSec(0);
    if (!recorder) return;

    const finalize = () =>
      new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          recorder.stream.getTracks().forEach((tr) => tr.stop());
          resolve(new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" }));
        };
        if (recorder.state !== "inactive") recorder.stop();
        else {
          recorder.stream.getTracks().forEach((tr) => tr.stop());
          resolve(new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" }));
        }
      });

    const blob = await finalize();
    if (!shouldSend || blob.size === 0) return;

    const capturedTranscript = recordedTranscriptRef.current.trim();
    setUploadingMediaType("voice");
    try {
      const file = new File([blob], `voice-${Date.now()}.webm`, {
        type: blob.type || "audio/webm",
      });
      const uploaded = await uploadMedia("messages", file);
      if (uploaded.file?.url) {
        await sendMessage({
          mediaUrl: uploaded.file.url,
          content: encodeVoicePayload(dur, capturedTranscript),
          messageType: "TEXT",
        });
      }
    } catch {
      flashSendError(t.createModal.uploadFailed);
    } finally {
      setUploadingMediaType(null);
    }
  };

  const handleToggleVoiceTranscript = async (
    msgId: string,
    mediaUrl: string | null | undefined,
    embeddedTranscript: string
  ) => {
    const existing = voiceTranscripts[msgId];
    if (existing?.open) {
      setVoiceTranscripts((prev) => ({
        ...prev,
        [msgId]: { ...existing, open: false },
      }));
      return;
    }
    if (existing?.text) {
      setVoiceTranscripts((prev) => ({
        ...prev,
        [msgId]: { ...existing, open: true },
      }));
      return;
    }
    setVoiceTranscripts((prev) => ({
      ...prev,
      [msgId]: { open: true, loading: true, text: "" },
    }));
    if (embeddedTranscript) {
      window.setTimeout(() => {
        setVoiceTranscripts((prev) => ({
          ...prev,
          [msgId]: { open: true, loading: false, text: embeddedTranscript },
        }));
      }, 260);
      return;
    }
    if (!mediaUrl) {
      setVoiceTranscripts((prev) => ({
        ...prev,
        [msgId]: { open: true, loading: false, text: "", empty: true },
      }));
      return;
    }
    try {
      const res = await fetch("/api/direct/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mediaUrl, locale }),
      });
      const data = res.ok ? await res.json() : null;
      const text = typeof data?.transcript === "string" ? data.transcript.trim() : "";
      setVoiceTranscripts((prev) => ({
        ...prev,
        [msgId]: { open: true, loading: false, text, empty: !text },
      }));
    } catch {
      setVoiceTranscripts((prev) => ({
        ...prev,
        [msgId]: { open: true, loading: false, text: "", empty: true },
      }));
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activeConvId) return;
    setUploadingMediaType("photo");
    setSendError(null);
    try {
      const data = await uploadMedia("messages", file);
      const uploadedUrl: string | undefined = data.file?.url;
      if (!uploadedUrl) {
        flashSendError(t.createModal.uploadFailed);
        return;
      }
      await sendMessage({ mediaUrl: uploadedUrl, messageType: "IMAGE" });
    } catch {
      flashSendError(t.createModal.uploadFailed);
    } finally {
      setUploadingMediaType(null);
    }
  };

  const toggleMessageLike = async (messageId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, isLiked: !m.isLiked } : m))
    );
    await fetch(`/api/messages/${messageId}/like`, { method: "POST" });
  };

  const handleUnsendMessage = async (messageId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
    await fetch(`/api/messages/${messageId}`, { method: "DELETE" });
    loadConversations();
  };

  const startConversationWithUsers = async (targetUserIds: string[]) => {
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        targetUserIds.length === 1
          ? { targetUserId: targetUserIds[0] }
          : { targetUserIds }
      ),
    });
    if (res.ok) {
      const { conversationId } = await res.json();
      setFolderView("inbox");
      await loadConversations();
      setActiveConvId(conversationId);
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
    setFolderView("inbox");
    await loadConversations();
    setActiveConvId(conversationId);
  };

  const handleRequestAction = async (
    conversationId: string,
    action: "accept" | "delete" | "block" | "hide"
  ) => {
    const res = await fetch(`/api/conversations/${conversationId}/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      setInfoOpen(false);
      await loadConversations();
      if (action === "accept") {
        setFolderView("inbox");
        setActiveConvId(conversationId);
      } else {
        setActiveConvId(null);
      }
    }
  };

  const handleBulkDeleteRequests = async (scope: "requests" | "hidden") => {
    const res = await fetch(`/api/conversations/requests?scope=${scope}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setActiveConvId(null);
      await loadConversations();
    }
  };

  if (!user) return null;

  const totalRequestCount = requests.length + hiddenRequests.length;

  const renderConversationRow = (conv: ConversationDTO) => {
    const peer = conv.otherUsers[0];
    if (!peer) return null;
    const isActive = conv.id === activeConvId;
    const isMyLast = conv.lastMessage?.senderId === user.id;
    const callPreview = formatCallRecordPreview(
      conv.lastMessage?.content,
      isMyLast,
      locale
    );
    const voicePreview = formatVoicePreview(conv.lastMessage?.content, locale);
    const rawPreview =
      callPreview
        ? callPreview
        : voicePreview
        ? voicePreview
        : conv.lastMessage?.messageType === "IMAGE"
        ? t.direct.sentPhoto
        : conv.lastMessage?.messageType === "STICKER"
        ? t.direct.sentSticker
        : conv.lastMessage?.messageType === "POST_SHARE"
        ? t.direct.sharedPost
        : conv.lastMessage?.content || t.direct.startChat;
    const preview = isMyLast && conv.lastMessage ? `${t.direct.youPrefix}${rawPreview}` : rawPreview;
    const displayName = getConversationTitle(conv);

    return (
      <div key={conv.id} className="px-2">
        <button
          type="button"
          onClick={() => setActiveConvId(conv.id)}
          className={`group w-full h-[72px] flex items-center justify-between gap-3 px-4 rounded-[12px] text-left transition-colors ${
            isActive ? "bg-[var(--ig-secondary-bg)]" : "hover:bg-[var(--ig-hover-bg)]"
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {conv.isGroup && conv.otherUsers.length > 1 ? (
              <div className="relative w-14 h-14 shrink-0">
                <div className="absolute top-0 left-0">
                  <UserAvatar src={conv.otherUsers[0].avatarUrl} alt={conv.otherUsers[0].username} size={40} />
                </div>
                <div className="absolute bottom-0 right-0 rounded-full ring-2 ring-[var(--ig-primary-bg)]">
                  <UserAvatar src={conv.otherUsers[1].avatarUrl} alt={conv.otherUsers[1].username} size={40} />
                </div>
              </div>
            ) : (
              <div className="relative shrink-0">
                <UserAvatar src={peer.avatarUrl} alt={peer.username} size={56} />
                {peer.isOnline && (
                  <span
                    aria-label={t.direct.onlineNow}
                    className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-[#1cd14f] border-2 border-[var(--ig-primary-bg)]"
                  />
                )}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[15px] leading-[20px] font-medium truncate">
                <span className={`truncate ${conv.unreadCount > 0 ? "font-bold" : ""}`}>
                  {displayName}
                </span>
                {!conv.isGroup && peer.isVerified && <VerifiedBadgeIcon size={13} className="shrink-0" />}
              </div>
              <div
                className={`flex items-center gap-1 text-[13px] mt-0.5 min-w-0 ${
                  conv.unreadCount > 0
                    ? "font-semibold text-[var(--ig-primary-text)]"
                    : "text-[var(--ig-secondary-text)]"
                }`}
              >
                <span className="truncate">
                  {conv.lastMessage || conv.unreadCount > 0 ? (
                    <EmojiText text={preview} size={15} />
                  ) : !conv.isGroup && peer.isOnline ? (
                    t.direct.onlineNow
                  ) : !conv.isGroup && peer.lastActiveAt ? (
                    fmt(t.direct.activeAgo, {
                      time: formatRelativeTime(peer.lastActiveAt, locale),
                    })
                  ) : (
                    <EmojiText text={preview} size={15} />
                  )}
                </span>
                {(conv.lastMessage || conv.unreadCount > 0) && (
                  <span className="shrink-0">
                    · {formatRelativeTime(conv.updatedAt, locale)}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="opacity-0 group-hover:opacity-100 text-[var(--ig-secondary-text)] transition-opacity">
              <EllipsisIcon size={18} />
            </span>
            {conv.unreadCount > 0 && (
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--ig-primary-button)] shrink-0" />
            )}
          </div>
        </button>
      </div>
    );
  };

  return (
    <div className="h-[100dvh] md:h-screen flex bg-[var(--ig-primary-bg)] overflow-hidden">
      {/* LEFT PANEL: Primary Inbox OR Message Requests OR Hidden Requests */}
      <div
        className={`w-full md:w-[300px] lg:w-[360px] xl:w-[400px] md:border-r border-[var(--ig-separator)] flex flex-col shrink-0 ${
          activeConvId ? "hidden md:flex" : "flex"
        }`}
      >
        {folderView === "inbox" ? (
          <>
            {/* Official 44px Mobile DM Header: <- back | centered username v | compose */}
            <header className="md:hidden ios-liquid-glass-header border-b border-[var(--ig-separator)]/35 shrink-0">
              <div className="h-[44px] px-4 flex items-center justify-between">
                <Link
                  href="/"
                  aria-label={t.more.back}
                  className="w-8 h-8 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
                >
                  <BackArrowIcon size={24} />
                </Link>
                <button
                  type="button"
                  onClick={() => setSwitcherOpen(true)}
                  className="flex items-center gap-1 font-bold text-[20px] leading-[28px] max-w-[72%] min-w-0 active:opacity-65"
                >
                  <span className="truncate leading-[28px] py-0.5 pl-1 -ml-1">{user.username}</span>
                  <ChevronDownIcon size={13} className="shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => setNewChatOpen(true)}
                  className="w-8 h-8 flex items-center justify-center active:opacity-60"
                  title={t.direct.newMessage}
                  aria-label={t.direct.newMessage}
                >
                  <NewMessageIcon size={24} />
                </button>
              </div>
            </header>

            {/* Desktop DM Header */}
            <div className="hidden md:flex pt-8 pb-3 px-6 items-center justify-between shrink-0">
              <button
                type="button"
                onClick={() => setSwitcherOpen(true)}
                className="flex items-center gap-1.5 font-bold text-[20px] leading-[28px] hover:opacity-75"
              >
                <span>{user.username}</span>
                <ChevronDownIcon size={16} />
              </button>
              <button
                type="button"
                onClick={() => setNewChatOpen(true)}
                className="p-1.5 hover:opacity-60"
                title={t.direct.newMessage}
                aria-label={t.direct.newMessage}
              >
                <NewMessageIcon size={24} />
              </button>
            </div>

            {/* Search Input */}
            <div className="px-4 md:px-5 pt-2 md:pt-0 pb-3">
              <div className="relative flex items-center">
                <span className="absolute left-3.5 text-[var(--ig-secondary-text)] pointer-events-none">
                  <SearchIcon size={16} />
                </span>
                <input
                  type="text"
                  name="dm-search"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder={t.direct.searchPlaceholder}
                  className="w-full h-[40px] pl-10 pr-4 rounded-full bg-[var(--ig-secondary-bg)] text-[14px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none"
                />
              </div>
            </div>

            {/* Official 2026 Interactive Notes Tray (Own Note + Followed Creators' Notes) */}
            <div
              onWheel={(e) => {
                if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                  e.currentTarget.scrollLeft += e.deltaY;
                }
              }}
              className="px-4 md:px-5 pt-3 pb-3 flex items-start gap-4 overflow-x-auto no-scrollbar shrink-0"
            >
              {/* Own Note Button */}
              <button
                type="button"
                onClick={() => {
                  setViewingPeerNote(null);
                  setNoteModalOpen(true);
                }}
                className="flex flex-col items-center w-[94px] shrink-0 relative pt-8 group cursor-pointer"
              >
                <div
                  className={`absolute top-0 left-1/2 -translate-x-1/2 w-[94px] bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)] text-[12px] leading-[15px] px-2.5 py-2 rounded-[14px] shadow-md text-center z-10 overflow-visible transition-transform group-hover:scale-[1.03] ${
                    myNote ? "text-[var(--ig-primary-text)] font-medium" : "text-[var(--ig-secondary-text)]"
                  }`}
                >
                  <span className="line-clamp-2 block">
                    {myNote ? myNote.text : t.direct.shareNote}
                  </span>
                  <span className="absolute -bottom-1 left-4 w-2.5 h-2.5 rounded-full bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)]" />
                  <span className="absolute -bottom-2.5 left-6 w-1.5 h-1.5 rounded-full bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)]" />
                </div>
                <div
                  className={`rounded-full p-[2px] ${
                    myNote?.audience === "close_friends" ? "ring-2 ring-emerald-500" : ""
                  }`}
                >
                  <UserAvatar src={user.avatarUrl} alt={user.username} size={74} />
                </div>
                <span className="text-[12px] text-[var(--ig-secondary-text)] mt-1.5 truncate w-full text-center">
                  {t.direct.yourNote}
                </span>
              </button>

              {/* Followed Users' Active 24h Notes */}
              {peerNotes.map((note) => (
                <button
                  key={note.user.id}
                  type="button"
                  onClick={() => {
                    setViewingPeerNote(note);
                    setNoteModalOpen(true);
                  }}
                  className="flex flex-col items-center w-[94px] shrink-0 relative pt-8 group cursor-pointer"
                >
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[94px] bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)] text-[var(--ig-primary-text)] text-[12px] leading-[15px] font-medium px-2.5 py-2 rounded-[14px] shadow-md text-center z-10 overflow-visible transition-transform group-hover:scale-[1.03]">
                    <span className="line-clamp-2 block">{note.text}</span>
                    <span className="absolute -bottom-1 left-4 w-2.5 h-2.5 rounded-full bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)]" />
                    <span className="absolute -bottom-2.5 left-6 w-1.5 h-1.5 rounded-full bg-[var(--ig-elevated-bg)] border border-[var(--ig-subtle-border)]" />
                  </div>
                  <div
                    className={`rounded-full p-[2px] ${
                      note.audience === "close_friends" ? "ring-2 ring-emerald-500" : ""
                    }`}
                  >
                    <UserAvatar src={note.user.avatarUrl} alt={note.user.username} size={74} />
                  </div>
                  <span className="text-[12px] text-[var(--ig-primary-text)] mt-1.5 truncate w-full text-center">
                    {note.user.fullName || note.user.username}
                  </span>
                </button>
              ))}
            </div>

            {/* Section Row: 消息 | 陌生消息 (interactive!) */}
            <div className="px-4 md:px-6 py-2.5 flex items-center justify-between shrink-0">
              <span className="font-bold text-[16px]">{t.direct.messages}</span>
              <button
                type="button"
                onClick={() => {
                  setFolderView("requests");
                  setActiveConvId(null);
                }}
                className="text-[14px] font-semibold text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)] transition-colors cursor-pointer"
              >
                {t.direct.requests}
                {totalRequestCount > 0 ? ` (${totalRequestCount})` : ""}
              </button>
            </div>

            {/* Primary Conversations List */}
            <div className="flex-1 overflow-y-auto pb-[calc(16px+env(safe-area-inset-bottom,0px))] md:pb-4">
              {loadingConvs ? (
                <div className="px-6 space-y-4 py-3">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="flex items-center gap-3">
                      <div className="w-14 h-14 rounded-full ig-skeleton" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3.5 w-28 rounded ig-skeleton" />
                        <div className="h-3 w-44 rounded ig-skeleton" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : filteredList.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-[var(--ig-secondary-text)]">
                  {t.direct.emptyList}
                </div>
              ) : (
                filteredList.map(renderConversationRow)
              )}
            </div>
          </>
        ) : folderView === "requests" ? (
          /* OFFICIAL MESSAGE REQUESTS VIEW (`<- 陌生消息`) */
          <>
            <div className="safe-pt md:pt-0 shrink-0">
              <div className="h-[52px] md:h-[68px] px-4 md:px-5 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setFolderView("inbox");
                    setActiveConvId(null);
                  }}
                  aria-label={t.more.back}
                  className="w-8 h-8 -ml-1 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
                >
                  <BackArrowIcon size={24} />
                </button>
                <h2 className="text-[20px] leading-[26px] font-bold text-[var(--ig-primary-text)]">
                  {t.direct.requests}
                </h2>
              </div>
            </div>

            {/* Official Hidden Requests Drill-Down Row */}
            <button
              type="button"
              onClick={() => {
                setFolderView("hidden_requests");
                setActiveConvId(null);
              }}
              className="flex items-center justify-between w-full px-4 md:px-6 py-3 hover:bg-[var(--ig-hover-bg)] transition-colors shrink-0"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-full bg-[var(--ig-secondary-bg)] flex items-center justify-center text-[var(--ig-primary-text)] shrink-0">
                  <SettingsHideStoryIcon size={22} />
                </div>
                <span className="text-[15px] font-normal text-[var(--ig-primary-text)]">
                  {t.direct.hiddenRequests}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[var(--ig-secondary-text)]">
                {hiddenRequests.length > 0 && (
                  <span className="text-[14px]">{hiddenRequests.length}</span>
                )}
                <SettingsRightChevronIcon size={16} />
              </div>
            </button>

            <div className="flex-1 overflow-y-auto">
              {requests.length === 0 ? (
                <div className="px-5 py-8 text-[14px] leading-[20px] text-[var(--ig-secondary-text)]">
                  {t.direct.requestsEmptyDesc}
                </div>
              ) : (
                requests.map(renderConversationRow)
              )}
            </div>

            {/* Official Fixed Bottom Red Delete All Bar */}
            <div className="border-t border-[var(--ig-separator)] safe-pb shrink-0">
              <div className="h-[52px] flex items-center justify-center">
                <button
                  type="button"
                  disabled={requests.length === 0}
                  onClick={() => handleBulkDeleteRequests("requests")}
                  className="text-[15px] font-medium text-[var(--ig-destructive)] disabled:opacity-45 hover:opacity-80 cursor-pointer disabled:cursor-default"
                >
                  {t.direct.deleteAllCount.replace("{count}", String(requests.length))}
                </button>
              </div>
            </div>
          </>
        ) : (
          /* OFFICIAL HIDDEN REQUESTS VIEW (`<- 隐藏的陌生消息`) */
          <>
            <div className="safe-pt md:pt-0 shrink-0">
              <div className="h-[52px] md:h-[68px] px-4 md:px-5 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setFolderView("requests");
                    setActiveConvId(null);
                  }}
                  aria-label={t.more.back}
                  className="w-8 h-8 -ml-1 flex items-center justify-center text-[var(--ig-primary-text)] active:opacity-60"
                >
                  <BackArrowIcon size={24} />
                </button>
                <h2 className="text-[20px] leading-[26px] font-bold text-[var(--ig-primary-text)]">
                  {t.direct.hiddenRequests}
                </h2>
              </div>
            </div>

            <div className="px-5 pb-3 text-center text-[13px] leading-[18px] text-[var(--ig-secondary-text)] shrink-0">
              {t.direct.hiddenRequestsDesc}
            </div>

            <div className="flex-1 overflow-y-auto">
              {hiddenRequests.length === 0 ? (
                <div className="px-5 py-10 text-center text-[14px] text-[var(--ig-secondary-text)]">
                  {t.direct.requestsEmptyDesc}
                </div>
              ) : (
                hiddenRequests.map(renderConversationRow)
              )}
            </div>

            {/* Official Fixed Bottom Red Delete Count Bar */}
            <div className="border-t border-[var(--ig-separator)] safe-pb shrink-0">
              <div className="h-[52px] flex items-center justify-center">
                <button
                  type="button"
                  disabled={hiddenRequests.length === 0}
                  onClick={() => handleBulkDeleteRequests("hidden")}
                  className="text-[15px] font-medium text-[var(--ig-destructive)] disabled:opacity-45 hover:opacity-80 cursor-pointer disabled:cursor-default"
                >
                  {t.direct.deleteCount.replace("{count}", String(hiddenRequests.length))}
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* RIGHT PANEL: Chat Thread (or Empty State on Desktop) */}
      <div
        className={`flex-1 flex flex-col min-w-0 ${
          activeConvId ? "flex" : "hidden md:flex"
        }`}
      >
        {!activeConv || !activePeer ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
            <DirectEmptyPlaneIcon size={96} className="mb-4 text-[var(--ig-primary-text)]" />
            <h2 className="text-[20px] font-bold mb-1">{t.direct.yourMessages}</h2>
            <p className="text-sm text-[var(--ig-secondary-text)] mb-5">
              {t.direct.emptyDesc}
            </p>
            <button
              type="button"
              onClick={() => setNewChatOpen(true)}
              className="h-[34px] px-4 rounded-[8px] bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-white text-[14px] font-semibold"
            >
              {t.direct.sendMessage}
            </button>
          </div>
        ) : (
          <>
            {/* Mobile Thread Header (Liquid Glass + subtle border-b + safe-area top padding) */}
            <header className="md:hidden ios-liquid-glass-header border-b border-[var(--ig-separator)]/40 shrink-0 relative z-20">
              <div className="h-[56px] px-4 flex items-center justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveConvId(null)}
                    aria-label={t.more.back}
                    className="p-1 -ml-1 text-[var(--ig-primary-text)] active:opacity-60 shrink-0"
                  >
                    <BackArrowIcon size={22} />
                  </button>
                  <Link
                    href={`/${encodeURIComponent(activePeer.username)}`}
                    className="flex items-center gap-3 min-w-0"
                  >
                    {activeConv.isGroup && activeConv.otherUsers.length > 1 ? (
                      <div className="relative w-10 h-10 shrink-0">
                        <div className="absolute top-0 left-0">
                          <UserAvatar src={activeConv.otherUsers[0].avatarUrl} alt={activeConv.otherUsers[0].username} size={28} />
                        </div>
                        <div className="absolute bottom-0 right-0 rounded-full ring-2 ring-[var(--ig-primary-bg)]">
                          <UserAvatar src={activeConv.otherUsers[1].avatarUrl} alt={activeConv.otherUsers[1].username} size={28} />
                        </div>
                      </div>
                    ) : (
                      <UserAvatar
                        src={activePeer.avatarUrl}
                        alt={activePeer.username}
                        size={38}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 font-semibold text-[15px] leading-[20px] truncate">
                        <span className="truncate">{getConversationTitle(activeConv)}</span>
                        {!activeConv.isGroup && activePeer.isVerified && (
                          <VerifiedBadgeIcon size={14} className="shrink-0" />
                        )}
                      </div>
                      {!activeConv.isGroup && (
                        <div className="text-xs text-[var(--ig-secondary-text)] truncate flex items-center gap-1.5">
                          {activePeer.isOnline && (
                            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                          )}
                          <span className="truncate">
                            {peerTyping
                              ? t.direct.typing
                              : activePeer.isOnline
                              ? t.direct.onlineNow
                              : activePeer.lastActiveAt
                              ? fmt(t.direct.activeAgo, {
                                  time: formatRelativeTime(activePeer.lastActiveAt, locale),
                                })
                              : activePeer.username}
                          </span>
                        </div>
                      )}
                    </div>
                  </Link>
                </div>

                <div ref={mobileInfoMenuRef} className="flex items-center gap-1 shrink-0 relative">
                  <button
                    type="button"
                    onClick={() => setCallState("audio")}
                    aria-label={t.direct.audioCall}
                    className="w-9 h-9 rounded-full hover:bg-[var(--ig-hover-bg)] flex items-center justify-center text-[var(--ig-primary-text)]"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCallState("video")}
                    aria-label={t.direct.videoCall}
                    className="w-9 h-9 rounded-full hover:bg-[var(--ig-hover-bg)] flex items-center justify-center text-[var(--ig-primary-text)]"
                  >
                    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="23 7 16 12 23 17 23 7" />
                      <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInfoOpen((o) => !o)}
                    aria-label="Conversation info"
                    className="w-9 h-9 rounded-full hover:bg-[var(--ig-hover-bg)] flex items-center justify-center text-[var(--ig-primary-text)]"
                  >
                    <SettingsMoreInfoIcon size={22} />
                  </button>

                  {infoOpen && (
                    <div
                      className="absolute right-0 top-[44px] w-[220px] rounded-[12px] bg-[var(--ig-menu-bg)] border border-[var(--ig-subtle-border)] py-1.5 z-30"
                      style={{ boxShadow: "var(--ig-shadow)" }}
                    >
                      <Link
                        href={`/${encodeURIComponent(activePeer.username)}`}
                        onClick={() => setInfoOpen(false)}
                        className="block px-4 py-2.5 text-[14px] hover:bg-[var(--ig-hover-bg)]"
                      >
                        {t.direct.viewProfile}
                      </Link>
                      {!isActiveRequest && (
                        <button
                          type="button"
                          onClick={() => handleRequestAction(activeConv.id, "hide")}
                          className="block w-full text-left px-4 py-2.5 text-[14px] hover:bg-[var(--ig-hover-bg)]"
                        >
                          {t.direct.moveToHidden}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRequestAction(activeConv.id, "delete")}
                        className="block w-full text-left px-4 py-2.5 text-[14px] font-semibold text-[var(--ig-destructive)] hover:bg-[var(--ig-hover-bg)]"
                      >
                        {t.direct.deleteChat}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </header>

            {/* Desktop Thread Header */}
            <div className="hidden md:flex h-[75px] px-5 border-b border-[var(--ig-separator)] items-center justify-between shrink-0 relative">
              <div className="flex items-center gap-3 min-w-0">
                <Link
                  href={`/${encodeURIComponent(activePeer.username)}`}
                  className="flex items-center gap-3 min-w-0"
                >
                  {activeConv.isGroup && activeConv.otherUsers.length > 1 ? (
                    <div className="relative w-11 h-11 shrink-0">
                      <div className="absolute top-0 left-0">
                        <UserAvatar src={activeConv.otherUsers[0].avatarUrl} alt={activeConv.otherUsers[0].username} size={32} />
                      </div>
                      <div className="absolute bottom-0 right-0 rounded-full ring-2 ring-[var(--ig-primary-bg)]">
                        <UserAvatar src={activeConv.otherUsers[1].avatarUrl} alt={activeConv.otherUsers[1].username} size={32} />
                      </div>
                    </div>
                  ) : (
                    <UserAvatar
                      src={activePeer.avatarUrl}
                      alt={activePeer.username}
                      size={44}
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 font-semibold text-[16px] leading-[22px] truncate">
                      <span className="truncate">{getConversationTitle(activeConv)}</span>
                      {!activeConv.isGroup && activePeer.isVerified && (
                        <VerifiedBadgeIcon size={14} className="shrink-0" />
                      )}
                    </div>
                    {!activeConv.isGroup && (
                      <div className="text-xs text-[var(--ig-secondary-text)] truncate flex items-center gap-1.5">
                        {activePeer.isOnline && (
                          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                        )}
                        <span className="truncate">
                          {peerTyping
                            ? t.direct.typing
                            : activePeer.isOnline
                            ? t.direct.onlineNow
                            : activePeer.lastActiveAt
                            ? fmt(t.direct.activeAgo, {
                                time: formatRelativeTime(activePeer.lastActiveAt, locale),
                              })
                            : activePeer.username}
                        </span>
                      </div>
                    )}
                  </div>
                </Link>
              </div>

              <div ref={desktopInfoMenuRef} className="flex items-center gap-1.5 shrink-0 relative">
                <button
                  type="button"
                  onClick={() => setCallState("audio")}
                  aria-label={t.direct.audioCall}
                  className="w-9 h-9 rounded-full hover:bg-[var(--ig-hover-bg)] flex items-center justify-center text-[var(--ig-primary-text)]"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => setCallState("video")}
                  aria-label={t.direct.videoCall}
                  className="w-9 h-9 rounded-full hover:bg-[var(--ig-hover-bg)] flex items-center justify-center text-[var(--ig-primary-text)]"
                >
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="23 7 16 12 23 17 23 7" />
                    <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => setInfoOpen((o) => !o)}
                  aria-label="Conversation info"
                  className="w-9 h-9 rounded-full hover:bg-[var(--ig-hover-bg)] flex items-center justify-center text-[var(--ig-primary-text)]"
                >
                  <SettingsMoreInfoIcon size={22} />
                </button>

                {/* Conversation Info Dropdown */}
                {infoOpen && (
                  <div
                    className="absolute right-0 top-[44px] w-[220px] rounded-[12px] bg-[var(--ig-menu-bg)] border border-[var(--ig-subtle-border)] py-1.5 z-30"
                    style={{ boxShadow: "var(--ig-shadow)" }}
                  >
                    <Link
                      href={`/${encodeURIComponent(activePeer.username)}`}
                      onClick={() => setInfoOpen(false)}
                      className="block px-4 py-2.5 text-[14px] hover:bg-[var(--ig-hover-bg)]"
                    >
                      {t.direct.viewProfile}
                    </Link>
                    {!isActiveRequest && (
                      <button
                        type="button"
                        onClick={() => handleRequestAction(activeConv.id, "hide")}
                        className="block w-full text-left px-4 py-2.5 text-[14px] hover:bg-[var(--ig-hover-bg)]"
                      >
                        {t.direct.moveToHidden}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRequestAction(activeConv.id, "delete")}
                      className="block w-full text-left px-4 py-2.5 text-[14px] font-semibold text-[var(--ig-destructive)] hover:bg-[var(--ig-hover-bg)]"
                    >
                      {t.direct.deleteChat}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Messages Scroll Area */}
            <div className="flex-1 overflow-y-auto px-4 md:px-5 py-6 space-y-3">
              <div className="flex flex-col items-center text-center pb-8 pt-2">
                <UserAvatar
                  src={activePeer.avatarUrl}
                  alt={activePeer.username}
                  size={84}
                />
                <div className="font-semibold text-[18px] mt-3">
                  {getConversationTitle(activeConv)}
                </div>
                {!activeConv.isGroup && (
                  <div className="text-sm text-[var(--ig-secondary-text)] mb-3">
                    {activePeer.username} · Folio
                  </div>
                )}
                <Link
                  href={`/${encodeURIComponent(activePeer.username)}`}
                  className="mt-2 px-4 py-1.5 rounded-lg bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-sm font-semibold"
                >
                  {t.direct.viewProfile}
                </Link>
              </div>

              {loadingMsgs ? (
                <div className="text-center text-xs text-[var(--ig-secondary-text)]">
                  {t.direct.loadingMessages}
                </div>
              ) : (
                (() => {
                  const peerReadMs = peerLastReadAt ? new Date(peerLastReadAt).getTime() : 0;
                  let lastSeenMineId: string | null = null;
                  if (peerReadMs > 0) {
                    for (let i = messages.length - 1; i >= 0; i--) {
                      const msg = messages[i];
                      if (msg.senderId === user.id && new Date(msg.createdAt).getTime() <= peerReadMs) {
                        lastSeenMineId = msg.id;
                        break;
                      }
                    }
                  }
                  return messages.map((m, idx) => {
                    const isMine = m.senderId === user.id;
                    const prevMsg = messages[idx - 1];
                    const nextMsg = messages[idx + 1];
                    const curTime = new Date(m.createdAt).getTime();
                    const sameAsPrev = Boolean(
                      prevMsg &&
                        prevMsg.senderId === m.senderId &&
                        curTime - new Date(prevMsg.createdAt).getTime() < 5 * 60_000
                    );
                    const sameAsNext = Boolean(
                      nextMsg &&
                        nextMsg.senderId === m.senderId &&
                        new Date(nextMsg.createdAt).getTime() - curTime < 5 * 60_000
                    );
                    const reactionEntries = Object.values(m.reactions || {});
                    const reactionList =
                      reactionEntries.length > 0
                        ? Array.from(new Set(reactionEntries))
                        : m.isLiked
                        ? ["❤️"]
                        : [];
                    const voicePayload =
                      Boolean(m.mediaUrl) ? parseVoicePayload(m.content) : null;
                    const isVoiceMsg = Boolean(voicePayload);
                    const voiceDuration = voicePayload?.durationSec || 1;
                    const voiceTranscript = voicePayload?.transcript || "";

                    return (
                      <div
                        key={m.id}
                        className={`${sameAsPrev ? "mt-1" : "mt-3.5"} ${
                          reactionList.length > 0 ? "mb-3.5" : ""
                        }`}
                      >
                        <div
                          className={`group flex items-end gap-2 ${
                            isMine ? "justify-end" : "justify-start"
                          }`}
                        >
                          {!isMine && (
                            <div className="w-[30px] shrink-0 mb-[1px] flex justify-center">
                              {!sameAsNext ? (
                                <UserAvatar
                                  src={m.sender.avatarUrl}
                                  alt={m.sender.username}
                                  size={30}
                                />
                              ) : null}
                            </div>
                          )}

                          {isMine && (
                            <div
                              className={`${
                                reactMenuMsgId === m.id
                                  ? "opacity-100"
                                  : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                              } flex items-center transition-opacity self-center`}
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReactMenuMsgId((prev) => (prev === m.id ? null : m.id));
                                }}
                                className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                                title={locale.startsWith("zh") ? "更多操作" : "More actions"}
                                aria-label="Message actions"
                              >
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                                  <circle cx="5" cy="12" r="2" />
                                  <circle cx="12" cy="12" r="2" />
                                  <circle cx="19" cy="12" r="2" />
                                </svg>
                              </button>
                            </div>
                          )}

                          <div
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setReactMenuMsgId((prev) => (prev === m.id ? null : m.id));
                            }}
                            onClick={(e) => {
                              if (reactMenuMsgId === m.id) {
                                e.stopPropagation();
                                setReactMenuMsgId(null);
                              } else {
                                setSelectedMsgId((prev) => (prev === m.id ? null : m.id));
                              }
                            }}
                            onTouchStart={() => {
                              if (msgLongPressRef.current) clearTimeout(msgLongPressRef.current);
                              msgLongPressRef.current = setTimeout(() => {
                                setReactMenuMsgId(m.id);
                              }, 420);
                            }}
                            onTouchEnd={() => {
                              if (msgLongPressRef.current) {
                                clearTimeout(msgLongPressRef.current);
                                msgLongPressRef.current = null;
                              }
                            }}
                            onDoubleClick={() => reactToMessage(m.id, "❤️")}
                            title={t.direct.doubleClickLike}
                            className="relative max-w-[78%] sm:max-w-[68%] cursor-pointer select-text"
                          >
                            {/* WeChat-Style Dark Popover Action Menu */}
                            {reactMenuMsgId === m.id && (() => {
                              const canCopyText =
                                m.messageType === "TEXT" &&
                                Boolean(m.content) &&
                                !isVoiceMsg &&
                                !parseCallRecord(m.content);
                              const placeBelow = idx === 0;
                              return (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className={`absolute ${
                                    placeBelow ? "top-full mt-2.5" : "bottom-full mb-2.5"
                                  } ${
                                    isMine ? "right-0" : "left-0"
                                  } z-40 rounded-[12px] bg-[#2c2c2e] text-white shadow-[0_10px_30px_rgba(0,0,0,0.45)] border border-white/10 px-2.5 py-2 whitespace-nowrap`}
                                >
                                  {/* Row 1: Quick Emoji Reactions */}
                                  <div className="flex items-center justify-center gap-0.5 pb-1.5">
                                    {REACTION_EMOJIS.map((em) => (
                                      <button
                                        key={em}
                                        type="button"
                                        onClick={() => reactToMessage(m.id, em)}
                                        className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center active:scale-90 hover:scale-115 transition-transform shrink-0"
                                      >
                                        <HiFiEmoji emoji={em} size={20} />
                                      </button>
                                    ))}
                                  </div>

                                  <div className="h-[1px] bg-white/10 -mx-1 mb-1.5" />

                                  {/* Row 2: WeChat Icon-Over-Label Actions */}
                                  <div className="flex items-center justify-around gap-1">
                                    {canCopyText && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (m.content) {
                                            navigator.clipboard?.writeText(m.content).catch(() => {});
                                          }
                                          setReactMenuMsgId(null);
                                        }}
                                        className="min-w-[52px] px-2 py-1.5 rounded-lg hover:bg-white/10 active:bg-white/15 flex flex-col items-center gap-1 transition-colors"
                                      >
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                                        </svg>
                                        <span className="text-[11px] leading-none text-white/95">
                                          {locale.startsWith("zh") ? "复制" : "Copy"}
                                        </span>
                                      </button>
                                    )}

                                    {isVoiceMsg && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReactMenuMsgId(null);
                                          void handleToggleVoiceTranscript(
                                            m.id,
                                            m.mediaUrl,
                                            voiceTranscript
                                          );
                                        }}
                                        className="min-w-[52px] px-2 py-1.5 rounded-lg hover:bg-white/10 active:bg-white/15 flex flex-col items-center gap-1 transition-colors"
                                      >
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                          <path d="M4 7V4h16v3" />
                                          <path d="M9 20h6" />
                                          <path d="M12 4v16" />
                                        </svg>
                                        <span className="text-[11px] leading-none text-white/95">
                                          {voiceTranscripts[m.id]?.open
                                            ? locale.startsWith("zh")
                                              ? "收起文字"
                                              : "Hide text"
                                            : locale.startsWith("zh")
                                            ? "转文字"
                                            : "To text"}
                                        </span>
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReplyTarget(m);
                                        setReactMenuMsgId(null);
                                        chatInputRef.current?.focus();
                                      }}
                                      className="min-w-[52px] px-2 py-1.5 rounded-lg hover:bg-white/10 active:bg-white/15 flex flex-col items-center gap-1 transition-colors"
                                    >
                                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                        <polyline points="9 14 4 9 9 4" />
                                        <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
                                      </svg>
                                      <span className="text-[11px] leading-none text-white/95">
                                        {locale.startsWith("zh") ? "引用" : t.direct.replyAction}
                                      </span>
                                    </button>

                                    {isMine && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReactMenuMsgId(null);
                                          void handleUnsendMessage(m.id);
                                        }}
                                        className="min-w-[52px] px-2 py-1.5 rounded-lg hover:bg-white/10 active:bg-white/15 flex flex-col items-center gap-1 transition-colors"
                                      >
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                          <path d="M3 7v6h6" />
                                          <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
                                        </svg>
                                        <span className="text-[11px] leading-none text-white/95">
                                          {t.direct.unsend}
                                        </span>
                                      </button>
                                    )}
                                  </div>

                                  {/* Pointer Triangle */}
                                  <span
                                    aria-hidden="true"
                                    className={`absolute ${
                                      placeBelow
                                        ? "-top-[5px] border-t border-l"
                                        : "-bottom-[5px] border-b border-r"
                                    } ${
                                      isMine ? "right-5" : "left-5"
                                    } w-2.5 h-2.5 bg-[#2c2c2e] border-white/10 rotate-45`}
                                  />
                                </div>
                              );
                            })()}

                            {/* Quoted Reply Preview Block */}
                            {m.replyTo && (
                              <div
                                className={`mb-1 px-3 py-1.5 rounded-2xl text-[12px] border-l-2 border-[var(--ig-primary-button)] bg-[var(--ig-secondary-bg)]/80 text-[var(--ig-secondary-text)] truncate max-w-full`}
                              >
                                <span className="font-semibold text-[var(--ig-primary-text)] mr-1">
                                  @{m.replyTo.senderUsername}
                                </span>
                                <span>
                                  {m.replyTo.content?.startsWith("__VOICE__:") ? (
                                    t.direct.voiceMessage
                                  ) : parseCallRecord(m.replyTo.content) ? (
                                    formatCallRecordPreview(
                                      m.replyTo.content,
                                      m.replyTo.senderUsername === user.username,
                                      locale
                                    )
                                  ) : m.replyTo.content ? (
                                    <EmojiText text={m.replyTo.content} size={14} />
                                  ) : (
                                    m.replyTo.messageType
                                  )}
                                </span>
                              </div>
                            )}

                            {m.messageType === "HEART" ? (
                              <div className="py-1 ig-sticker-pop">
                                <HiFiEmoji emoji="❤️" size={42} />
                              </div>
                            ) : m.messageType === "STICKER" && m.content ? (
                              <div className="py-1 ig-sticker-pop">
                                <StickerArtwork stickerId={m.content} size={120} />
                              </div>
                            ) : isVoiceMsg && m.mediaUrl ? (
                              <VoiceMessageBubble
                                src={m.mediaUrl}
                                durationSec={voiceDuration}
                                isMine={isMine}
                                locale={locale}
                                transcriptState={voiceTranscripts[m.id]}
                                onCollapseTranscript={() =>
                                  setVoiceTranscripts((prev) => ({
                                    ...prev,
                                    [m.id]: {
                                      ...(prev[m.id] || { loading: false, text: "" }),
                                      open: false,
                                    },
                                  }))
                                }
                              />
                            ) : m.messageType === "IMAGE" && m.mediaUrl ? (
                              <button
                                type="button"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  setLightboxImageUrl(m.mediaUrl);
                                }}
                                className="block rounded-2xl overflow-hidden border border-[var(--ig-separator)] hover:opacity-95 transition-opacity"
                              >
                                <img
                                  src={m.mediaUrl}
                                  alt="Attachment"
                                  className="max-w-[260px] max-h-[320px] object-cover block"
                                />
                              </button>
                            ) : m.messageType === "POST_SHARE" && m.sharedPost ? (
                              <button
                                type="button"
                                onClick={() => openPostModal(m.sharedPost!.id)}
                                className="w-[240px] rounded-2xl overflow-hidden border border-[var(--ig-separator)] bg-[var(--ig-elevated-bg)] text-left block"
                              >
                                <div className="flex items-center gap-2 px-3 py-2">
                                  <UserAvatar
                                    src={m.sharedPost.authorAvatar}
                                    alt={m.sharedPost.authorUsername}
                                    size={22}
                                  />
                                  <span className="text-xs font-semibold truncate">
                                    {m.sharedPost.authorUsername}
                                  </span>
                                </div>
                                <img
                                  src={m.sharedPost.thumbnailUrl}
                                  alt="Shared post"
                                  className="w-full aspect-[3/4] object-cover"
                                />
                                {m.content && (
                                  <div className="px-3 py-2 text-xs text-[var(--ig-secondary-text)] truncate">
                                    {m.content}
                                  </div>
                                )}
                              </button>
                            ) : parseCallRecord(m.content) ? (
                              (() => {
                                const callRec = parseCallRecord(m.content)!;
                                const info = getCallRecordDisplay(callRec, isMine, locale);
                                const callIcon =
                                  callRec.mode === "video" ? (
                                    <svg
                                      width="18"
                                      height="18"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="1.8"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      className={`shrink-0 ${
                                        info.isAlert && !isMine ? "text-[#ED4956]" : "opacity-90"
                                      }`}
                                    >
                                      {isMine ? (
                                        <>
                                          <rect x="8" y="6" width="14" height="12" rx="2.2" />
                                          <polygon points="2 8.5 8 12 2 15.5 2 8.5" />
                                        </>
                                      ) : (
                                        <>
                                          <rect x="2" y="6" width="14" height="12" rx="2.2" />
                                          <polygon points="22 8.5 16 12 22 15.5 22 8.5" />
                                        </>
                                      )}
                                    </svg>
                                  ) : (
                                    <svg
                                      width="16"
                                      height="16"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="1.85"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      className={`shrink-0 ${
                                        info.isAlert && !isMine ? "text-[#ED4956]" : "opacity-90"
                                      }`}
                                    >
                                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                                    </svg>
                                  );
                                return (
                                  <button
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      setCallState(callRec.mode);
                                    }}
                                    title={info.title}
                                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-[20px] text-[14px] leading-[20px] whitespace-nowrap transition-opacity hover:opacity-90 active:scale-[0.98] ${
                                      isMine
                                        ? "rounded-br-[6px] bg-[var(--ig-message-self)] text-white"
                                        : "rounded-bl-[6px] bg-[var(--ig-message-other)] text-[var(--ig-primary-text)] border border-[var(--ig-subtle-border)]/35"
                                    }`}
                                  >
                                    {!isMine && callIcon}
                                    <span className="tabular-nums font-normal">
                                      {info.subtitle}
                                    </span>
                                    {isMine && callIcon}
                                  </button>
                                );
                              })()
                            ) : (
                              <div
                                className={`px-3.5 py-2 rounded-[20px] min-w-[36px] text-[14px] leading-[20px] break-words ${
                                  (m.content || "").trim().length <= 2 && m.messageType !== "STORY_REPLY"
                                    ? "text-center"
                                    : ""
                                } ${
                                  isMine
                                    ? "rounded-br-[6px] bg-[var(--ig-message-self)] text-white"
                                    : "rounded-bl-[6px] bg-[var(--ig-message-other)] text-[var(--ig-primary-text)]"
                                }`}
                              >
                                {m.messageType === "STORY_REPLY" && (
                                  <div className="text-[11px] opacity-80 mb-1">
                                    {t.direct.repliedToStory}
                                  </div>
                                )}
                                <EmojiText text={m.content || ""} size={18} />
                              </div>
                            )}

                            {reactionList.length > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReactMenuMsgId((prev) => (prev === m.id ? null : m.id));
                                }}
                                className={`absolute -bottom-3 ${
                                  isMine ? "left-2.5" : "right-2.5"
                                } z-10 bg-[var(--ig-elevated-bg)] ring-2 ring-[var(--ig-primary-bg)] border border-[var(--ig-separator)]/70 rounded-full px-1.5 py-0.5 text-[11px] shadow-sm flex items-center gap-0.5`}
                              >
                                <span className="inline-flex items-center gap-0.5">
                                  {reactionList.slice(0, 3).map((re, rIdx) => (
                                    <HiFiEmoji key={rIdx} emoji={re} size={14} />
                                  ))}
                                </span>
                                {reactionEntries.length > 1 && (
                                  <span className="text-[10px] font-semibold text-[var(--ig-secondary-text)]">
                                    {reactionEntries.length}
                                  </span>
                                )}
                              </button>
                            )}
                          </div>

                          {!isMine && (
                            <div
                              className={`${
                                reactMenuMsgId === m.id
                                  ? "opacity-100"
                                  : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                              } flex items-center transition-opacity self-center`}
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReactMenuMsgId((prev) => (prev === m.id ? null : m.id));
                                }}
                                className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                                title={locale.startsWith("zh") ? "更多操作" : "More actions"}
                                aria-label="Message actions"
                              >
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                                  <circle cx="5" cy="12" r="2" />
                                  <circle cx="12" cy="12" r="2" />
                                  <circle cx="19" cy="12" r="2" />
                                </svg>
                              </button>
                            </div>
                          )}
                        </div>

                        {m.id === lastSeenMineId && (
                          <div className="text-right text-[11px] text-[var(--ig-secondary-text)] pr-1">
                            {t.direct.seen}
                          </div>
                        )}
                      </div>
                    );
                  });
                })()
              )}

              {peerTyping && (
                <div className="flex items-end gap-2.5">
                  <UserAvatar
                    src={activePeer.avatarUrl}
                    alt={activePeer.username}
                    size={34}
                  />
                  <div className="px-4 py-3 rounded-[22px] bg-[var(--ig-message-other)] flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--ig-secondary-text)] animate-bounce" style={{ animationDelay: "0ms" }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--ig-secondary-text)] animate-bounce" style={{ animationDelay: "150ms" }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--ig-secondary-text)] animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Bottom Bar: Official Request Decision Panel OR Normal Message Composer */}
            {isActiveRequest ? (
              <div className="border-t border-[var(--ig-separator)]/70 bg-[var(--ig-primary-bg)] safe-pb shrink-0 shadow-[0_-6px_24px_rgba(0,0,0,0.06)]">
                <div className="px-5 pt-4 pb-3.5 text-center space-y-1.5">
                  <div className="text-[15px] leading-[21px] font-semibold text-[var(--ig-primary-text)]">
                    {t.direct.acceptRequestTitle
                      .replace("{name}", activePeer.fullName || activePeer.username)
                      .replace("{username}", activePeer.username)}
                  </div>
                  <p className="text-[12.5px] leading-[18px] text-[var(--ig-secondary-text)] max-w-[340px] mx-auto">
                    {t.direct.acceptRequestDesc}
                  </p>
                </div>
                <div className="px-4 pb-4 grid grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleRequestAction(activeConv.id, "block")}
                    className="h-[42px] rounded-[12px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-hover-bg)] text-[14px] font-semibold text-[var(--ig-destructive)] active:scale-[0.98] transition-all"
                  >
                    {t.settings.blockedPage.block}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRequestAction(activeConv.id, "delete")}
                    className="h-[42px] rounded-[12px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-hover-bg)] text-[14px] font-semibold text-[var(--ig-destructive)] active:scale-[0.98] transition-all"
                  >
                    {t.feed.delete}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRequestAction(activeConv.id, "accept")}
                    className="h-[42px] rounded-[12px] bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-[14px] font-semibold text-white active:scale-[0.98] transition-all shadow-sm"
                  >
                    {t.direct.accept}
                  </button>
                </div>
              </div>
            ) : (
              <div ref={pickerPopoverRef} className="safe-pb shrink-0 bg-[var(--ig-primary-bg)]">
                <div className="relative px-4 md:px-5 py-3 md:py-3.5">
                {(uploadingPhoto || sendError) && (
                  <div
                    className={`mb-2 px-3 py-1.5 rounded-xl text-[12px] font-medium flex items-center justify-between ${
                      sendError
                        ? "bg-[var(--ig-destructive)]/12 text-[var(--ig-destructive)]"
                        : "bg-[var(--ig-secondary-bg)] text-[var(--ig-secondary-text)]"
                    }`}
                  >
                    <span>
                      {sendError ||
                        (uploadingMediaType === "voice"
                          ? locale === "zh-TW"
                            ? "正在傳送語音..."
                            : locale === "zh-CN"
                            ? "正在发送语音..."
                            : locale === "ja"
                            ? "音声を送信中..."
                            : locale === "ko"
                            ? "음성 메시지 전송 중..."
                            : "Sending voice message..."
                          : t.direct.uploadingPhoto)}
                    </span>
                    {sendError && (
                      <button
                        type="button"
                        onClick={() => setSendError(null)}
                        aria-label={t.feed.cancel}
                        className="ml-2 hover:opacity-70"
                      >
                        <CloseIcon size={12} />
                      </button>
                    )}
                  </div>
                )}

                {replyTarget && (
                  <div className="mb-2 px-3 py-2 rounded-xl bg-[var(--ig-secondary-bg)] flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--ig-primary-text)]">
                        {fmt(t.direct.replyingToMsg, { name: replyTarget.sender.username })}
                      </div>
                      <div className="text-[var(--ig-secondary-text)] truncate">
                        {replyTarget.content?.startsWith("__VOICE__:") ? (
                          t.direct.voiceMessage
                        ) : parseCallRecord(replyTarget.content) ? (
                          formatCallRecordPreview(
                            replyTarget.content,
                            replyTarget.sender.id === user.id,
                            locale
                          )
                        ) : replyTarget.messageType === "HEART" ? (
                          <EmojiText text="❤️" size={14} />
                        ) : replyTarget.messageType === "STICKER" ? (
                          locale.startsWith("zh") ? "[贴纸]" : "[Sticker]"
                        ) : replyTarget.messageType === "IMAGE" ? (
                          t.direct.sentPhoto
                        ) : replyTarget.messageType === "POST_SHARE" ? (
                          t.direct.sharedPost
                        ) : replyTarget.content ? (
                          <EmojiText text={replyTarget.content} size={14} />
                        ) : (
                          replyTarget.messageType
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyTarget(null)}
                      aria-label={t.feed.cancel}
                      className="p-1 text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
                    >
                      <CloseIcon size={12} />
                    </button>
                  </div>
                )}

                <ChatPickerPopover
                  open={pickerOpen}
                  tab={pickerTab}
                  onTabChange={setPickerTab}
                  onSelectEmoji={insertEmojiAtCursor}
                  onSelectSticker={(stickerId) =>
                    sendMessage({ stickerId, messageType: "STICKER" })
                  }
                  onSelectGif={(gifUrl) =>
                    sendMessage({ mediaUrl: gifUrl, messageType: "IMAGE" })
                  }
                  onClose={() => setPickerOpen(false)}
                />

                {isRecording ? (
                  <div className="flex items-center justify-between gap-3 min-h-[44px] rounded-full border border-red-500/60 bg-red-500/5 px-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-red-500">
                      <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                      <span>{t.direct.recordingVoice}</span>
                      <span className="tabular-nums">
                        {Math.floor(recordingSec / 60)}:
                        {recordingSec % 60 < 10 ? "0" : ""}
                        {recordingSec % 60}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => stopVoiceRecording(false)}
                        className="px-3 py-1 rounded-full text-xs font-semibold text-[var(--ig-secondary-text)] hover:bg-[var(--ig-hover-bg)]"
                      >
                        {t.feed.cancel}
                      </button>
                      <button
                        type="button"
                        onClick={() => stopVoiceRecording(true)}
                        className="px-3.5 py-1 rounded-full bg-[var(--ig-primary-button)] text-white text-xs font-semibold"
                      >
                        {t.direct.send}
                      </button>
                    </div>
                  </div>
                ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (isComposingRef.current) return;
                    if (inputText.trim()) {
                      sendMessage({ content: inputText.trim(), messageType: "TEXT" });
                    }
                  }}
                  className="flex items-center gap-2 sm:gap-3 w-full min-w-0 overflow-hidden min-h-[44px] rounded-full border border-[var(--ig-separator)] px-3 sm:px-4"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (pickerOpen && pickerTab === "emoji") {
                        setPickerOpen(false);
                      } else {
                        setPickerTab("emoji");
                        setPickerOpen(true);
                      }
                    }}
                    className={`shrink-0 hover:opacity-60 transition-opacity ${
                      pickerOpen && pickerTab === "emoji" ? "text-[var(--ig-primary-button)]" : ""
                    }`}
                    title={t.direct.emojiTab}
                    aria-label={t.direct.emojiTab}
                  >
                    <EmojiIcon size={22} />
                  </button>

                  <HiFiEmojiInput
                    ref={chatInputRef}
                    value={inputText}
                    onChange={(val) => {
                      setInputText(val);
                      if (val.trim()) notifyTyping();
                    }}
                    onSubmit={() => {
                      if (inputText.trim()) {
                        sendMessage({ content: inputText.trim(), messageType: "TEXT" });
                      }
                    }}
                    placeholder={t.direct.messagePlaceholder}
                    emojiSize={20}
                    className="text-sm py-2 text-[var(--ig-primary-text)]"
                    placeholderClassName="text-sm"
                  />

                  {inputText.trim().length > 0 ? (
                    <button
                      type="submit"
                      disabled={sending}
                      className="shrink-0 text-sm font-semibold text-[var(--ig-link-text)] hover:text-[var(--ig-link-hover)] disabled:opacity-45"
                    >
                      {t.direct.send}
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                      <input
                        ref={imageInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={startVoiceRecording}
                        disabled={uploadingPhoto || sending}
                        className="shrink-0 hover:opacity-60 disabled:opacity-40"
                        title={t.direct.voiceMessage}
                        aria-label={t.direct.voiceMessage}
                      >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                          <line x1="12" y1="19" x2="12" y2="23" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={() => requestAccess("gallery", () => imageInputRef.current?.click())}
                        disabled={uploadingPhoto || sending}
                        className="shrink-0 hover:opacity-60 disabled:opacity-40"
                        title={t.direct.sendPhoto}
                        aria-label={t.direct.sendPhoto}
                      >
                        <ImageUploadIcon size={21} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (pickerOpen && pickerTab === "sticker") {
                            setPickerOpen(false);
                          } else {
                            setPickerTab("sticker");
                            setPickerOpen(true);
                          }
                        }}
                        className={`shrink-0 hover:opacity-60 transition-opacity ${
                          pickerOpen && pickerTab === "sticker" ? "text-[var(--ig-primary-button)]" : ""
                        }`}
                        title={t.direct.stickerTab}
                        aria-label={t.direct.stickerTab}
                      >
                        <StickerIcon size={21} />
                      </button>
                      <button
                        type="button"
                        onClick={() => sendMessage({ messageType: "HEART" })}
                        disabled={sending}
                        className="shrink-0 hover:opacity-60 disabled:opacity-40"
                        title={t.direct.sendHeart}
                        aria-label={t.direct.sendHeart}
                      >
                        <HeartIcon size={21} />
                      </button>
                    </div>
                  )}
                </form>
                )}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Official Full-Screen (Mobile) / Modal (Desktop) New Message Picker */}
      <NewMessageModal
        open={newChatOpen}
        onClose={() => setNewChatOpen(false)}
        onStartChat={startConversationWithUsers}
      />

      {/* Official New Note Composer / Active Note Actions / Peer Note Reply */}
      <NoteComposerModal
        open={noteModalOpen}
        existingNote={myNote}
        viewingPeerNote={viewingPeerNote}
        onClose={() => {
          setNoteModalOpen(false);
          setViewingPeerNote(null);
        }}
        onNoteUpdated={(note) => setMyNote(note)}
        onReplyToPeerNote={handleReplyPeerNote}
      />

      <AccountSwitcherModal
        open={switcherOpen}
        onClose={() => setSwitcherOpen(false)}
      />

      {activePeer && activeConv && (
        <CallOverlayModal
          open={Boolean(callState)}
          mode={callState || "audio"}
          direction="outgoing"
          conversationId={activeConv.id}
          peerUserId={activePeer.id}
          peerName={activePeer.fullName || activePeer.username}
          peerUsername={activePeer.username}
          peerAvatar={activePeer.avatarUrl}
          onClose={(dur, reason, skipRecord) => {
            const callMode = callState;
            setCallState(null);
            if (callMode && !skipRecord) {
              void sendMessage({
                content: encodeCallRecord({
                  mode: callMode,
                  status: dur >= 1 ? "completed" : reason,
                  durationSec: dur,
                }),
                messageType: "TEXT",
              });
            }
          }}
        />
      )}

      {/* Full-Screen Chat Image Lightbox */}
      {lightboxImageUrl && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxImageUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImageUrl(null)}
            aria-label={t.feed.cancel}
            className="fixed top-5 right-5 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
          >
            <CloseIcon size={20} />
          </button>
          <img
            src={lightboxImageUrl}
            alt="Attachment preview"
            onClick={(e) => e.stopPropagation()}
            className="max-w-[92vw] max-h-[88vh] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
      {permissionModal}
    </div>
  );
}

export default function DirectInboxPage() {
  return (
    <Suspense fallback={<div className="h-screen bg-[var(--ig-primary-bg)]" />}>
      <InboxContent />
    </Suspense>
  );
}
