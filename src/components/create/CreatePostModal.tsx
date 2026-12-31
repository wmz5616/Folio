"use client";

import React, { useState, useRef, useEffect } from "react";
import { useApp } from "@/context/AppContext";
import { uploadMedia } from "@/lib/upload-client";
import { useModalEffect } from "@/hooks/useModalEffect";
import { UserAvatar } from "@/components/common/UserAvatar";
import { HiFiEmoji } from "@/components/common/HiFiEmoji";
import { useMediaPermission } from "@/components/common/MediaPermissionModal";
import { IgSwitch } from "@/components/settings/IgSwitch";
import { ScheduleDateTimePicker } from "@/components/create/ScheduleDateTimePicker";
import {
  ReelsEditor,
  ReelsSubtitleOverlay,
  captureVideoCoverFile,
  type ReelsEditorValue,
} from "@/components/create/ReelsEditor";
import {
  StoryEditorCanvas,
  EMPTY_STORY_OVERLAYS,
  bakeStoryToFile,
  type StoryOverlayState,
} from "@/components/create/StoryEditor";
import {
  CloseIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  MediaUploadIllustration,
  EmojiIcon,
  PlayIcon,
  AudioOnIcon,
  AudioOffIcon,
} from "@/components/icons/InstagramIcons";
import {
  SettingsBackChevronIcon,
  SettingsDownChevronIcon,
} from "@/components/icons/SettingsIcons";
import { IG_FILTERS } from "@/lib/format";
import { trimAndMixReelVideo } from "@/lib/reel-processor";
import { encodeReelAltText } from "@/lib/reel-overlay";
import { findReelTrackByIdOrName } from "@/lib/reel-audio-synth";
import {
  applyTorchConstraint,
  pickSupportedVideoMime,
  captureVideoFrameCanvas,
  renderBoomerangVideo,
  composeLayoutCollage,
  LAYOUT_SLOT_COUNTS,
  type LayoutTemplate,
} from "@/lib/camera-modes";
import {
  loadRecentMedia,
  saveRecentMedia,
  recentEntryToFile,
  type RecentMediaEntry,
} from "@/lib/recent-media-db";

interface SelectedMedia {
  id: string;
  file: File;
  previewUrl: string;
  mediaType: "IMAGE" | "VIDEO";
}

interface Adjustments {
  brightness: number;
  contrast: number;
  saturate: number;
  sepia: number;
}

const DEFAULT_ADJ: Adjustments = {
  brightness: 100,
  contrast: 100,
  saturate: 100,
  sepia: 0,
};

const QUICK_EMOJIS = ["❤️", "🔥", "✨", "😍", "🤍", "🎀", "😊", "👏", "🙌", "🖤", "🌸", "💫"];

const STORY_GRADIENTS = [
  "linear-gradient(135deg, #0c1014 0%, #1c222b 100%)",
  "linear-gradient(135deg, #feda75 0%, #fa7e1e 35%, #d62976 70%, #962fbf 100%)",
  "linear-gradient(135deg, #4a5df9 0%, #7638fa 50%, #d300c5 100%)",
  "linear-gradient(135deg, #0f2027 0%, #203a43 50%, #2c5364 100%)",
  "linear-gradient(135deg, #ff758c 0%, #ff7eb3 100%)",
];

export function CreatePostModal() {
  const {
    user,
    createModalOpen,
    createModalMode,
    closeCreateModal,
    bumpFeedVersion,
    bumpStoryVersion,
    subscribeRealtimeLiveSignal,
    t,
    locale,
  } = useApp();

  const [mode, setMode] = useState<"post" | "story" | "reel" | "live">(createModalMode);
  /** Step 1 = Select media, Step 2 = Crop/Zoom/Multi-photo, Step 3 = Edit (Filters & Adjustments / Reels Editor), Step 4 = Caption & Share / Story Studio */
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [items, setItems] = useState<SelectedMedia[]>([]);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [multiSelect, setMultiSelect] = useState(false);
  const [previewContain, setPreviewContain] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<"environment" | "user">("environment");
  const [cameraFlash, setCameraFlash] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraToolLabel, setCameraToolLabel] = useState<string | null>(null);
  const [cameraMode, setCameraMode] = useState<"normal" | "video" | "boomerang" | "layout">("normal");
  const [torchSupported, setTorchSupported] = useState(false);
  const [screenFlashActive, setScreenFlashActive] = useState(false);
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [boomerangProgress, setBoomerangProgress] = useState(0);
  const [layoutTemplate, setLayoutTemplate] = useState<LayoutTemplate>("4-grid");
  const [layoutSlots, setLayoutSlots] = useState<string[]>([]);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const holdRecordTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isHoldRecordingRef = useRef(false);
  const [liveTitle, setLiveTitle] = useState("");
  const [liveLink, setLiveLink] = useState("");
  const [liveTitleOpen, setLiveTitleOpen] = useState(false);
  const [liveLinkOpen, setLiveLinkOpen] = useState(false);
  const [liveAudience, setLiveAudience] = useState<
    "public" | "followers" | "close_friends" | "practice"
  >("public");
  const [liveAudienceMenuOpen, setLiveAudienceMenuOpen] = useState(false);
  const [liveNotice, setLiveNotice] = useState<string | null>(null);
  const [liveRoomId, setLiveRoomId] = useState<string | null>(null);
  const [liveViewerCount, setLiveViewerCount] = useState(0);
  const [liveLikeCount, setLiveLikeCount] = useState(0);
  const [liveComments, setLiveComments] = useState<
    Array<{ id: string; username: string; text: string }>
  >([]);
  const [liveDurationSec, setLiveDurationSec] = useState(0);
  const livePeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const [storyOverlays, setStoryOverlays] = useState<StoryOverlayState>(EMPTY_STORY_OVERLAYS);
  const [reelEditor, setReelEditor] = useState<ReelsEditorValue>({
    trimStart: 0,
    trimEnd: 0,
    durationSec: 0,
    coverTime: 0,
    customCoverFile: null,
    customCoverUrl: null,
    audioName: "",
    subtitleText: "",
    showSubtitleOverlay: false,
    subtitleStyle: "classic",
  });
  const [aspectRatio, setAspectRatio] = useState<"1:1" | "4:5" | "16:9">("1:1");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panning, setPanning] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const [cropTray, setCropTray] = useState<"none" | "ratio" | "zoom" | "gallery">("none");

  useEffect(() => {
    setPan({ x: 0, y: 0 });
    setZoom(1);
  }, [previewIdx, aspectRatio, createModalOpen]);
  const [editTab, setEditTab] = useState<"filters" | "adjust">("filters");
  const [selectedFilter, setSelectedFilter] = useState(IG_FILTERS[0]);
  const [adj, setAdj] = useState<Adjustments>(DEFAULT_ADJ);
  const [caption, setCaption] = useState("");
  const [showEmojiBar, setShowEmojiBar] = useState(false);
  const [location, setLocation] = useState("");
  const [locationResults, setLocationResults] = useState<
    Array<{ id: string; name: string; subtitle: string; fullLabel: string }>
  >([]);
  const [locationFocused, setLocationFocused] = useState(false);
  const [locationSearching, setLocationSearching] = useState(false);
  const locationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [altText, setAltText] = useState("");
  const [accessibilityOpen, setAccessibilityOpen] = useState(false);
  const [tagPeopleOpen, setTagPeopleOpen] = useState(false);
  const [collabOpen, setCollabOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [hideLikeCount, setHideLikeCount] = useState(false);
  const [disableComments, setDisableComments] = useState(false);
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduledAtLocal, setScheduledAtLocal] = useState("");
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [draftsList, setDraftsList] = useState<
    Array<{
      id: string;
      status?: "PUBLISHED" | "DRAFT" | "SCHEDULED";
      scheduledAt?: string | null;
      caption: string | null;
      media: Array<{ mediaUrl: string; thumbnailUrl: string | null }>;
    }>
  >([]);
  const [draftActionBusyId, setDraftActionBusyId] = useState<string | null>(null);
  const [taggedUsers, setTaggedUsers] = useState<
    Array<{ username: string; x: number; y: number }>
  >([]);
  const [collaboratorUsernames, setCollaboratorUsernames] = useState<string[]>([]);
  const [tagSearchQuery, setTagSearchQuery] = useState("");
  const [collabSearchQuery, setCollabSearchQuery] = useState("");
  const [tagSearchResults, setTagSearchResults] = useState<
    Array<{ id: string; username: string; fullName: string; avatarUrl: string }>
  >([]);
  const [collabSearchResults, setCollabSearchResults] = useState<
    Array<{ id: string; username: string; fullName: string; avatarUrl: string }>
  >([]);
  const [storyBgIdx, setStoryBgIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submitNotice, setSubmitNotice] = useState("");
  const [dragging, setDragging] = useState(false);
  const [videoPaused, setVideoPaused] = useState(false);
  const [videoMuted, setVideoMuted] = useState(true);
  const [recentMedia, setRecentMedia] = useState<
    (RecentMediaEntry & { thumbUrl: string })[]
  >([]);

  useEffect(() => {
    if (!createModalOpen) return;
    let cancelled = false;
    const urls: string[] = [];
    void loadRecentMedia().then((entries) => {
      if (cancelled) return;
      const mapped = entries.map((e) => {
        const thumbUrl = URL.createObjectURL(e.blob);
        urls.push(thumbUrl);
        return { ...e, thumbUrl };
      });
      setRecentMedia(mapped);
    });
    return () => {
      cancelled = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [createModalOpen]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mobileFileInputRef = useRef<HTMLInputElement>(null);
  const cameraPhotoInputRef = useRef<HTMLInputElement>(null);
  const cameraVideoInputRef = useRef<HTMLInputElement>(null);
  const addMoreInputRef = useRef<HTMLInputElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const { requestAccess, permissionModal } = useMediaPermission();

  const stopLiveCamera = () => {
    if (holdRecordTimeoutRef.current) {
      clearTimeout(holdRecordTimeoutRef.current);
      holdRecordTimeoutRef.current = null;
    }
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorderRef.current = null;
    setIsRecordingVideo(false);
    setRecordingSeconds(0);
    setBoomerangProgress(0);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = null;
    }
    setTorchSupported(false);
    setCameraActive(false);
  };

  const startLiveCamera = async (facing: "environment" | "user" = cameraFacing) => {
    setCameraError("");
    stopLiveCamera();
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(t.createModal.cameraUnavailable);
      return;
    }
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing },
          audio: true,
        });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: true,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
      }
      streamRef.current = stream;
      setCameraActive(true);
      const torchOk = await applyTorchConstraint(stream, cameraFlash);
      setTorchSupported(torchOk);
      requestAnimationFrame(() => {
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
          liveVideoRef.current.play().catch(() => { });
        }
      });
    } catch {
      setCameraError(t.createModal.cameraUnavailable);
    }
  };

  const handleToggleCameraFlash = async () => {
    const next = !cameraFlash;
    setCameraFlash(next);
    if (streamRef.current) {
      const ok = await applyTorchConstraint(streamRef.current, next);
      setTorchSupported(ok);
    }
  };

  const stopLiveBroadcastPeers = () => {
    livePeersRef.current.forEach((pc) => {
      try {
        pc.close();
      } catch {
        // ignore
      }
    });
    livePeersRef.current.clear();
  };

  const handleEndLiveBroadcast = async () => {
    const rid = liveRoomId;
    stopLiveBroadcastPeers();
    setLiveRoomId(null);
    setLiveViewerCount(0);
    setLiveLikeCount(0);
    setLiveComments([]);
    setLiveDurationSec(0);
    if (rid) {
      await fetch(`/api/live/${encodeURIComponent(rid)}`, {
        method: "DELETE",
      }).catch(() => { });
      bumpStoryVersion();
    }
  };

  const handleStartLiveBroadcast = async () => {
    if (liveRoomId) {
      await handleEndLiveBroadcast();
      return;
    }
    if (!cameraActive) {
      await startLiveCamera(cameraFacing);
    }
    try {
      setLiveAudienceMenuOpen(false);
      const res = await fetch("/api/live", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: liveTitle.trim(), audience: liveAudience }),
      });
      if (!res.ok) {
        setLiveNotice("开播失败，请重试");
        setTimeout(() => setLiveNotice(null), 2500);
        return;
      }
      const data = await res.json();
      if (data?.room?.id) {
        setLiveRoomId(data.room.id);
        setLiveViewerCount(0);
        setLiveLikeCount(0);
        setLiveComments([]);
        setLiveDurationSec(0);
        bumpStoryVersion();
      }
    } catch {
      setLiveNotice("开播失败，请检查网络");
      setTimeout(() => setLiveNotice(null), 2500);
    }
  };

  // Live broadcast timer & 1-to-N WebRTC signaling for viewers
  useEffect(() => {
    if (!liveRoomId) return;
    const timer = setInterval(() => setLiveDurationSec((s) => s + 1), 1000);
    const unsub = subscribeRealtimeLiveSignal(async (payload) => {
      if (payload.roomId !== liveRoomId) return;
      const evt = payload.event as string;
      if (evt === "viewer_join") {
        if (typeof payload.viewerCount === "number") setLiveViewerCount(payload.viewerCount);
        const viewerId = String(payload.viewerId || "");
        if (viewerId && viewerId !== user?.id && !streamRef.current) {
          void fetch(`/api/live/${encodeURIComponent(liveRoomId)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "host_no_camera",
              targetUserId: viewerId,
            }),
          }).catch(() => {});
        }
        if (viewerId && viewerId !== user?.id && streamRef.current && typeof RTCPeerConnection !== "undefined") {
          const pc = new RTCPeerConnection({
            iceServers: [
              { urls: "stun:stun.l.google.com:19302" },
              { urls: "stun:stun1.l.google.com:19302" },
            ],
          });
          livePeersRef.current.set(viewerId, pc);
          streamRef.current.getTracks().forEach((tr) => pc.addTrack(tr, streamRef.current!));
          pc.onicecandidate = (e) => {
            if (e.candidate) {
              void fetch(`/api/live/${encodeURIComponent(liveRoomId)}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "rtc_ice",
                  targetUserId: viewerId,
                  candidate: e.candidate.toJSON(),
                }),
              }).catch(() => { });
            }
          };
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await fetch(`/api/live/${encodeURIComponent(liveRoomId)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "rtc_offer",
              targetUserId: viewerId,
              sdp: offer,
            }),
          }).catch(() => { });
        }
      } else if (evt === "viewer_leave") {
        if (typeof payload.viewerCount === "number") setLiveViewerCount(payload.viewerCount);
        const viewerId = String(payload.viewerId || "");
        const pc = livePeersRef.current.get(viewerId);
        if (pc) {
          try {
            pc.close();
          } catch {
            // ignore
          }
          livePeersRef.current.delete(viewerId);
        }
      } else if (evt === "rtc_answer" && payload.sdp) {
        const viewerId = String(payload.fromUserId || "");
        const pc = livePeersRef.current.get(viewerId);
        if (pc) {
          await pc
            .setRemoteDescription(
              new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit)
            )
            .catch(() => { });
        }
      } else if (evt === "rtc_ice" && payload.candidate) {
        const viewerId = String(payload.fromUserId || "");
        const pc = livePeersRef.current.get(viewerId);
        if (pc) {
          await pc
            .addIceCandidate(new RTCIceCandidate(payload.candidate as RTCIceCandidateInit))
            .catch(() => { });
        }
      } else if (evt === "comment" && payload.comment) {
        const c = payload.comment as { id: string; username: string; text: string };
        setLiveComments((prev) => [...prev.slice(-30), c]);
      } else if (evt === "like") {
        if (typeof payload.likeCount === "number") setLiveLikeCount(payload.likeCount);
      }
    });
    return () => {
      clearInterval(timer);
      unsub();
    };
  }, [liveRoomId, user?.id, subscribeRealtimeLiveSignal]);

  useEffect(() => {
    if (!createModalOpen || step !== 1 || (mode !== "story" && mode !== "live")) {
      if (liveRoomId) {
        void handleEndLiveBroadcast();
      }
      stopLiveCamera();
    }
    return () => {
      stopLiveCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createModalOpen, step, mode]);

  useEffect(() => {
    if (createModalOpen) {
      setMode(createModalMode);
      setStep(1);
      setItems([]);
      setPreviewIdx(0);
      setAspectRatio("1:1");
      setZoom(1);
      setEditTab("filters");
      setSelectedFilter(IG_FILTERS[0]);
      setAdj(DEFAULT_ADJ);
      setCaption("");
      setShowEmojiBar(false);
      setLocation("");
      setLocationResults([]);
      setLocationFocused(false);
      setAltText("");
      setAccessibilityOpen(false);
      setTagPeopleOpen(false);
      setCollabOpen(false);
      setAdvancedOpen(false);
      setHideLikeCount(false);
      setDisableComments(false);
      setScheduleEnabled(false);
      const defaultFuture = new Date(Date.now() + 60 * 60 * 1000);
      const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
      setScheduledAtLocal(
        `${defaultFuture.getFullYear()}-${pad(defaultFuture.getMonth() + 1)}-${pad(
          defaultFuture.getDate()
        )}T${pad(defaultFuture.getHours())}:${pad(defaultFuture.getMinutes())}`
      );
      setDraftsOpen(false);
      fetch("/api/posts/drafts", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { drafts: [] }))
        .then((d) => setDraftsList(d.drafts || []))
        .catch(() => { });
      setTaggedUsers([]);
      setCollaboratorUsernames([]);
      setTagSearchQuery("");
      setCollabSearchQuery("");
      setTagSearchResults([]);
      setCollabSearchResults([]);
      setStoryBgIdx(0);
      setError("");
      setVideoPaused(false);
      setVideoMuted(true);
      setMultiSelect(false);
      setPreviewContain(false);
      setCameraError("");
      setCameraToolLabel(null);
      setCameraMode("normal");
      setLayoutSlots([]);
      setIsRecordingVideo(false);
      setRecordingSeconds(0);
      setBoomerangProgress(0);
      setLiveTitle("");
      setLiveLink("");
      setLiveTitleOpen(false);
      setLiveLinkOpen(false);
      setLiveNotice(null);
      setStoryOverlays(EMPTY_STORY_OVERLAYS);
      setReelEditor({
        trimStart: 0,
        trimEnd: 0,
        durationSec: 0,
        coverTime: 0,
        customCoverFile: null,
        customCoverUrl: null,
        audioName: "",
        subtitleText: "",
        showSubtitleOverlay: false,
        subtitleStyle: "classic",
      });
    }
  }, [createModalOpen, createModalMode]);

  useModalEffect(createModalOpen, closeCreateModal);

  if (!createModalOpen || !user) return null;

  const computeCombinedFilter = () => {
    const parts: string[] = [];
    if (selectedFilter.css !== "none") parts.push(selectedFilter.css);
    if (adj.brightness !== 100) parts.push(`brightness(${adj.brightness}%)`);
    if (adj.contrast !== 100) parts.push(`contrast(${adj.contrast}%)`);
    if (adj.saturate !== 100) parts.push(`saturate(${adj.saturate}%)`);
    if (adj.sepia > 0) parts.push(`sepia(${adj.sepia}%)`);
    return parts.length > 0 ? parts.join(" ") : "none";
  };

  const combinedFilterCss = computeCombinedFilter();

  const handleFiles = (fileList: FileList | null, append = false, stayInStudio = false) => {
    if (!fileList || fileList.length === 0) return;
    setError("");
    const chosen: SelectedMedia[] = [];
    const maxCount = mode === "story" ? 1 : 10;
    const remaining = append ? Math.max(0, maxCount - items.length) : maxCount;

    for (let i = 0; i < Math.min(fileList.length, remaining); i++) {
      const f = fileList[i];
      if (!f.type.startsWith("image/") && !f.type.startsWith("video/")) {
        setError(t.createModal.unsupportedFile);
        continue;
      }
      chosen.push({
        id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
        file: f,
        previewUrl: URL.createObjectURL(f),
        mediaType: f.type.startsWith("video/") ? "VIDEO" : "IMAGE",
      });
    }

    if (chosen.length > 0) {
      void saveRecentMedia(chosen.map((c) => c.file)).then(async () => {
        const entries = await loadRecentMedia();
        setRecentMedia((prev) => {
          prev.forEach((p) => URL.revokeObjectURL(p.thumbUrl));
          return entries.map((e) => ({
            ...e,
            thumbUrl: URL.createObjectURL(e.blob),
          }));
        });
      });
      if (append) {
        setItems((prev) => {
          const next = [...prev, ...chosen];
          setPreviewIdx(next.length - 1);
          return next;
        });
      } else {
        setItems(chosen);
        setPreviewIdx(0);
        if (!stayInStudio || mode === "story") {
          setStep(mode === "story" ? 4 : 2);
        }
      }
    }
  };

  const handleSelectRecentMedia = (entry: RecentMediaEntry) => {
    const file = recentEntryToFile(entry);
    const existingIdx = items.findIndex(
      (it) => it.file.name === file.name && it.file.size === file.size
    );
    if (existingIdx >= 0) {
      setPreviewIdx(existingIdx);
      return;
    }
    const nextItem: SelectedMedia = {
      id: `recent-${entry.id}-${Date.now()}`,
      file,
      previewUrl: URL.createObjectURL(file),
      mediaType: "IMAGE",
    };
    if (mode === "story") {
      setItems([nextItem]);
      setPreviewIdx(0);
      setStep(4);
      return;
    }
    if (multiSelect && items.length < 10) {
      setItems((prev) => {
        const next = [...prev, nextItem];
        setPreviewIdx(next.length - 1);
        return next;
      });
    } else {
      setItems([nextItem]);
      setPreviewIdx(0);
    }
  };

  const triggerScreenFlashIfNeeded = async () => {
    if (cameraFlash && !torchSupported) {
      setScreenFlashActive(true);
      await new Promise((r) => setTimeout(r, 220));
    }
  };

  const stopVideoRecording = () => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    setIsRecordingVideo(false);
  };

  const startVideoRecording = () => {
    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === "undefined" || isRecordingVideo) return;
    try {
      const mimeType = pickSupportedVideoMime();
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined
      );
      recordChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recordChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(recordChunksRef.current, {
          type: mimeType || "video/webm",
        });
        recordChunksRef.current = [];
        if (blob.size > 0) {
          const ext = blob.type.includes("mp4") ? "mp4" : "webm";
          const file = new File([blob], `story-video-${Date.now()}.${ext}`, {
            type: blob.type || "video/webm",
          });
          stopLiveCamera();
          setItems([
            {
              id: `${Date.now()}-video`,
              file,
              previewUrl: URL.createObjectURL(file),
              mediaType: "VIDEO",
            },
          ]);
          setPreviewIdx(0);
          setStep(4);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecordingVideo(true);
      setRecordingSeconds(0);
      recordTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev + 1 >= 60) {
            stopVideoRecording();
            return 60;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setError(t.createModal.cameraUnavailable);
    }
  };

  const captureBoomerang = async () => {
    const video = liveVideoRef.current;
    if (!cameraActive || !video || video.videoWidth <= 0 || boomerangProgress > 0) return;
    const totalFrames = 18;
    const frames: HTMLCanvasElement[] = [];
    setBoomerangProgress(5);
    for (let i = 0; i < totalFrames; i++) {
      const c = captureVideoFrameCanvas(video, cameraFacing === "user", 540, 960);
      if (c) frames.push(c);
      setBoomerangProgress(Math.round(((i + 1) / totalFrames) * 65));
      await new Promise((r) => setTimeout(r, 65));
    }
    setBoomerangProgress(75);
    const file = await renderBoomerangVideo(frames, 540, 960, 18);
    setBoomerangProgress(0);
    if (file) {
      stopLiveCamera();
      setItems([
        {
          id: `${Date.now()}-boomerang`,
          file,
          previewUrl: URL.createObjectURL(file),
          mediaType: "VIDEO",
        },
      ]);
      setPreviewIdx(0);
      setStep(4);
    }
  };

  const finishLayoutCollage = async (slots: string[]) => {
    const file = await composeLayoutCollage(slots, layoutTemplate, 1080, 1920);
    if (!file) return;
    setLayoutSlots([]);
    setCameraMode("normal");
    stopLiveCamera();
    setItems([
      {
        id: `${Date.now()}-layout`,
        file,
        previewUrl: URL.createObjectURL(file),
        mediaType: "IMAGE",
      },
    ]);
    setPreviewIdx(0);
    setStep(4);
  };

  const handleCaptureShutter = async () => {
    const video = liveVideoRef.current;
    if (!cameraActive || !video || video.videoWidth <= 0 || video.videoHeight <= 0) {
      requestAccess("camera", () => cameraPhotoInputRef.current?.click());
      return;
    }

    if (cameraMode === "video") {
      if (isRecordingVideo) {
        stopVideoRecording();
      } else {
        startVideoRecording();
      }
      return;
    }

    if (cameraMode === "boomerang") {
      await captureBoomerang();
      return;
    }

    if (cameraMode === "layout") {
      await triggerScreenFlashIfNeeded();
      const frame = captureVideoFrameCanvas(video, cameraFacing === "user", 720, 1280);
      setScreenFlashActive(false);
      if (!frame) return;
      const dataUrl = frame.toDataURL("image/jpeg", 0.9);
      const nextSlots = [...layoutSlots, dataUrl];
      const needed = LAYOUT_SLOT_COUNTS[layoutTemplate];
      if (nextSlots.length >= needed) {
        await finishLayoutCollage(nextSlots);
      } else {
        setLayoutSlots(nextSlots);
      }
      return;
    }

    // Normal single photo
    await triggerScreenFlashIfNeeded();
    const canvas = captureVideoFrameCanvas(video, cameraFacing === "user");
    setScreenFlashActive(false);
    if (!canvas) return;
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `story-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        stopLiveCamera();
        setItems([
          {
            id: `${Date.now()}-capture`,
            file,
            previewUrl: URL.createObjectURL(file),
            mediaType: "IMAGE",
          },
        ]);
        setPreviewIdx(0);
        setStep(4);
      },
      "image/jpeg",
      0.92
    );
  };

  const handleShutterPointerDown = () => {
    if (!cameraActive || cameraMode !== "normal" || isRecordingVideo) return;
    isHoldRecordingRef.current = false;
    holdRecordTimeoutRef.current = setTimeout(() => {
      isHoldRecordingRef.current = true;
      startVideoRecording();
    }, 350);
  };

  const handleShutterPointerUp = () => {
    if (holdRecordTimeoutRef.current) {
      clearTimeout(holdRecordTimeoutRef.current);
      holdRecordTimeoutRef.current = null;
    }
    if (isHoldRecordingRef.current) {
      isHoldRecordingRef.current = false;
      stopVideoRecording();
      return;
    }
    void handleCaptureShutter();
  };

  const handleCreateTextStory = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const grad = ctx.createLinearGradient(0, 0, 1080, 1920);
    grad.addColorStop(0, "#4a5df9");
    grad.addColorStop(0.5, "#7638fa");
    grad.addColorStop(1, "#d300c5");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1920);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `text-story-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        stopLiveCamera();
        setStoryBgIdx(2);
        setItems([
          {
            id: `${Date.now()}-text-story`,
            file,
            previewUrl: URL.createObjectURL(file),
            mediaType: "IMAGE",
          },
        ]);
        setPreviewIdx(0);
        setStep(4);
      },
      "image/jpeg",
      0.92
    );
  };

  const removeMediaAt = (idx: number) => {
    const next = items.filter((_, i) => i !== idx);
    if (next.length === 0) {
      setItems([]);
      setPreviewIdx(0);
      setStep(1);
    } else {
      setItems(next);
      setPreviewIdx((p) => Math.min(p, next.length - 1));
    }
  };

  const cropImageToFile = async (
    item: { file: File; previewUrl: string; mediaType: "IMAGE" | "VIDEO" },
    ratio: "1:1" | "4:5" | "16:9",
    currentZoom: number,
    currentPan: { x: number; y: number }
  ): Promise<File> => {
    if (
      item.mediaType !== "IMAGE" ||
      (ratio === "1:1" && currentZoom === 1 && currentPan.x === 0 && currentPan.y === 0)
    ) {
      return item.file;
    }
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = item.previewUrl;
      });
      const outW = 1080;
      const outH = ratio === "4:5" ? 1350 : ratio === "16:9" ? 608 : 1080;
      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return item.file;

      const scaleCover = Math.max(outW / img.naturalWidth, outH / img.naturalHeight) * currentZoom;
      const drawW = img.naturalWidth * scaleCover;
      const drawH = img.naturalHeight * scaleCover;
      const panScale = outW / 500;
      const dx = (outW - drawW) / 2 + currentPan.x * panScale;
      const dy = (outH - drawH) / 2 + currentPan.y * panScale;

      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(img, dx, dy, drawW, drawH);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.92)
      );
      if (!blob) return item.file;
      return new File([blob], item.file.name.replace(/\.[^.]+$/, "") + ".jpg", {
        type: "image/jpeg",
      });
    } catch {
      return item.file;
    }
  };

  const formatLocalDateTimeInput = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  };

  const handlePublish = async (overrideStatus?: "PUBLISHED" | "DRAFT") => {
    if (items.length === 0 || submitting || mode === "live") return;

    // Validate scheduled time BEFORE uploading files so user gets instant feedback
    if (mode !== "story" && overrideStatus !== "DRAFT" && scheduleEnabled) {
      const parsedDt = scheduledAtLocal ? new Date(scheduledAtLocal) : null;
      if (!parsedDt || !Number.isFinite(parsedDt.getTime()) || parsedDt.getTime() <= Date.now()) {
        setError(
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
      if (parsedDt.getTime() - Date.now() > 75 * 24 * 60 * 60 * 1000) {
        setError(
          locale.startsWith("zh")
            ? "定时发布时间不能超过 75 天"
            : "Cannot schedule more than 75 days in advance"
        );
        return;
      }
    }

    setSubmitting(true);
    setError("");
    setSubmitNotice("");

    try {
      let filesToUpload: File[];
      const hasStoryOverlays =
        mode === "story" &&
        (storyOverlays.texts.length > 0 ||
          storyOverlays.stickers.length > 0 ||
          storyOverlays.strokes.length > 0);
      if (mode === "story") {
        const base = items[0];
        // Only bake static filter onto image; keep texts/stickers/strokes structured so they stay crisp & interactive on both photo and video stories
        if (base.mediaType === "IMAGE" && combinedFilterCss !== "none") {
          const baked = await bakeStoryToFile({
            mediaUrl: base.previewUrl,
            mediaType: base.mediaType,
            bgGradient: STORY_GRADIENTS[storyBgIdx],
            filterCss: combinedFilterCss,
            overlays: EMPTY_STORY_OVERLAYS,
          });
          filesToUpload = [baked || base.file];
        } else {
          filesToUpload = [base.file];
        }
      } else {
        const isReelCandidate =
          mode === "reel" || (items.length === 1 && items[0]?.mediaType === "VIDEO");
        filesToUpload = await Promise.all(
          items.map(async (it, idx) => {
            if (isReelCandidate && idx === 0 && it.mediaType === "VIDEO") {
              const origDur =
                reelEditor.trimEnd > 0
                  ? Math.max(reelEditor.trimEnd, reelEditor.durationSec)
                  : reelEditor.durationSec;
              return trimAndMixReelVideo({
                sourceFile: it.file,
                videoUrl: it.previewUrl,
                trimStart: reelEditor.trimStart,
                trimEnd: reelEditor.trimEnd,
                originalDuration: origDur,
                audioName: reelEditor.audioName,
              });
            }
            if (mode === "post" && idx === previewIdx) {
              return cropImageToFile(it, aspectRatio, zoom, pan);
            }
            if (mode === "post") {
              return cropImageToFile(it, aspectRatio, 1, { x: 0, y: 0 });
            }
            return it.file;
          })
        );
      }

      const uploadTarget = mode === "story" ? "stories" : mode === "reel" ? "reels" : "posts";
      const { files } = await uploadMedia(uploadTarget, filesToUpload);

      if (mode === "story") {
        const includeOverlayPayload =
          hasStoryOverlays || (files[0].mediaType === "VIDEO" && combinedFilterCss !== "none");
        const storyRes = await fetch("/api/stories", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mediaUrl: files[0].url,
            mediaType: files[0].mediaType,
            caption,
            bgGradient: STORY_GRADIENTS[storyBgIdx],
            ...(includeOverlayPayload
              ? {
                overlays: {
                  ...storyOverlays,
                  ...(combinedFilterCss !== "none" ? { filterCss: combinedFilterCss } : {}),
                },
              }
              : {}),
          }),
        });
        if (!storyRes.ok) throw new Error(t.createModal.genericError);
        bumpStoryVersion();
      } else {
        const isVideoSingle = files.length === 1 && files[0].mediaType === "VIDEO";
        const isReel = mode === "reel" || isVideoSingle;

        // Upload Reel cover thumbnail (custom uploaded image or captured video frame)
        let uploadedCoverUrl: string | null = null;
        if (isReel) {
          let coverFile: File | null = reelEditor.customCoverFile;
          if (!coverFile && items[0]?.mediaType === "VIDEO") {
            coverFile = await captureVideoCoverFile(
              items[0].previewUrl,
              reelEditor.coverTime
            );
          }
          if (coverFile) {
            try {
              const coverUpload = await uploadMedia("posts", [coverFile]);
              uploadedCoverUrl = coverUpload.files?.[0]?.url || null;
            } catch {
              uploadedCoverUrl = null;
            }
          }
        }

        const matchedTrack = isReel ? findReelTrackByIdOrName(reelEditor.audioName) : null;
        const encodedFirstAlt = isReel
          ? encodeReelAltText(altText, {
            subtitleText:
              reelEditor.showSubtitleOverlay && reelEditor.subtitleText.trim()
                ? reelEditor.subtitleText.trim()
                : "",
            subtitleStyle: reelEditor.subtitleStyle,
            audioTrackId: matchedTrack?.id,
          })
          : altText || null;

        const trimmedDuration =
          isReel && reelEditor.durationSec > 0 ? reelEditor.durationSec : null;

        const targetStatus: "PUBLISHED" | "DRAFT" | "SCHEDULED" =
          overrideStatus === "DRAFT"
            ? "DRAFT"
            : scheduleEnabled && scheduledAtLocal
              ? "SCHEDULED"
              : "PUBLISHED";
        const targetScheduledAt =
          targetStatus === "SCHEDULED" && scheduledAtLocal
            ? new Date(scheduledAtLocal).toISOString()
            : null;

        const postRes = await fetch("/api/posts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: files.length > 1 ? "CAROUSEL" : isReel ? "REEL" : "POST",
            status: targetStatus,
            scheduledAt: targetScheduledAt,
            caption,
            location,
            aspectRatio: isReel ? "9:16" : aspectRatio,
            audioName:
              isReel && reelEditor.audioName.trim()
                ? reelEditor.audioName.trim()
                : undefined,
            hideLikeCount,
            disableComments,
            taggedUsers,
            collaboratorUsernames,
            media: files.map((f: { url: string; mediaType: "IMAGE" | "VIDEO" }, idx: number) => ({
              mediaUrl: f.url,
              thumbnailUrl: idx === 0 && uploadedCoverUrl ? uploadedCoverUrl : null,
              mediaType: f.mediaType,
              filterCss: combinedFilterCss === "none" ? null : combinedFilterCss,
              altText: idx === 0 ? encodedFirstAlt : altText || null,
              durationSec: idx === 0 ? trimmedDuration : null,
            })),
          }),
        });
        if (!postRes.ok) {
          const errPayload = await postRes.json().catch(() => null);
          const rawMsg = typeof errPayload?.error === "string" ? errPayload.error : "";
          if (rawMsg.toLowerCase().includes("future")) {
            throw new Error(
              locale.startsWith("zh")
                ? "定时发布时间必须晚于当前时间，请重新选择"
                : rawMsg
            );
          }
          throw new Error(rawMsg || t.createModal.genericError);
        }

        if (targetStatus === "SCHEDULED" && targetScheduledAt) {
          const scheduledMs = new Date(targetScheduledAt).getTime();
          const delayMs = scheduledMs - Date.now() + 800;
          if (delayMs > 0 && delayMs <= 24 * 60 * 60 * 1000) {
            window.setTimeout(() => {
              bumpFeedVersion();
            }, delayMs);
          }
          setSubmitNotice(
            locale === "zh-TW"
              ? `已定時發布於 ${new Date(targetScheduledAt).toLocaleString()}，可在草稿箱管理`
              : locale.startsWith("zh")
              ? `已定时发布于 ${new Date(targetScheduledAt).toLocaleString()}，可在草稿箱管理`
              : `Scheduled for ${new Date(targetScheduledAt).toLocaleString()}`
          );
          await new Promise((r) => setTimeout(r, 1100));
          setSubmitNotice("");
        } else if (targetStatus === "DRAFT") {
          setSubmitNotice(
            locale === "zh-TW"
              ? "已儲存至草稿箱"
              : locale.startsWith("zh")
              ? "已保存至草稿箱"
              : "Saved to drafts"
          );
          await new Promise((r) => setTimeout(r, 850));
          setSubmitNotice("");
        } else {
          bumpFeedVersion();
        }
      }

      closeCreateModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.createModal.genericError);
    } finally {
      setSubmitting(false);
    }
  };

  const currentItem = items[previewIdx];

  const headerTitle =
    mode === "live"
      ? t.createModal.liveTitle
      : mode === "story"
        ? t.createModal.addStoryTitle
        : mode === "reel"
          ? t.createModal.newReelTitle
          : step === 1
            ? t.createModal.createPostTitle
            : step === 2
              ? t.createModal.cropTitle
              : step === 3
                ? t.createModal.editFiltersTitle
                : t.createModal.createPostTitle;

  const handleBack = () => {
    if (step === 2) {
      setStep(1);
    } else if (step === 3) {
      setStep(2);
    } else if (step === 4) {
      setStep(mode === "story" ? 1 : 3);
    }
  };

  const previewAspectClass =
    mode === "story"
      ? "h-full aspect-[9/16] max-w-full"
      : aspectRatio === "4:5"
        ? "h-full aspect-[4/5] max-w-full"
        : aspectRatio === "16:9"
          ? "w-full aspect-video max-h-full"
          : "w-full h-full";

  return (
    <div
      className="fixed inset-0 z-[60] bg-[var(--ig-overlay)] ig-backdrop-in flex items-center justify-center p-0 md:p-4"
      onClick={closeCreateModal}
    >
      <button
        type="button"
        onClick={closeCreateModal}
        aria-label={t.feed.cancel}
        className="hidden md:block fixed top-4 right-5 text-white hover:opacity-75 p-2 z-[60]"
      >
        <CloseIcon size={24} />
      </button>

      <div
        className={`rounded-none md:rounded-[16px] bg-[var(--ig-elevated-bg)] border-0 md:border border-[var(--ig-subtle-border)] overflow-hidden flex flex-col transition-all duration-200 ig-sheet-up md:ig-modal-in ${step <= 2
          ? "w-full h-[100dvh] md:max-w-[608px] md:h-[651px]"
          : "w-full h-[100dvh] md:max-w-[940px] md:h-[651px]"
          }`}
        style={{ boxShadow: "var(--ig-shadow)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <header
          className={`safe-pt border-b border-[var(--ig-elevated-separator)] shrink-0 bg-[var(--ig-primary-bg)] ${step === 1 && !draftsOpen ? "hidden md:block" : ""
            }`}
        >
          <div className="h-[43px] px-4 flex items-center justify-between gap-2">
            <div className="w-16 flex items-center shrink-0">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={handleBack}
                  aria-label={t.more.back}
                  className="p-1 -ml-1 hover:opacity-60"
                >
                  <SettingsBackChevronIcon size={24} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={closeCreateModal}
                  aria-label={t.feed.cancel}
                  className="md:hidden p-1 -ml-1 hover:opacity-60"
                >
                  <CloseIcon size={20} />
                </button>
              )}
            </div>

            <h2 className="font-semibold text-[16px] text-[var(--ig-primary-text)] truncate min-w-0 text-center">
              {headerTitle}
            </h2>

            <div className="w-16 text-right shrink-0">
              {(step === 2 || step === 3) && (
                <button
                  type="button"
                  onClick={() => setStep(step === 2 ? 3 : 4)}
                  className="text-[14px] font-semibold text-[var(--ig-link-text)] hover:text-[var(--ig-link-hover)] whitespace-nowrap"
                >
                  {t.createModal.next}
                </button>
              )}
              {step === 1 && (draftsList.length > 0 || draftsOpen) && (
                <button
                  type="button"
                  onClick={() => setDraftsOpen((o) => !o)}
                  className="text-[13px] font-semibold text-[var(--ig-link-text)] hover:text-[var(--ig-link-hover)] whitespace-nowrap"
                >
                  {draftsOpen ? t.more.back : `草稿箱 (${draftsList.length})`}
                </button>
              )}
              {step === 4 && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handlePublish()}
                  className="text-[14px] font-semibold text-[var(--ig-link-text)] hover:text-[var(--ig-link-hover)] disabled:opacity-40 whitespace-nowrap"
                >
                  {submitting
                    ? t.createModal.sharing
                    : scheduleEnabled && mode !== "story"
                      ? locale === "zh-TW"
                        ? "定時發布"
                        : locale.startsWith("zh")
                        ? "定时发布"
                        : locale === "ja"
                        ? "予約"
                        : locale === "ko"
                        ? "예약"
                        : "Schedule"
                      : t.createModal.share}
                </button>
              )}
            </div>
          </div>
        </header>

        {submitNotice && (
          <div className="px-4 py-2.5 bg-[#0095f6]/12 border-b border-[#0095f6]/25 text-[13px] font-semibold text-[#0095f6] text-center shrink-0">
            {submitNotice}
          </div>
        )}
        {error && step === 4 && (
          <div className="px-4 py-2.5 bg-[var(--ig-destructive)]/10 border-b border-[var(--ig-destructive)]/25 text-[13px] font-medium text-[var(--ig-destructive)] text-center shrink-0">
            {error}
          </div>
        )}

        {/* DRAFTS & SCHEDULED BOX PANEL */}
        {draftsOpen && (
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[var(--ig-elevated-bg)]">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--ig-separator)]">
              <h3 className="text-[15px] font-bold">
                草稿箱与定时发布 ({draftsList.length})
              </h3>
              <button
                type="button"
                onClick={() => setDraftsOpen(false)}
                className="text-[13px] font-semibold text-[var(--ig-link-text)]"
              >
                {t.more.back}
              </button>
            </div>
            {draftsList.length === 0 ? (
              <p className="text-[13px] text-[var(--ig-secondary-text)] text-center py-12">
                暂无草稿或定时帖子
              </p>
            ) : (
              draftsList.map((d) => {
                const thumb = d.media[0]?.thumbnailUrl || d.media[0]?.mediaUrl || "";
                const busy = draftActionBusyId === d.id;
                return (
                  <div
                    key={d.id}
                    className="flex items-center gap-3 p-2.5 rounded-[12px] border border-[var(--ig-separator)] bg-[var(--ig-primary-bg)]"
                  >
                    <div className="w-14 h-14 rounded-[8px] overflow-hidden bg-black shrink-0">
                      {thumb && (
                        <img src={thumb} alt="" className="w-full h-full object-cover" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${d.status === "SCHEDULED"
                            ? "bg-[var(--ig-primary-button)]/15 text-[var(--ig-link-text)]"
                            : "bg-[var(--ig-secondary-bg)] text-[var(--ig-secondary-text)]"
                            }`}
                        >
                          {d.status === "SCHEDULED" && d.scheduledAt
                            ? `定时 ${new Date(d.scheduledAt).toLocaleString()}`
                            : "草稿"}
                        </span>
                      </div>
                      <p className="text-[13px] truncate text-[var(--ig-primary-text)]">
                        {d.caption || "(无文案)"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setDraftActionBusyId(d.id);
                          try {
                            const res = await fetch(`/api/posts/${d.id}/publish`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({}),
                            });
                            if (res.ok) {
                              setDraftsList((prev) => prev.filter((x) => x.id !== d.id));
                              bumpFeedVersion();
                            }
                          } finally {
                            setDraftActionBusyId(null);
                          }
                        }}
                        className="h-[30px] px-2.5 rounded-[8px] bg-[var(--ig-primary-button)] text-white text-[12px] font-semibold disabled:opacity-40"
                      >
                        立即发布
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const msg =
                            d.status === "SCHEDULED"
                              ? locale.startsWith("zh")
                                ? "确定要取消并永久删除这条定时帖子吗？删除后无法恢复。"
                                : "Delete this scheduled post permanently?"
                              : locale.startsWith("zh")
                              ? "确定要永久删除这条草稿吗？删除后无法恢复。"
                              : "Delete this draft permanently?";
                          if (!window.confirm(msg)) return;
                          setDraftActionBusyId(d.id);
                          try {
                            const res = await fetch(`/api/posts/${d.id}`, {
                              method: "DELETE",
                            });
                            if (res.ok) {
                              setDraftsList((prev) => prev.filter((x) => x.id !== d.id));
                            }
                          } finally {
                            setDraftActionBusyId(null);
                          }
                        }}
                        className="h-[30px] px-2.5 rounded-[8px] bg-[var(--ig-secondary-bg)] text-[var(--ig-destructive)] text-[12px] font-semibold disabled:opacity-40"
                      >
                        {t.postModal.delete}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* STEP 1: Desktop Drag & Drop / Mobile Instagram Gallery & Camera Picker */}
        {!draftsOpen && step === 1 && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              handleFiles(e.dataTransfer.files);
            }}
            className={`flex-1 flex flex-col safe-pb transition-colors ${dragging ? "bg-[var(--ig-primary-button)]/10" : ""
              }`}
          >
            {/* Shared hidden native pickers */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              multiple={mode !== "story"}
              onChange={(e) => {
                handleFiles(e.target.files, false, false);
                e.target.value = "";
              }}
              className="hidden"
            />
            <input
              ref={mobileFileInputRef}
              type="file"
              accept={mode === "reel" ? "video/*,image/*" : "image/*,video/*"}
              multiple={mode !== "story" && (multiSelect || items.length > 0)}
              onChange={(e) => {
                handleFiles(
                  e.target.files,
                  mode !== "story" && items.length > 0 && multiSelect,
                  mode !== "story"
                );
                e.target.value = "";
              }}
              className="hidden"
            />
            <input
              ref={cameraPhotoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                handleFiles(e.target.files, false, false);
                e.target.value = "";
              }}
              className="hidden"
            />
            <input
              ref={cameraVideoInputRef}
              type="file"
              accept="video/*"
              capture="environment"
              onChange={(e) => {
                handleFiles(e.target.files, false, false);
                e.target.value = "";
              }}
              className="hidden"
            />

            {/* Desktop Drag & Drop + 4-Mode Switcher + Camera */}
            <div className="hidden md:flex flex-1 flex-col items-center justify-between p-8 text-center">
              <div className="flex-1 flex flex-col items-center justify-center w-full">
                {mode === "live" ? (
                  <div className="w-full max-w-[340px] flex flex-col items-center gap-4">
                    <div className="relative w-full aspect-[9/16] max-h-[380px] rounded-2xl overflow-hidden bg-[#121212] flex items-center justify-center border border-[var(--ig-subtle-border)]">
                      <video
                        ref={liveVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className={`w-full h-full object-cover ${cameraActive ? "opacity-100" : "opacity-0 pointer-events-none"
                          } ${cameraFacing === "user" ? "-scale-x-100" : ""}`}
                      />
                      {!cameraActive && (
                        <button
                          type="button"
                          onClick={() =>
                            requestAccess("camera", () => startLiveCamera(cameraFacing))
                          }
                          className="flex flex-col items-center gap-2.5 px-5 py-4 rounded-xl bg-white/10 text-white hover:bg-white/15 transition-colors"
                        >
                          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="2" />
                            <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14" />
                          </svg>
                          <span className="text-[14px] font-semibold">
                            {t.createModal.tapToEnableCamera}
                          </span>
                        </button>
                      )}
                    </div>
                    {liveRoomId && (
                      <div className="w-full max-w-[360px] flex items-center justify-between px-3 py-1.5 rounded-full bg-black/75 text-white text-[12px] font-semibold">
                        <span className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-[#FF0169] text-[10px] font-bold">LIVE</span>
                          <span>
                            {Math.floor(liveDurationSec / 60)}:
                            {liveDurationSec % 60 < 10 ? `0${liveDurationSec % 60}` : liveDurationSec % 60}
                          </span>
                        </span>
                        <span>👁 {liveViewerCount} · ❤️ {liveLikeCount}</span>
                      </div>
                    )}
                    {liveRoomId && liveComments.length > 0 && (
                      <div className="w-full max-w-[360px] max-h-[100px] overflow-y-auto space-y-1 text-left px-3 py-2 rounded-xl bg-black/55 text-white text-[12px]">
                        {liveComments.map((c) => (
                          <div key={c.id}>
                            <span className="font-bold mr-1.5">{c.username}</span>
                            <span>{c.text}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleStartLiveBroadcast()}
                      className={`h-[36px] px-6 rounded-full text-white text-[14px] font-semibold transition-colors ${liveRoomId
                        ? "bg-[#ED4956] hover:bg-[#d93644]"
                        : "bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)]"
                        }`}
                    >
                      {liveRoomId ? "结束直播" : t.createModal.liveTitle}
                    </button>
                    {liveNotice && (
                      <p className="text-[12px] text-[var(--ig-secondary-text)]">{liveNotice}</p>
                    )}
                  </div>
                ) : (
                  <>
                    <MediaUploadIllustration className="mb-4 text-[var(--ig-primary-text)]" />
                    <p className="text-[20px] font-normal leading-[25px] mb-5 text-[var(--ig-primary-text)]">
                      {t.createModal.dragPrompt}
                    </p>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          requestAccess("gallery", () => fileInputRef.current?.click())
                        }
                        className="h-[34px] px-4 rounded-[8px] bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-white text-[14px] font-semibold transition-colors"
                      >
                        {t.createModal.selectFromComputer}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          requestAccess("camera", () =>
                            mode === "reel"
                              ? cameraVideoInputRef.current?.click()
                              : cameraPhotoInputRef.current?.click()
                          )
                        }
                        className="h-[34px] px-3.5 rounded-[8px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-[var(--ig-primary-text)] text-[14px] font-semibold transition-colors flex items-center gap-1.5"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                          <circle cx="12" cy="13" r="4" />
                        </svg>
                        <span>
                          {mode === "reel"
                            ? t.createModal.recordVideo
                            : t.createModal.takePhoto}
                        </span>
                      </button>
                    </div>
                    {error && (
                      <p className="mt-4 text-[13px] text-[var(--ig-destructive)]">{error}</p>
                    )}
                  </>
                )}
              </div>

              {/* Desktop 4-Mode Switcher Pill */}
              <div className="inline-flex items-center p-1 rounded-full bg-[var(--ig-secondary-bg)] border border-[var(--ig-subtle-border)] mt-4">
                {(["post", "reel", "story", "live"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={`px-4 py-1.5 rounded-full text-[13px] font-semibold transition-colors ${mode === m
                      ? "bg-[var(--ig-primary-text)] text-[var(--ig-primary-bg)]"
                      : "text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
                      }`}
                  >
                    {m === "post"
                      ? t.createModal.postShort
                      : m === "reel"
                        ? t.createModal.reelShort
                        : m === "story"
                          ? t.createModal.storyShort
                          : t.createModal.liveShort}
                  </button>
                ))}
              </div>
            </div>

            {/* Mobile Android Instagram Create Studio (Post / Story / Reels / Live) */}
            <div className="relative flex md:hidden flex-1 flex-col bg-[#000000] text-white min-h-0 overflow-hidden">
              {mode === "live" ? (
                /* LIVE MODE: Full-Screen Dark Broadcast Preview */
                <div className="relative flex-1 flex flex-col justify-between bg-[#000000] overflow-hidden">
                  <div className="absolute inset-0 bg-[#0d0d0d] flex items-center justify-center">
                    <video
                      ref={liveVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`absolute inset-0 w-full h-full object-cover ${cameraActive ? "opacity-100" : "opacity-0 pointer-events-none"
                        } ${cameraFacing === "user" ? "-scale-x-100" : ""}`}
                    />
                    {!cameraActive && (
                      <div className="relative z-10 -mt-20 flex flex-col items-center text-center px-8 max-w-[300px]">
                        <div className="text-[17px] font-semibold text-white tracking-tight">
                          {liveRoomId && cameraError
                            ? locale.startsWith("zh")
                              ? "未检测到摄像头"
                              : "Camera not detected"
                            : locale.startsWith("zh")
                              ? "准备开始直播"
                              : "Ready to go live"}
                        </div>
                        <p className="mt-1.5 text-[13px] leading-[19px] text-white/55">
                          {cameraError ||
                            (locale.startsWith("zh")
                              ? "开启摄像头与麦克风即可预览画面"
                              : "Enable camera & mic to preview your stream")}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            requestAccess("camera", () => startLiveCamera(cameraFacing))
                          }
                          className="mt-5 inline-flex items-center gap-2 h-[40px] px-6 rounded-full bg-white hover:bg-white/90 text-black text-[13.5px] font-semibold shadow-[0_6px_24px_rgba(255,255,255,0.18)] active:scale-95 transition-all"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                            <circle cx="12" cy="13" r="4" />
                          </svg>
                          <span>
                            {cameraError
                              ? locale.startsWith("zh")
                                ? "重试开启"
                                : "Try again"
                              : locale.startsWith("zh")
                                ? "开启相机"
                                : "Enable camera"}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Live Top Bar */}
                  <div className="relative z-20 safe-pt px-4 pt-3 pb-2 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        if (liveRoomId) {
                          void handleStartLiveBroadcast();
                        }
                        stopLiveCamera();
                        closeCreateModal();
                      }}
                      aria-label={t.feed.cancel}
                      className="w-9 h-9 rounded-full bg-black/35 backdrop-blur-sm flex items-center justify-center text-white active:opacity-70"
                    >
                      <CloseIcon size={22} />
                    </button>
                    {liveRoomId ? (
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[#FF0169] text-white text-[11px] font-bold tracking-wider">
                          LIVE
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-black/55 backdrop-blur-sm text-white text-[12px] font-semibold">
                          👁 {liveViewerCount} · ❤️ {liveLikeCount} · {Math.floor(liveDurationSec / 60)}:
                          {liveDurationSec % 60 < 10 ? `0${liveDurationSec % 60}` : liveDurationSec % 60}
                        </span>
                      </div>
                    ) : (
                      <span className="text-[15px] font-semibold text-white drop-shadow">
                        {t.createModal.liveTitle}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setLiveAudienceMenuOpen((v) => !v);
                      }}
                      aria-label={t.more.settings}
                      className="w-9 h-9 rounded-full bg-black/35 backdrop-blur-sm flex items-center justify-center text-white active:opacity-70"
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="3" />
                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                      </svg>
                    </button>
                  </div>

                  {/* Left Quick Tools: Link | Title (hidden once live) */}
                  <div className="relative z-20 flex-1 flex items-center pl-4 pointer-events-none">
                    {!liveRoomId && (
                      <div className="pointer-events-auto flex flex-col items-start gap-4">
                        <button
                          type="button"
                          onClick={() => setLiveLinkOpen((v) => !v)}
                          className="flex items-center gap-2 text-white active:opacity-70"
                        >
                          <span className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                            </svg>
                          </span>
                          <span className="text-[13px] font-medium drop-shadow">
                            {t.createModal.liveLinkLabel}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setLiveTitleOpen((v) => !v)}
                          className="flex items-center gap-2 text-white active:opacity-70"
                        >
                          <span className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <line x1="17" y1="10" x2="3" y2="10" />
                              <line x1="21" y1="6" x2="3" y2="6" />
                              <line x1="21" y1="14" x2="3" y2="14" />
                              <line x1="17" y1="18" x2="3" y2="18" />
                            </svg>
                          </span>
                          <span className="text-[13px] font-medium drop-shadow">
                            {t.createModal.liveTitleLabel}
                          </span>
                        </button>

                        {liveTitleOpen && (
                          <input
                            type="text"
                            value={liveTitle}
                            onChange={(e) => setLiveTitle(e.target.value)}
                            placeholder={t.createModal.liveTitleLabel}
                            className="w-[210px] h-9 px-3 rounded-xl bg-black/65 backdrop-blur-md border border-white/20 text-[13px] text-white placeholder:text-white/55 outline-none"
                          />
                        )}
                        {liveLinkOpen && (
                          <input
                            type="url"
                            value={liveLink}
                            onChange={(e) => setLiveLink(e.target.value)}
                            placeholder="https://..."
                            className="w-[210px] h-9 px-3 rounded-xl bg-black/65 backdrop-blur-md border border-white/20 text-[13px] text-white placeholder:text-white/55 outline-none"
                          />
                        )}
                      </div>
                    )}
                  </div>

                  {/* Bottom Audience Pill + Broadcast Button + Mode Switcher */}
                  <div className="relative z-20 flex flex-col items-center pb-5 px-4 gap-4">
                    {liveNotice && (
                      <div className="px-4 py-2 rounded-full bg-black/75 backdrop-blur-md border border-white/15 text-[12px] text-white text-center">
                        {liveNotice}
                      </div>
                    )}

                    {!liveRoomId && (
                      <div className="relative flex flex-col items-center">
                        {liveAudienceMenuOpen && (
                          <div className="absolute bottom-full mb-2.5 w-[248px] rounded-[18px] bg-[#161920]/95 backdrop-blur-xl border border-white/15 p-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.6)] z-30">
                            {(
                              [
                                {
                                  id: "public",
                                  label: locale.startsWith("zh") ? "所有人" : "Public",
                                  desc: locale.startsWith("zh")
                                    ? "所有关注者和用户均可观看"
                                    : "Anyone can join and watch",
                                },
                                {
                                  id: "followers",
                                  label: locale.startsWith("zh") ? "仅粉丝" : "Followers",
                                  desc: locale.startsWith("zh")
                                    ? "仅你的粉丝可见并进入直播间"
                                    : "Only your followers can watch",
                                },
                                {
                                  id: "close_friends",
                                  label: locale.startsWith("zh") ? "挚友" : "Close Friends",
                                  desc: locale.startsWith("zh")
                                    ? "仅你的挚友列表成员可见"
                                    : "Share with your Close Friends",
                                },
                                {
                                  id: "practice",
                                  label: locale.startsWith("zh") ? "练习模式" : "Practice",
                                  desc: locale.startsWith("zh")
                                    ? "仅自己可见，不会通知任何人"
                                    : "Only visible to you for testing",
                                },
                              ] as const
                            ).map((opt) => {
                              const active = liveAudience === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => {
                                    setLiveAudience(opt.id);
                                    setLiveAudienceMenuOpen(false);
                                  }}
                                  className={`w-full px-3 py-2 rounded-[12px] flex items-center justify-between gap-2.5 text-left transition-colors ${
                                    active ? "bg-white/12" : "hover:bg-white/8"
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="text-[13px] font-semibold text-white leading-[17px]">
                                      {opt.label}
                                    </div>
                                    <div className="text-[11px] text-white/55 leading-[15px] mt-0.5">
                                      {opt.desc}
                                    </div>
                                  </div>
                                  <span
                                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                      active
                                        ? "border-[#0095f6] bg-[#0095f6]"
                                        : "border-white/35"
                                    }`}
                                  >
                                    {active && (
                                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                    )}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => setLiveAudienceMenuOpen((v) => !v)}
                          className="h-[34px] px-3.5 rounded-full bg-white/12 hover:bg-white/18 backdrop-blur-xl border border-white/18 text-[12.5px] font-semibold text-white inline-flex items-center gap-1.5 active:scale-95 transition-all"
                        >
                          {liveAudience === "close_friends" ? (
                            <span className="w-4 h-4 rounded-full bg-[#1cd14f] text-white flex items-center justify-center text-[10px]">
                              ★
                            </span>
                          ) : liveAudience === "practice" ? (
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className="text-white/85">
                              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                            </svg>
                          ) : liveAudience === "followers" ? (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-white/90">
                              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                              <circle cx="9" cy="7" r="4" />
                              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                            </svg>
                          ) : (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-white/90">
                              <circle cx="12" cy="12" r="10" />
                              <line x1="2" y1="12" x2="22" y2="12" />
                              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                            </svg>
                          )}
                          <span>
                            {liveAudience === "public"
                              ? t.createModal.liveAudienceAll
                              : liveAudience === "followers"
                              ? locale.startsWith("zh")
                                ? "仅粉丝"
                                : "Followers"
                              : liveAudience === "close_friends"
                              ? locale.startsWith("zh")
                                ? "挚友"
                                : "Close Friends"
                              : locale.startsWith("zh")
                              ? "练习模式"
                              : "Practice"}
                          </span>
                          <svg
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className={`text-white/70 transition-transform ${
                              liveAudienceMenuOpen ? "rotate-180" : ""
                            }`}
                          >
                            <polyline points="6 9 12 15 18 9" />
                          </svg>
                        </button>
                      </div>
                    )}

                    {liveRoomId && liveComments.length > 0 && (
                      <div className="w-full max-h-[120px] overflow-y-auto space-y-1 px-3 py-2 rounded-xl bg-black/50 backdrop-blur-sm text-white text-[12px]">
                        {liveComments.map((c) => (
                          <div key={c.id}>
                            <span className="font-bold mr-1.5">{c.username}</span>
                            <span>{c.text}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleStartLiveBroadcast()}
                      aria-label={t.createModal.liveTitle}
                      className={`w-[74px] h-[74px] rounded-full border-[3.5px] flex items-center justify-center p-[5px] active:scale-95 transition-all shadow-[0_8px_28px_rgba(0,0,0,0.45)] ${
                        liveRoomId
                          ? "border-[#FF3B30] bg-[#FF3B30]/15"
                          : liveAudience === "close_friends"
                          ? "border-[#1cd14f]/90"
                          : liveAudience === "practice"
                          ? "border-white/60"
                          : "border-white/95"
                      }`}
                    >
                      {liveRoomId ? (
                        <span className="w-7 h-7 rounded-[7px] bg-[#FF3B30] block shadow-sm" />
                      ) : (
                        <span
                          className={`w-full h-full rounded-full flex items-center justify-center transition-colors ${
                            liveAudience === "close_friends"
                              ? "bg-[#1cd14f] text-white"
                              : "bg-white text-black"
                          }`}
                        >
                          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="2" />
                            <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14" />
                          </svg>
                        </span>
                      )}
                    </button>

                    <div className="w-full flex items-center justify-between gap-2">
                      <span className="w-10 h-10 shrink-0" />
                      {!liveRoomId ? (
                        <div className="inline-flex items-center p-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15">
                          {(["post", "story", "reel", "live"] as const).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setMode(m)}
                              className={`px-3 py-1.5 rounded-full text-[11px] font-semibold tracking-wide transition-colors whitespace-nowrap ${mode === m
                                ? "bg-white text-black"
                                : "text-white/75 hover:text-white"
                                }`}
                            >
                              {m === "post"
                                ? t.createModal.postShort
                                : m === "story"
                                  ? t.createModal.storyShort
                                  : m === "reel"
                                    ? t.createModal.reelShort
                                    : t.createModal.liveShort}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[12px] text-white/65">
                          {liveTitle || t.createModal.liveTitle}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const nextFacing =
                            cameraFacing === "environment" ? "user" : "environment";
                          setCameraFacing(nextFacing);
                          if (cameraActive) startLiveCamera(nextFacing);
                        }}
                        aria-label="Flip camera"
                        className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center text-white shrink-0 active:scale-95 transition-transform"
                      >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="23 4 23 10 17 10" />
                          <polyline points="1 20 1 14 7 14" />
                          <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
              ) : mode === "story" ? (
                /* STORY MODE: Full-Screen Dark Live Camera Viewfinder */
                <div className="relative flex-1 flex flex-col justify-between bg-[#000000] overflow-hidden">
                  {/* Live Video Stream or Tap-to-Enable Camera Prompt */}
                  <div className="absolute inset-0 bg-[#0d0d0d] flex items-center justify-center">
                    <video
                      ref={liveVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`absolute inset-0 w-full h-full object-cover ${cameraActive ? "opacity-100" : "opacity-0 pointer-events-none"
                        } ${cameraFacing === "user" ? "-scale-x-100" : ""}`}
                    />
                    {!cameraActive && (
                      <div className="relative z-10 -mt-20 flex flex-col items-center text-center px-8 max-w-[300px]">
                        <div className="text-[17px] font-semibold text-white tracking-tight">
                          {locale.startsWith("zh") ? "拍摄快拍" : "Create a story"}
                        </div>
                        <p className="mt-1.5 text-[13px] leading-[19px] text-white/55">
                          {cameraError ||
                            (locale.startsWith("zh")
                              ? "开启摄像头即可拍照或录制视频"
                              : "Enable camera to take photos or record video")}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            requestAccess("camera", () => {
                              startLiveCamera(cameraFacing);
                            })
                          }
                          className="mt-5 inline-flex items-center gap-2 h-[40px] px-6 rounded-full bg-white hover:bg-white/90 text-black text-[13.5px] font-semibold shadow-[0_6px_24px_rgba(255,255,255,0.18)] active:scale-95 transition-all"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                            <circle cx="12" cy="13" r="4" />
                          </svg>
                          <span>
                            {cameraError
                              ? locale.startsWith("zh")
                                ? "重试开启"
                                : "Try again"
                              : locale.startsWith("zh")
                                ? "开启相机"
                                : "Enable camera"}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Story Top Bar: Close | Flash | Settings */}
                  <div className="relative z-20 safe-pt px-4 pt-3 pb-2 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        stopLiveCamera();
                        closeCreateModal();
                      }}
                      aria-label={t.feed.cancel}
                      className="w-9 h-9 rounded-full bg-black/35 backdrop-blur-sm flex items-center justify-center text-white active:opacity-70"
                    >
                      <CloseIcon size={22} />
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleToggleCameraFlash()}
                      aria-label="Flash"
                      className={`w-9 h-9 rounded-full bg-black/35 backdrop-blur-sm flex items-center justify-center active:opacity-70 ${cameraFlash ? "text-yellow-300 ring-1 ring-yellow-300/70" : "text-white"
                        }`}
                    >
                      <svg width="22" height="22" viewBox="0 0 24 24" fill={cameraFlash ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                      </svg>
                    </button>

                    {isRecordingVideo ? (
                      <div className="px-3 py-1 rounded-full bg-[#ED4956] text-white text-[12px] font-bold flex items-center gap-1.5 shadow">
                        <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                        <span>
                          00:{recordingSeconds < 10 ? `0${recordingSeconds}` : recordingSeconds}
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setCameraToolLabel((prev) =>
                            prev === t.more.settings ? null : t.more.settings
                          )
                        }
                        aria-label={t.more.settings}
                        className="w-9 h-9 rounded-full bg-black/35 backdrop-blur-sm flex items-center justify-center text-white active:opacity-70"
                      >
                        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="3" />
                          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                        </svg>
                      </button>
                    )}
                  </div>

                  {/* Screen Flash White Overlay (when front camera or torch unsupported) */}
                  {screenFlashActive && (
                    <div className="absolute inset-0 z-40 bg-white pointer-events-none" />
                  )}

                  {/* Layout Mode Live Grid Overlay */}
                  {cameraMode === "layout" && (
                    <div className="absolute inset-0 z-10 pointer-events-none">
                      <div
                        className={`w-full h-full grid gap-[2px] ${layoutTemplate === "2-row"
                          ? "grid-rows-2 grid-cols-1"
                          : layoutTemplate === "2-col"
                            ? "grid-cols-2 grid-rows-1"
                            : "grid-cols-2 grid-rows-2"
                          }`}
                      >
                        {Array.from({ length: LAYOUT_SLOT_COUNTS[layoutTemplate] }).map((_, idx) => {
                          const shot = layoutSlots[idx];
                          const isCurrent = idx === layoutSlots.length;
                          return (
                            <div
                              key={idx}
                              className={`relative border ${isCurrent
                                ? "border-white border-2"
                                : "border-white/40"
                                } overflow-hidden`}
                            >
                              {shot && (
                                <img
                                  src={shot}
                                  alt=""
                                  className="w-full h-full object-cover"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Layout Template & Undo Bar */}
                  {cameraMode === "layout" && (
                    <div className="relative z-20 flex items-center justify-center gap-2 pt-2">
                      {(["2-row", "2-col", "4-grid"] as const).map((tpl) => (
                        <button
                          key={tpl}
                          type="button"
                          onClick={() => {
                            setLayoutTemplate(tpl);
                            setLayoutSlots([]);
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${layoutTemplate === tpl
                            ? "bg-white text-black"
                            : "bg-black/55 text-white/85"
                            }`}
                        >
                          {tpl === "2-row" ? "1×2" : tpl === "2-col" ? "2×1" : "2×2"}
                        </button>
                      ))}
                      {layoutSlots.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setLayoutSlots((prev) => prev.slice(0, -1))}
                          className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#ED4956]/90 text-white"
                        >
                          ↺ ({layoutSlots.length}/{LAYOUT_SLOT_COUNTS[layoutTemplate]})
                        </button>
                      )}
                    </div>
                  )}

                  {/* Left Vertical Quick-Tool Rail: Aa 创建 | 录像 | ∞ Boomerang | ⊞ 布局 */}
                  <div className="relative z-20 flex-1 flex items-center pl-4 pointer-events-none">
                    <div className="pointer-events-auto flex flex-col items-start gap-4">
                      <button
                        type="button"
                        onClick={handleCreateTextStory}
                        className="flex items-center gap-2 text-white active:opacity-70"
                      >
                        <span className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center text-[15px] font-bold">
                          Aa
                        </span>
                        <span className="text-[13px] font-medium drop-shadow">
                          {t.createModal.createTextStory}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setLayoutSlots([]);
                          setCameraMode((prev) => (prev === "video" ? "normal" : "video"));
                        }}
                        className="flex items-center gap-2 text-white active:opacity-70"
                      >
                        <span
                          className={`w-9 h-9 rounded-full backdrop-blur-sm flex items-center justify-center ${cameraMode === "video"
                            ? "bg-[#ED4956] text-white ring-2 ring-white"
                            : "bg-black/40 text-white"
                            }`}
                        >
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polygon points="23 7 16 12 23 17 23 7" />
                            <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                          </svg>
                        </span>
                        <span className="text-[13px] font-medium drop-shadow">
                          {t.createModal.recordVideo}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setLayoutSlots([]);
                          setCameraMode((prev) => (prev === "boomerang" ? "normal" : "boomerang"));
                        }}
                        className="flex items-center gap-2 text-white active:opacity-70"
                      >
                        <span
                          className={`w-9 h-9 rounded-full backdrop-blur-sm flex items-center justify-center text-[19px] font-semibold ${cameraMode === "boomerang"
                            ? "bg-white text-black"
                            : "bg-black/40 text-white"
                            }`}
                        >
                          ∞
                        </span>
                        <span className="text-[13px] font-medium drop-shadow">
                          {t.createModal.boomerang}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setLayoutSlots([]);
                          setCameraMode((prev) => (prev === "layout" ? "normal" : "layout"));
                        }}
                        className="flex items-center gap-2 text-white active:opacity-70"
                      >
                        <span
                          className={`w-9 h-9 rounded-full backdrop-blur-sm flex items-center justify-center text-[16px] ${cameraMode === "layout"
                            ? "bg-white text-black"
                            : "bg-black/40 text-white"
                            }`}
                        >
                          ⊞
                        </span>
                        <span className="text-[13px] font-medium drop-shadow">
                          {t.createModal.layout}
                        </span>
                      </button>
                    </div>
                  </div>

                  {boomerangProgress > 0 && (
                    <div className="relative z-20 self-center mb-2 px-3.5 py-1 rounded-full bg-black/75 backdrop-blur-md text-[12px] font-semibold text-white">
                      ∞ {boomerangProgress}%
                    </div>
                  )}

                  {cameraToolLabel && boomerangProgress === 0 && (
                    <div className="relative z-20 self-center mb-2 px-3 py-1 rounded-full bg-black/65 backdrop-blur-md text-[12px] text-white/90">
                      {cameraToolLabel}
                    </div>
                  )}

                  {/* Bottom Shutter + Gallery / Mode Switcher / Flip Camera */}
                  <div className="relative z-20 flex flex-col items-center pb-5 px-4 gap-5">
                    {/* Large Circular Shutter Button (Tap photo / Hold video / Boomerang / Layout) */}
                    <button
                      type="button"
                      onPointerDown={handleShutterPointerDown}
                      onPointerUp={handleShutterPointerUp}
                      onPointerCancel={() => {
                        if (holdRecordTimeoutRef.current) {
                          clearTimeout(holdRecordTimeoutRef.current);
                          holdRecordTimeoutRef.current = null;
                        }
                        if (isHoldRecordingRef.current) {
                          isHoldRecordingRef.current = false;
                          stopVideoRecording();
                        }
                      }}
                      aria-label={t.createModal.takePhoto}
                      className={`w-[76px] h-[76px] rounded-full border-[4px] flex items-center justify-center p-1 active:scale-95 transition-transform select-none touch-none ${isRecordingVideo
                        ? "border-[#ED4956] scale-110"
                        : cameraMode === "video"
                          ? "border-[#ED4956]"
                          : "border-white"
                        }`}
                    >
                      {isRecordingVideo ? (
                        <span className="w-7 h-7 rounded-[6px] bg-[#ED4956] block" />
                      ) : cameraMode === "boomerang" ? (
                        <span className="w-full h-full rounded-full bg-gradient-to-tr from-[#feda75] via-[#d62976] to-[#4f5bd5] text-white text-[26px] font-bold flex items-center justify-center">
                          ∞
                        </span>
                      ) : cameraMode === "video" ? (
                        <span className="w-full h-full rounded-full bg-[#ED4956] block" />
                      ) : cameraMode === "layout" ? (
                        <span className="w-full h-full rounded-full bg-white text-black text-[15px] font-bold flex items-center justify-center">
                          {layoutSlots.length}/{LAYOUT_SLOT_COUNTS[layoutTemplate]}
                        </span>
                      ) : (
                        <span className="w-full h-full rounded-full bg-white block" />
                      )}
                    </button>

                    {/* Bottom Controls Row */}
                    <div className="w-full flex items-center justify-between gap-2">
                      {/* Bottom-left Gallery Square */}
                      <button
                        type="button"
                        onClick={() =>
                          requestAccess("gallery", () => mobileFileInputRef.current?.click())
                        }
                        aria-label={t.createModal.chooseFromGallery}
                        className="w-10 h-10 rounded-[10px] border-2 border-white/80 bg-[#262626] overflow-hidden flex items-center justify-center shrink-0 active:scale-95 transition-transform"
                      >
                        {items[0] ? (
                          <img
                            src={items[0].previewUrl}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="3" width="18" height="18" rx="3" />
                            <circle cx="8.5" cy="8.5" r="1.5" />
                            <polyline points="21 15 16 10 5 21" />
                          </svg>
                        )}
                      </button>

                      {/* Center Floating Dark Mode Pill Switcher */}
                      <div className="inline-flex items-center p-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15">
                        {(["post", "story", "reel", "live"] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setMode(m)}
                            className={`px-3 py-1.5 rounded-full text-[11px] font-semibold tracking-wide transition-colors whitespace-nowrap ${mode === m
                              ? "bg-white text-black"
                              : "text-white/75 hover:text-white"
                              }`}
                          >
                            {m === "post"
                              ? t.createModal.postShort
                              : m === "story"
                                ? t.createModal.storyShort
                                : m === "reel"
                                  ? t.createModal.reelShort
                                  : t.createModal.liveShort}
                          </button>
                        ))}
                      </div>

                      {/* Bottom-right Flip Camera Button */}
                      <button
                        type="button"
                        onClick={() => {
                          const nextFacing =
                            cameraFacing === "environment" ? "user" : "environment";
                          setCameraFacing(nextFacing);
                          if (cameraActive) {
                            startLiveCamera(nextFacing);
                          }
                        }}
                        aria-label="Flip camera"
                        className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center text-white shrink-0 active:scale-95 transition-transform"
                      >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="23 4 23 10 17 10" />
                          <polyline points="1 20 1 14 7 14" />
                          <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* POST & REELS MODES: Dark Studio Surface */
                <>
                  {/* Top Bar: × | 新帖子 / 新 Reels | 继续 */}
                  <div className="safe-pt px-4 shrink-0 bg-[#000000]">
                    <div className="h-[48px] flex items-center justify-between">
                      <button
                        type="button"
                        onClick={closeCreateModal}
                        aria-label={t.feed.cancel}
                        className="w-10 h-10 -ml-2 flex items-center justify-center text-white active:opacity-60"
                      >
                        <CloseIcon size={24} />
                      </button>

                      <h2 className="text-[16px] font-bold text-white tracking-tight">
                        {mode === "reel"
                          ? t.createModal.newReelTitle
                          : t.createModal.newPostTitle}
                      </h2>

                      <div className="flex items-center gap-2.5">
                        {draftsList.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setDraftsOpen(true)}
                            className="h-[28px] px-2.5 rounded-full bg-white/12 text-[12px] font-semibold text-white/90 active:opacity-70 whitespace-nowrap"
                          >
                            {locale.startsWith("zh")
                              ? `草稿箱 (${draftsList.length})`
                              : `Drafts (${draftsList.length})`}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (items.length > 0) {
                              setStep(2);
                            } else {
                              requestAccess("gallery", () =>
                                mobileFileInputRef.current?.click()
                              );
                            }
                          }}
                          className="min-w-[48px] text-right text-[15px] font-semibold text-[#0095F6] active:opacity-60"
                        >
                          {t.createModal.continueBtn}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* POST MODE: Upper Preview Square with 3x3 Grid & Fit/Expand Button */}
                  {mode === "post" && (
                    <div className="relative w-full aspect-square max-h-[44dvh] bg-[#121212] shrink-0 overflow-hidden flex items-center justify-center">
                      {currentItem ? (
                        currentItem.mediaType === "VIDEO" ? (
                          <video
                            src={currentItem.previewUrl}
                            muted
                            autoPlay
                            loop
                            playsInline
                            className={`w-full h-full ${previewContain ? "object-contain" : "object-cover"
                              }`}
                          />
                        ) : (
                          <img
                            src={currentItem.previewUrl}
                            alt="Preview"
                            className={`w-full h-full ${previewContain ? "object-contain" : "object-cover"
                              }`}
                          />
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            requestAccess("gallery", () =>
                              mobileFileInputRef.current?.click()
                            )
                          }
                          className="flex flex-col items-center justify-center gap-2.5 px-6 text-center text-white/75 active:opacity-70"
                        >
                          <div className="w-14 h-14 rounded-full bg-white/10 flex items-center justify-center">
                            <MediaUploadIllustration className="w-8 h-8 text-white" />
                          </div>
                          <span className="text-[15px] font-medium text-white">
                            {t.createModal.chooseFromGallery}
                          </span>
                          <span className="text-[12px] text-white/55">
                            {t.createModal.multiSelectHint}
                          </span>
                        </button>
                      )}

                      {/* 3x3 Subtle Crop Grid Lines */}
                      <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                        {Array.from({ length: 9 }).map((_, idx) => (
                          <div
                            key={idx}
                            className="border border-white/15"
                          />
                        ))}
                      </div>

                      {/* Bottom-left Fit / Expand Circle Button */}
                      {currentItem && (
                        <button
                          type="button"
                          onClick={() => setPreviewContain((v) => !v)}
                          aria-label={t.createModal.aspectRatio}
                          className="absolute bottom-3 left-3 z-10 w-8 h-8 rounded-full bg-black/70 backdrop-blur-sm text-white flex items-center justify-center active:scale-95 transition-transform"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="15 3 21 3 21 9" />
                            <polyline points="9 21 3 21 3 15" />
                            <line x1="21" y1="3" x2="14" y2="10" />
                            <line x1="3" y1="21" x2="10" y2="14" />
                          </svg>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Middle Toolbar: 最近 ⌄ | [选择] */}
                  <div className="h-[46px] px-3.5 flex items-center justify-between bg-[#000000] shrink-0 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() =>
                        requestAccess("gallery", () =>
                          mobileFileInputRef.current?.click()
                        )
                      }
                      className="flex items-center gap-1 text-[15px] font-semibold text-white active:opacity-70"
                    >
                      <span>{t.createModal.recents}</span>
                      <SettingsDownChevronIcon size={12} className="text-white/80" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setMultiSelect((v) => !v)}
                      className={`h-[30px] px-3 rounded-full text-[12px] font-semibold flex items-center gap-1.5 transition-colors ${multiSelect
                        ? "bg-[#0095F6] text-white"
                        : "bg-[#262626] text-white/90"
                        }`}
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="3" width="13" height="13" rx="2" />
                        <path d="M8 21h11a2 2 0 0 0 2-2V8" />
                      </svg>
                      <span>{t.createModal.selectMultiple}</span>
                    </button>
                  </div>

                  {/* Lower Grid: 4-col (Post) or 3-col 9:16 (Reels) */}
                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-24 bg-[#000000]">
                    <div
                      className={
                        mode === "reel"
                          ? "grid grid-cols-3 gap-[2px]"
                          : "grid grid-cols-4 gap-[2px]"
                      }
                    >
                      {/* Tile 1: Dark Camera Tile */}
                      <button
                        type="button"
                        onClick={() =>
                          requestAccess("camera", () =>
                            mode === "reel"
                              ? cameraVideoInputRef.current?.click()
                              : cameraPhotoInputRef.current?.click()
                          )
                        }
                        aria-label={
                          mode === "reel"
                            ? t.createModal.recordVideo
                            : t.createModal.takePhoto
                        }
                        className={`${mode === "reel" ? "aspect-[9/16]" : "aspect-square"
                          } bg-[#262626] flex flex-col items-center justify-center gap-1.5 text-white active:opacity-75`}
                      >
                        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                          <circle cx="12" cy="13" r="4" />
                        </svg>
                      </button>

                      {/* Selected Media Thumbnails */}
                      {items.map((it, idx) => {
                        const isSelected = idx === previewIdx;
                        return (
                          <button
                            key={it.id}
                            type="button"
                            onClick={() => setPreviewIdx(idx)}
                            className={`relative ${mode === "reel" ? "aspect-[9/16]" : "aspect-square"
                              } bg-[#1a1a1a] overflow-hidden`}
                          >
                            {it.mediaType === "VIDEO" ? (
                              <video
                                src={it.previewUrl}
                                muted
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <img
                                src={it.previewUrl}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                            )}
                            {isSelected && (
                              <span className="absolute inset-0 bg-white/20 ring-2 ring-inset ring-white pointer-events-none" />
                            )}
                            <span
                              className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center ${isSelected
                                ? "bg-[#0095F6] text-white"
                                : "bg-black/65 text-white border border-white/60"
                                }`}
                            >
                              {idx + 1}
                            </span>
                          </button>
                        );
                      })}

                      {/* Cached Recent Local Photos (IndexedDB) */}
                      {recentMedia
                        .filter(
                          (rm) =>
                            !items.some(
                              (it) =>
                                it.file.name === rm.name &&
                                it.file.size === rm.blob.size
                            )
                        )
                        .map((rm) => (
                          <button
                            key={rm.id}
                            type="button"
                            onClick={() => handleSelectRecentMedia(rm)}
                            className={`relative ${mode === "reel" ? "aspect-[9/16]" : "aspect-square"
                              } bg-[#1a1a1a] overflow-hidden active:opacity-80`}
                          >
                            <img
                              src={rm.thumbUrl}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                            {multiSelect && mode === "post" && (
                              <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full border border-white/80 bg-black/30 pointer-events-none" />
                            )}
                          </button>
                        ))}

                      {/* + Add More Tile */}
                      <button
                        type="button"
                        onClick={() =>
                          requestAccess("gallery", () =>
                            mobileFileInputRef.current?.click()
                          )
                        }
                        aria-label={t.createModal.chooseFromGallery}
                        className={`${mode === "reel" ? "aspect-[9/16]" : "aspect-square"
                          } bg-[#1a1a1a] flex flex-col items-center justify-center text-white/75 active:opacity-75`}
                      >
                        <span className="text-[28px] font-light leading-none">+</span>
                      </button>
                    </div>

                    {error && (
                      <p className="px-4 py-3 text-[13px] text-[var(--ig-destructive)] text-center">
                        {error}
                      </p>
                    )}
                  </div>

                  {/* Floating Dark Bottom Mode Pill Switcher: 帖子 | 快拍 | REELS | 直播 */}
                  <div className="pointer-events-none fixed inset-x-0 bottom-5 safe-pb flex justify-center z-30">
                    <div className="pointer-events-auto inline-flex items-center p-1 rounded-full bg-[#1a1a1a]/90 backdrop-blur-md border border-white/15 shadow-lg">
                      {(["post", "story", "reel", "live"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setMode(m)}
                          className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold tracking-wide transition-colors whitespace-nowrap ${mode === m
                            ? "bg-white text-black"
                            : "text-white/75 hover:text-white"
                            }`}
                        >
                          {m === "post"
                            ? t.createModal.postShort
                            : m === "story"
                              ? t.createModal.storyShort
                              : m === "reel"
                                ? t.createModal.reelShort
                                : t.createModal.liveShort}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* STEP 4 STORY: Full Interactive Story Creative Studio */}
        {step >= 2 && currentItem && mode === "story" && (
          <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden bg-black">
            <div className="flex-1 min-h-0 relative flex items-center justify-center overflow-hidden">
              <StoryEditorCanvas
                mediaUrl={currentItem.previewUrl}
                mediaType={currentItem.mediaType}
                bgGradient={STORY_GRADIENTS[storyBgIdx]}
                filterCss={combinedFilterCss}
                overlays={storyOverlays}
                onChange={setStoryOverlays}
                defaultUsername={user.username}
                bgGradients={STORY_GRADIENTS}
                bgGradientIdx={storyBgIdx}
                onBgGradientChange={setStoryBgIdx}
              />
            </div>

            <div className="hidden md:flex flex-col w-[300px] shrink-0 border-l border-[var(--ig-elevated-separator)] bg-[var(--ig-elevated-bg)] overflow-y-auto p-4 space-y-4">
              <div className="flex items-center gap-3">
                <UserAvatar src={user.avatarUrl} alt={user.username} size={28} />
                <span className="font-semibold text-[14px]">{user.username}</span>
              </div>
              <textarea
                rows={4}
                maxLength={300}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder={t.createModal.storyCaptionPlaceholder}
                className="w-full bg-transparent text-[14px] leading-[20px] outline-none resize-none placeholder:text-[var(--ig-secondary-text)] border border-[var(--ig-separator)] rounded-lg p-2.5"
              />
              {error && (
                <p className="text-[13px] text-[var(--ig-destructive)]">{error}</p>
              )}
            </div>
          </div>
        )}

        {/* STEP 2, 3, 4 POST & REEL: Preview Canvas + Right Inspector */}
        {step >= 2 && currentItem && mode !== "story" && (
          <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
            {/* Media Preview Canvas */}
            <div
              className={`relative bg-black flex items-center justify-center overflow-hidden ${step >= 3
                ? "h-[36dvh] max-h-[280px] min-h-[170px] shrink-0 md:h-auto md:max-h-none md:min-h-0 md:flex-1"
                : "flex-1 min-h-0"
                }`}
            >
              <div
                onPointerDown={(e) => {
                  if (step !== 2 || mode !== "post") return;
                  setPanning(true);
                  e.currentTarget.setPointerCapture(e.pointerId);
                  dragStartRef.current = {
                    x: e.clientX,
                    y: e.clientY,
                    panX: pan.x,
                    panY: pan.y,
                  };
                }}
                onPointerMove={(e) => {
                  if (!panning || !dragStartRef.current) return;
                  const maxOffset = Math.max(40, (zoom - 1) * 180);
                  const nx = dragStartRef.current.panX + (e.clientX - dragStartRef.current.x);
                  const ny = dragStartRef.current.panY + (e.clientY - dragStartRef.current.y);
                  setPan({
                    x: Math.max(-maxOffset, Math.min(maxOffset, nx)),
                    y: Math.max(-maxOffset, Math.min(maxOffset, ny)),
                  });
                }}
                onPointerUp={() => {
                  setPanning(false);
                  dragStartRef.current = null;
                }}
                onPointerCancel={() => {
                  setPanning(false);
                  dragStartRef.current = null;
                }}
                className={`relative ${previewAspectClass} overflow-hidden flex items-center justify-center touch-none ${step === 2 && mode === "post"
                  ? panning
                    ? "cursor-grabbing"
                    : "cursor-grab"
                  : ""
                  }`}
              >
                {currentItem.mediaType === "VIDEO" ? (
                  <>
                    <video
                      ref={previewVideoRef}
                      src={currentItem.previewUrl}
                      autoPlay
                      muted={videoMuted}
                      loop
                      playsInline
                      onClick={() => {
                        const v = previewVideoRef.current;
                        if (!v) return;
                        if (v.paused) {
                          v.play().catch(() => { });
                          setVideoPaused(false);
                        } else {
                          v.pause();
                          setVideoPaused(true);
                        }
                      }}
                      className="w-full h-full object-cover cursor-pointer transition-transform duration-150"
                      style={{
                        filter: combinedFilterCss,
                        transform: `scale(${zoom})`,
                      }}
                    />
                    {videoPaused && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
                        <div className="w-14 h-14 rounded-full bg-black/60 text-white flex items-center justify-center">
                          <PlayIcon size={24} />
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setVideoMuted((m) => !m)}
                      className="absolute bottom-3 right-3 z-10 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center"
                    >
                      {videoMuted ? <AudioOffIcon size={14} /> : <AudioOnIcon size={14} />}
                    </button>
                  </>
                ) : (
                  <img
                    src={currentItem.previewUrl}
                    alt="Preview"
                    draggable={false}
                    className={`w-full h-full object-cover select-none ${panning ? "" : "transition-transform duration-150"
                      }`}
                    style={{
                      filter: combinedFilterCss,
                      transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                    }}
                  />
                )}

                {/* 3x3 Rule-of-Thirds Crop Grid Overlay while dragging */}
                {step === 2 && mode === "post" && panning && (
                  <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 z-20">
                    {Array.from({ length: 9 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="border border-white/40"
                      />
                    ))}
                  </div>
                )}

                {/* Live Reel Subtitle Overlay Preview */}
                {mode === "reel" &&
                  reelEditor.showSubtitleOverlay &&
                  reelEditor.subtitleText.trim() && (
                    <ReelsSubtitleOverlay
                      text={reelEditor.subtitleText}
                      subtitleStyle={reelEditor.subtitleStyle}
                      visible={reelEditor.showSubtitleOverlay}
                    />
                  )}
              </div>

              {/* Multi-Photo Navigation Chevrons */}
              {items.length > 1 && (
                <>
                  <div className="absolute top-3 right-3 px-2.5 py-0.5 rounded-full bg-black/70 text-white text-[12px] font-medium">
                    {previewIdx + 1}/{items.length}
                  </div>
                  {previewIdx > 0 && (
                    <button
                      type="button"
                      onClick={() => setPreviewIdx((i) => i - 1)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-black/85"
                    >
                      <ChevronLeftIcon size={16} />
                    </button>
                  )}
                  {previewIdx < items.length - 1 && (
                    <button
                      type="button"
                      onClick={() => setPreviewIdx((i) => i + 1)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-black/85"
                    >
                      <ChevronRightIcon size={16} />
                    </button>
                  )}
                </>
              )}

              {/* Step 2 Official Floating Circular Controls: Aspect Ratio, Zoom, Multi-Photo */}
              {step === 2 && mode === "post" && (
                <div className="absolute inset-x-4 bottom-4 safe-pb flex flex-col gap-2.5 pointer-events-none">
                  {/* Popover: Aspect Ratio Menu */}
                  {cropTray === "ratio" && (
                    <div className="pointer-events-auto self-start flex flex-col bg-black/80 backdrop-blur-md rounded-[12px] overflow-hidden text-white min-w-[116px] shadow-xl border border-white/10 origin-bottom-left ig-menu-pop">
                      {(["1:1", "4:5", "16:9"] as const).map((ratio) => (
                        <button
                          key={ratio}
                          type="button"
                          onClick={() => {
                            setAspectRatio(ratio);
                            setCropTray("none");
                          }}
                          className={`px-4 py-2.5 text-left text-[13px] font-semibold flex items-center justify-between border-b border-white/10 last:border-b-0 transition-colors ${aspectRatio === ratio
                            ? "text-white bg-white/10"
                            : "text-white/65 hover:text-white"
                            }`}
                        >
                          <span>{ratio}</span>
                          {aspectRatio === ratio && <span>✓</span>}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Popover: Zoom Slider */}
                  {cropTray === "zoom" && (
                    <div className="pointer-events-auto self-start ml-10 flex items-center gap-2.5 bg-black/80 backdrop-blur-md rounded-[10px] px-3.5 py-2 text-white text-[12px] shadow-xl border border-white/10 origin-bottom-left ig-menu-pop">
                      <span className="tabular-nums w-8">{zoom.toFixed(1)}×</span>
                      <input
                        type="range"
                        min={1}
                        max={2}
                        step={0.05}
                        value={zoom}
                        onChange={(e) => setZoom(Number(e.target.value))}
                        aria-label="Zoom"
                        className="w-28 accent-white cursor-pointer"
                      />
                    </div>
                  )}

                  {/* Popover: Multi-Photo Gallery Tray */}
                  {cropTray === "gallery" && (
                    <div
                      onWheel={(e) => {
                        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                          e.currentTarget.scrollLeft += e.deltaY;
                        }
                      }}
                      className="pointer-events-auto self-end max-w-full flex items-center gap-2 overflow-x-auto no-scrollbar bg-black/80 backdrop-blur-md rounded-[12px] p-2 shadow-xl border border-white/10 origin-bottom-right ig-menu-pop"
                    >
                      {items.map((it, idx) => (
                        <div
                          key={it.id}
                          className={`relative w-14 h-14 rounded-[6px] overflow-hidden shrink-0 border-2 cursor-pointer ${idx === previewIdx ? "border-white" : "border-transparent opacity-65"
                            }`}
                          onClick={() => setPreviewIdx(idx)}
                        >
                          {it.mediaType === "VIDEO" ? (
                            <video src={it.previewUrl} muted className="w-full h-full object-cover" />
                          ) : (
                            <img src={it.previewUrl} alt="" className="w-full h-full object-cover" />
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeMediaAt(idx);
                            }}
                            aria-label={t.feed.delete}
                            className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/80 text-white text-[10px] flex items-center justify-center"
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                      {items.length < 10 && (
                        <>
                          <input
                            ref={addMoreInputRef}
                            type="file"
                            accept="image/*,video/*"
                            multiple
                            onChange={(e) => handleFiles(e.target.files, true)}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => requestAccess("gallery", () => addMoreInputRef.current?.click())}
                            aria-label={t.nav.create}
                            className="w-14 h-14 rounded-full border border-white/40 text-white text-2xl flex items-center justify-center shrink-0 hover:border-white"
                          >
                            +
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {/* Bottom Corner Floating Circular Icon Buttons */}
                  <div className="pointer-events-auto flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      {/* Aspect Ratio Circular Button */}
                      <button
                        type="button"
                        onClick={() => setCropTray((v) => (v === "ratio" ? "none" : "ratio"))}
                        aria-label="Aspect ratio"
                        className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors shadow-md ${cropTray === "ratio"
                          ? "bg-white text-black"
                          : "bg-black/75 hover:bg-black/90 text-white"
                          }`}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="15 3 21 3 21 9" />
                          <polyline points="9 21 3 21 3 15" />
                          <line x1="21" y1="3" x2="14" y2="10" />
                          <line x1="3" y1="21" x2="10" y2="14" />
                        </svg>
                      </button>

                      {/* Zoom Circular Button */}
                      <button
                        type="button"
                        onClick={() => setCropTray((v) => (v === "zoom" ? "none" : "zoom"))}
                        aria-label="Zoom"
                        className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors shadow-md ${cropTray === "zoom"
                          ? "bg-white text-black"
                          : "bg-black/75 hover:bg-black/90 text-white"
                          }`}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="11" cy="11" r="7" />
                          <line x1="21" y1="21" x2="16.65" y2="16.65" />
                          <line x1="11" y1="8" x2="11" y2="14" />
                          <line x1="8" y1="11" x2="14" y2="11" />
                        </svg>
                      </button>
                    </div>

                    {/* Multi-Photo Gallery Circular Button */}
                    <button
                      type="button"
                      onClick={() => setCropTray((v) => (v === "gallery" ? "none" : "gallery"))}
                      aria-label="Gallery"
                      className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors shadow-md ${cropTray === "gallery"
                        ? "bg-white text-black"
                        : "bg-black/75 hover:bg-black/90 text-white"
                        }`}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="3" width="13" height="13" rx="2" />
                        <path d="M8 21h11a2 2 0 0 0 2-2V8" />
                      </svg>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {step >= 3 && (
              <div className="flex-1 min-h-0 w-full md:w-[340px] md:flex-none md:shrink-0 border-t md:border-t-0 md:border-l border-[var(--ig-elevated-separator)] overflow-y-auto overscroll-contain bg-[var(--ig-elevated-bg)]">
                {step === 3 && mode === "reel" ? (
                  <div className="flex flex-col safe-pb">
                    <ReelsEditor
                      mediaUrl={currentItem.previewUrl}
                      mediaType={currentItem.mediaType}
                      videoRef={previewVideoRef}
                      value={reelEditor}
                      onChange={setReelEditor}
                      defaultUsername={user.username}
                    />
                  </div>
                ) : step === 3 ? (
                  <div className="flex flex-col safe-pb">
                    {/* Official 2-Tab Bar: 滤镜 | 调整 */}
                    <div className="sticky top-0 z-10 grid grid-cols-2 border-b border-[var(--ig-elevated-separator)] bg-[var(--ig-elevated-bg)] shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditTab("filters")}
                        className={`h-[42px] text-[14px] font-semibold border-b-2 transition-colors ${editTab === "filters"
                          ? "border-[var(--ig-primary-text)] text-[var(--ig-primary-text)]"
                          : "border-transparent text-[var(--ig-secondary-text)]"
                          }`}
                      >
                        {t.createModal.filters}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditTab("adjust")}
                        className={`h-[42px] text-[14px] font-semibold border-b-2 transition-colors ${editTab === "adjust"
                          ? "border-[var(--ig-primary-text)] text-[var(--ig-primary-text)]"
                          : "border-transparent text-[var(--ig-secondary-text)]"
                          }`}
                      >
                        {t.createModal.adjustments}
                      </button>
                    </div>

                    {editTab === "filters" ? (
                      <div className="p-3 sm:p-4 pb-6 grid grid-cols-3 gap-2.5 sm:gap-3">
                        {IG_FILTERS.map((f) => (
                          <button
                            key={f.name}
                            type="button"
                            onClick={() => setSelectedFilter(f)}
                            className="flex flex-col items-center gap-1.5 min-w-0"
                          >
                            <div
                              className={`w-full aspect-square rounded-[6px] overflow-hidden border-2 ${selectedFilter.name === f.name
                                ? "border-[var(--ig-primary-button)]"
                                : "border-transparent"
                                }`}
                            >
                              {currentItem.mediaType === "VIDEO" ? (
                                <video
                                  src={currentItem.previewUrl}
                                  muted
                                  className="w-full h-full object-cover"
                                  style={{ filter: f.css }}
                                />
                              ) : (
                                <img
                                  src={currentItem.previewUrl}
                                  alt={f.label}
                                  className="w-full h-full object-cover"
                                  style={{ filter: f.css }}
                                />
                              )}
                            </div>
                            <span
                              className={`text-[12px] truncate max-w-full ${selectedFilter.name === f.name
                                ? "font-semibold text-[var(--ig-link-text)]"
                                : "text-[var(--ig-secondary-text)]"
                                }`}
                            >
                              {f.label}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="p-4 pb-6 space-y-5">
                        {(
                          [
                            { key: "brightness", label: t.createModal.brightness, min: 50, max: 150, def: 100 },
                            { key: "contrast", label: t.createModal.contrast, min: 50, max: 150, def: 100 },
                            { key: "saturate", label: t.createModal.saturation, min: 0, max: 200, def: 100 },
                            { key: "sepia", label: t.createModal.warmth, min: 0, max: 80, def: 0 },
                          ] as const
                        ).map((ctrl) => (
                          <div key={ctrl.key} className="space-y-2">
                            <div className="flex items-center justify-between text-[14px]">
                              <span>{ctrl.label}</span>
                              <div className="flex items-center gap-2">
                                <span className="text-[12px] text-[var(--ig-secondary-text)]">
                                  {adj[ctrl.key] - ctrl.def}
                                </span>
                                {adj[ctrl.key] !== ctrl.def && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setAdj((prev) => ({ ...prev, [ctrl.key]: ctrl.def }))
                                    }
                                    className="text-[12px] font-semibold text-[var(--ig-link-text)]"
                                  >
                                    {t.createModal.reset}
                                  </button>
                                )}
                              </div>
                            </div>
                            <input
                              type="range"
                              min={ctrl.min}
                              max={ctrl.max}
                              value={adj[ctrl.key]}
                              onChange={(e) =>
                                setAdj((prev) => ({
                                  ...prev,
                                  [ctrl.key]: Number(e.target.value),
                                }))
                              }
                              className="w-full accent-[var(--ig-primary-text)]"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  /* STEP 4: Caption, Emoji, Location, Accessibility, Advanced Settings (with IgSwitch) */
                  <div className="safe-pb">
                    <div className="divide-y divide-[var(--ig-elevated-separator)] pb-4">
                      <div className="p-4 space-y-3">
                        <div className="flex items-center gap-3">
                          <UserAvatar src={user.avatarUrl} alt={user.username} size={28} />
                          <span className="font-semibold text-[14px]">{user.username}</span>
                        </div>

                        <textarea
                          rows={5}
                          maxLength={2200}
                          value={caption}
                          onChange={(e) => setCaption(e.target.value)}
                          placeholder={t.createModal.postCaptionPlaceholder}
                          className="w-full bg-transparent text-[15px] leading-[20px] outline-none resize-none placeholder:text-[var(--ig-secondary-text)]"
                        />

                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => setShowEmojiBar((s) => !s)}
                            aria-label="Emoji"
                            className="text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
                          >
                            <EmojiIcon size={20} />
                          </button>
                          <span className="text-[12px] text-[var(--ig-secondary-text)]">
                            {caption.length}/2,200
                          </span>
                        </div>

                        {showEmojiBar && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {QUICK_EMOJIS.map((em) => (
                              <button
                                key={em}
                                type="button"
                                onClick={() => setCaption((c) => `${c}${em}`)}
                                className="w-8 h-8 rounded-md hover:bg-[var(--ig-hover-bg)] flex items-center justify-center active:scale-95 transition-transform"
                              >
                                <HiFiEmoji emoji={em} size={22} />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <>
                        {/* Location Row with Real POI Autocomplete + GPS Nearby */}
                        <div className="px-4 py-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <input
                              type="text"
                              value={location}
                              onFocus={() => {
                                setLocationFocused(true);
                                if (locationResults.length === 0) {
                                  setLocationSearching(true);
                                  fetch(
                                    `/api/locations/search?q=${encodeURIComponent(
                                      location.trim()
                                    )}`
                                  )
                                    .then((r) => (r.ok ? r.json() : { places: [] }))
                                    .then((d) => setLocationResults(d.places || []))
                                    .catch(() => { })
                                    .finally(() => setLocationSearching(false));
                                }
                              }}
                              onChange={(e) => {
                                const val = e.target.value;
                                setLocation(val);
                                setLocationFocused(true);
                                if (locationTimerRef.current) {
                                  clearTimeout(locationTimerRef.current);
                                }
                                locationTimerRef.current = setTimeout(() => {
                                  setLocationSearching(true);
                                  fetch(
                                    `/api/locations/search?q=${encodeURIComponent(
                                      val.trim()
                                    )}`
                                  )
                                    .then((r) => (r.ok ? r.json() : { places: [] }))
                                    .then((d) => setLocationResults(d.places || []))
                                    .catch(() => { })
                                    .finally(() => setLocationSearching(false));
                                }, 300);
                              }}
                              placeholder={t.createModal.addLocation}
                              className="w-full bg-transparent text-[15px] outline-none placeholder:text-[var(--ig-secondary-text)]"
                            />
                            {location && (
                              <button
                                type="button"
                                onClick={() => {
                                  setLocation("");
                                  setLocationResults([]);
                                }}
                                aria-label="Clear location"
                                className="text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)] text-[14px] px-1 shrink-0"
                              >
                                ×
                              </button>
                            )}
                            <button
                              type="button"
                              title="Nearby POI"
                              onClick={() => {
                                if (typeof navigator === "undefined" || !navigator.geolocation) return;
                                setLocationFocused(true);
                                setLocationSearching(true);
                                navigator.geolocation.getCurrentPosition(
                                  (pos) => {
                                    fetch(
                                      `/api/locations/search?lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`
                                    )
                                      .then((r) => (r.ok ? r.json() : { places: [] }))
                                      .then((d) => {
                                        const list = d.places || [];
                                        setLocationResults(list);
                                        if (list[0]?.fullLabel) {
                                          setLocation(list[0].fullLabel);
                                        }
                                      })
                                      .catch(() => { })
                                      .finally(() => setLocationSearching(false));
                                  },
                                  () => setLocationSearching(false),
                                  { timeout: 6000 }
                                );
                              }}
                              className="text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)] p-1 shrink-0"
                            >
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                                <circle cx="12" cy="10" r="3" />
                              </svg>
                            </button>
                          </div>

                          {locationFocused && (locationSearching || locationResults.length > 0) && (
                            <div className="rounded-[8px] border border-[var(--ig-separator)] bg-[var(--ig-primary-bg)] divide-y divide-[var(--ig-separator)]/50 max-h-[190px] overflow-y-auto">
                              {locationSearching && locationResults.length === 0 ? (
                                <div className="px-3 py-2.5 text-[12px] text-[var(--ig-secondary-text)]">
                                  ...
                                </div>
                              ) : (
                                locationResults.map((place) => (
                                  <button
                                    key={place.id}
                                    type="button"
                                    onClick={() => {
                                      setLocation(place.fullLabel);
                                      setLocationFocused(false);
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

                        {/* Tag People Collapsible Row (5-language localized) */}
                        <div>
                          <button
                            type="button"
                            onClick={() => setTagPeopleOpen((o) => !o)}
                            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-[15px] font-normal text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="text-[var(--ig-secondary-text)] shrink-0">
                                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                                <circle cx="12" cy="7" r="4" />
                              </svg>
                              <span className="truncate">
                                {locale === "zh-TW"
                                  ? "標記用戶"
                                  : locale.startsWith("zh")
                                  ? "标记用户"
                                  : locale === "ja"
                                  ? "人をタグ付け"
                                  : locale === "ko"
                                  ? "사람 태그"
                                  : "Tag people"}
                              </span>
                            </span>
                            <span className="flex items-center gap-2 shrink-0">
                              {taggedUsers.length > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-[var(--ig-secondary-bg)] text-[12px] font-semibold text-[var(--ig-primary-text)]">
                                  {taggedUsers.length}
                                </span>
                              )}
                              <SettingsDownChevronIcon
                                size={12}
                                className={`text-[var(--ig-secondary-text)] transition-transform ${
                                  tagPeopleOpen ? "rotate-180" : ""
                                }`}
                              />
                            </span>
                          </button>

                          {(tagPeopleOpen || taggedUsers.length > 0) && (
                            <div className="px-4 pb-3.5 space-y-2.5">
                              {taggedUsers.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {taggedUsers.map((tu) => (
                                    <span
                                      key={tu.username}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--ig-secondary-bg)] text-[12px] font-semibold"
                                    >
                                      @{tu.username}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setTaggedUsers((prev) =>
                                            prev.filter((x) => x.username !== tu.username)
                                          )
                                        }
                                        className="text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
                                      >
                                        ×
                                      </button>
                                    </span>
                                  ))}
                                </div>
                              )}
                              {tagPeopleOpen && (
                                <>
                                  <input
                                    type="text"
                                    value={tagSearchQuery}
                                    onFocus={() => {
                                      if (!tagSearchQuery.trim() && tagSearchResults.length === 0) {
                                        fetch("/api/users/suggestions", { cache: "no-store" })
                                          .then((r) => (r.ok ? r.json() : { users: [] }))
                                          .then((d) => setTagSearchResults((d.users || []).slice(0, 5)))
                                          .catch(() => {});
                                      }
                                    }}
                                    onChange={(e) => {
                                      const q = e.target.value;
                                      setTagSearchQuery(q);
                                      const clean = q.trim().replace(/^@+/, "");
                                      if (!clean) {
                                        setTagSearchResults([]);
                                        return;
                                      }
                                      fetch(`/api/search?type=accounts&q=${encodeURIComponent(clean)}`)
                                        .then((r) => (r.ok ? r.json() : { users: [] }))
                                        .then((d) => setTagSearchResults((d.users || []).slice(0, 6)))
                                        .catch(() => {});
                                    }}
                                    placeholder={
                                      locale === "zh-TW"
                                        ? "搜尋用戶名..."
                                        : locale.startsWith("zh")
                                        ? "搜索用户名..."
                                        : locale === "ja"
                                        ? "ユーザー名を検索..."
                                        : locale === "ko"
                                        ? "사용자 이름 검색..."
                                        : "Search username..."
                                    }
                                    className="w-full h-[38px] px-3 rounded-[10px] bg-[var(--ig-secondary-bg)] text-[13.5px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none"
                                  />
                                  {tagSearchResults.length > 0 ? (
                                    <div className="rounded-[10px] border border-[var(--ig-separator)] bg-[var(--ig-primary-bg)] divide-y divide-[var(--ig-separator)]/50 overflow-hidden">
                                      {tagSearchResults.map((u) => {
                                        const alreadyAdded = taggedUsers.some(
                                          (x) => x.username === u.username
                                        );
                                        return (
                                          <button
                                            key={u.id}
                                            type="button"
                                            onClick={() => {
                                              if (!alreadyAdded && taggedUsers.length < 20) {
                                                setTaggedUsers((prev) => [
                                                  ...prev,
                                                  {
                                                    username: u.username,
                                                    x: 25 + ((prev.length * 17) % 55),
                                                    y: 30 + ((prev.length * 19) % 45),
                                                  },
                                                ]);
                                              }
                                              setTagSearchQuery("");
                                              setTagSearchResults([]);
                                            }}
                                            className="w-full px-3 py-2 flex items-center justify-between gap-2.5 text-left hover:bg-[var(--ig-hover-bg)]"
                                          >
                                            <div className="flex items-center gap-2.5 min-w-0">
                                              <UserAvatar src={u.avatarUrl} alt={u.username} size={28} />
                                              <div className="min-w-0">
                                                <div className="text-[13px] font-semibold truncate">
                                                  @{u.username}
                                                </div>
                                                <div className="text-[11px] text-[var(--ig-secondary-text)] truncate">
                                                  {u.fullName}
                                                </div>
                                              </div>
                                            </div>
                                            <span className="text-[12px] font-semibold text-[var(--ig-link-text)] shrink-0">
                                              {alreadyAdded
                                                ? locale.startsWith("zh")
                                                  ? "已选"
                                                  : "Added"
                                                : locale.startsWith("zh")
                                                ? "添加"
                                                : "Add"}
                                            </span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  ) : tagSearchQuery.trim().replace(/^@+/, "") ? (
                                    <div className="px-3 py-2 text-[12px] text-[var(--ig-secondary-text)]">
                                      {t.explore.noResults}
                                    </div>
                                  ) : null}
                                </>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Invite Collaborators Collapsible Row (5-language localized) */}
                        <div>
                          <button
                            type="button"
                            onClick={() => setCollabOpen((o) => !o)}
                            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-[15px] font-normal text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="text-[var(--ig-secondary-text)] shrink-0">
                                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                                <circle cx="9" cy="7" r="4" />
                                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                              </svg>
                              <span className="truncate">
                                {locale === "zh-TW"
                                  ? "邀請協作者"
                                  : locale.startsWith("zh")
                                  ? "邀请协作者"
                                  : locale === "ja"
                                  ? "共同投稿者を招待"
                                  : locale === "ko"
                                  ? "공동 작업자 초대"
                                  : "Invite collaborators"}
                              </span>
                            </span>
                            <span className="flex items-center gap-2 shrink-0">
                              {collaboratorUsernames.length > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-[var(--ig-primary-button)]/15 text-[12px] font-semibold text-[var(--ig-link-text)]">
                                  {collaboratorUsernames.length}/5
                                </span>
                              )}
                              <SettingsDownChevronIcon
                                size={12}
                                className={`text-[var(--ig-secondary-text)] transition-transform ${
                                  collabOpen ? "rotate-180" : ""
                                }`}
                              />
                            </span>
                          </button>

                          {(collabOpen || collaboratorUsernames.length > 0) && (
                            <div className="px-4 pb-3.5 space-y-2.5">
                              {collaboratorUsernames.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {collaboratorUsernames.map((uname) => (
                                    <span
                                      key={uname}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--ig-primary-button)]/15 text-[var(--ig-link-text)] text-[12px] font-semibold"
                                    >
                                      @{uname}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setCollaboratorUsernames((prev) =>
                                            prev.filter((x) => x !== uname)
                                          )
                                        }
                                        className="hover:opacity-70"
                                      >
                                        ×
                                      </button>
                                    </span>
                                  ))}
                                </div>
                              )}
                              {collabOpen && (
                                <>
                                  <input
                                    type="text"
                                    value={collabSearchQuery}
                                    onFocus={() => {
                                      if (!collabSearchQuery.trim() && collabSearchResults.length === 0) {
                                        fetch("/api/users/suggestions", { cache: "no-store" })
                                          .then((r) => (r.ok ? r.json() : { users: [] }))
                                          .then((d) => setCollabSearchResults((d.users || []).slice(0, 5)))
                                          .catch(() => {});
                                      }
                                    }}
                                    onChange={(e) => {
                                      const q = e.target.value;
                                      setCollabSearchQuery(q);
                                      const clean = q.trim().replace(/^@+/, "");
                                      if (!clean) {
                                        setCollabSearchResults([]);
                                        return;
                                      }
                                      fetch(`/api/search?type=accounts&q=${encodeURIComponent(clean)}`)
                                        .then((r) => (r.ok ? r.json() : { users: [] }))
                                        .then((d) => setCollabSearchResults((d.users || []).slice(0, 6)))
                                        .catch(() => {});
                                    }}
                                    placeholder={
                                      locale === "zh-TW"
                                        ? "搜尋協作者..."
                                        : locale.startsWith("zh")
                                        ? "搜索协作者..."
                                        : locale === "ja"
                                        ? "共同投稿者を検索..."
                                        : locale === "ko"
                                        ? "공동 작업자 검색..."
                                        : "Search collaborator..."
                                    }
                                    className="w-full h-[38px] px-3 rounded-[10px] bg-[var(--ig-secondary-bg)] text-[13.5px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-secondary-text)] outline-none"
                                  />
                                  {collabSearchResults.length > 0 ? (
                                    <div className="rounded-[10px] border border-[var(--ig-separator)] bg-[var(--ig-primary-bg)] divide-y divide-[var(--ig-separator)]/50 overflow-hidden">
                                      {collabSearchResults.map((u) => {
                                        const alreadyInvited = collaboratorUsernames.includes(
                                          u.username
                                        );
                                        return (
                                          <button
                                            key={u.id}
                                            type="button"
                                            onClick={() => {
                                              if (
                                                !alreadyInvited &&
                                                collaboratorUsernames.length < 5
                                              ) {
                                                setCollaboratorUsernames((prev) => [
                                                  ...prev,
                                                  u.username,
                                                ]);
                                              }
                                              setCollabSearchQuery("");
                                              setCollabSearchResults([]);
                                            }}
                                            className="w-full px-3 py-2 flex items-center justify-between gap-2.5 text-left hover:bg-[var(--ig-hover-bg)]"
                                          >
                                            <div className="flex items-center gap-2.5 min-w-0">
                                              <UserAvatar src={u.avatarUrl} alt={u.username} size={28} />
                                              <div className="min-w-0">
                                                <div className="text-[13px] font-semibold truncate">
                                                  @{u.username}
                                                </div>
                                                <div className="text-[11px] text-[var(--ig-secondary-text)] truncate">
                                                  {u.fullName}
                                                </div>
                                              </div>
                                            </div>
                                            <span className="text-[12px] font-semibold text-[var(--ig-link-text)] shrink-0">
                                              {alreadyInvited
                                                ? locale.startsWith("zh")
                                                  ? "已邀"
                                                  : "Invited"
                                                : locale.startsWith("zh")
                                                ? "邀请"
                                                : "Invite"}
                                            </span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  ) : collabSearchQuery.trim().replace(/^@+/, "") ? (
                                    <div className="px-3 py-2 text-[12px] text-[var(--ig-secondary-text)]">
                                      {t.explore.noResults}
                                    </div>
                                  ) : null}
                                </>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Collapsible Accessibility */}
                        <div>
                          <button
                            type="button"
                            onClick={() => setAccessibilityOpen((o) => !o)}
                            className="w-full px-4 py-3.5 flex items-center justify-between text-[15px] font-normal text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                          >
                            <span>{t.settings.menu.accessibility}</span>
                            <SettingsDownChevronIcon
                              size={12}
                              className={`text-[var(--ig-secondary-text)] transition-transform ${accessibilityOpen ? "rotate-180" : ""
                                }`}
                            />
                          </button>
                          {accessibilityOpen && (
                            <div className="px-4 pb-3.5">
                              <input
                                type="text"
                                value={altText}
                                onChange={(e) => setAltText(e.target.value)}
                                placeholder={t.createModal.altTextPlaceholder}
                                className="w-full h-[38px] px-3 rounded-[10px] bg-[var(--ig-secondary-bg)] text-[13.5px] outline-none placeholder:text-[var(--ig-secondary-text)]"
                              />
                            </div>
                          )}
                        </div>

                        {/* Collapsible Advanced Settings (with official IgSwitch!) */}
                        <div>
                          <button
                            type="button"
                            onClick={() => setAdvancedOpen((o) => !o)}
                            className="w-full px-4 py-3.5 flex items-center justify-between text-[15px] font-normal text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                          >
                            <span>{t.createModal.advancedSettings}</span>
                            <SettingsDownChevronIcon
                              size={12}
                              className={`text-[var(--ig-secondary-text)] transition-transform ${advancedOpen ? "rotate-180" : ""
                                }`}
                            />
                          </button>
                          {advancedOpen && (
                            <div className="px-4 pb-4 space-y-4">
                              <div className="flex items-center justify-between gap-3">
                                <span className="text-[14px] leading-[18px]">
                                  {t.createModal.hideLikes}
                                </span>
                                <IgSwitch
                                  checked={hideLikeCount}
                                  onChange={setHideLikeCount}
                                  ariaLabel={t.createModal.hideLikes}
                                />
                              </div>
                              <div className="flex items-center justify-between gap-3">
                                <span className="text-[14px] leading-[18px]">
                                  {t.createModal.turnOffComments}
                                </span>
                                <IgSwitch
                                  checked={disableComments}
                                  onChange={setDisableComments}
                                  ariaLabel={t.createModal.turnOffComments}
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Schedule Post & Save as Draft */}
                        <div className="px-4 py-3.5 space-y-3">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[15px] font-normal text-[var(--ig-primary-text)]">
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
                            <IgSwitch
                              checked={scheduleEnabled}
                              onChange={(next) => {
                                setScheduleEnabled(next);
                                setError("");
                                if (next) {
                                  const existingMs = scheduledAtLocal
                                    ? new Date(scheduledAtLocal).getTime()
                                    : 0;
                                  if (!Number.isFinite(existingMs) || existingMs <= Date.now() + 30_000) {
                                    setScheduledAtLocal(
                                      formatLocalDateTimeInput(new Date(Date.now() + 10 * 60_000))
                                    );
                                  }
                                }
                              }}
                              ariaLabel={
                                locale.startsWith("zh") ? "定时发布" : "Schedule post"
                              }
                            />
                          </div>
                          {scheduleEnabled && (
                            <ScheduleDateTimePicker
                              value={scheduledAtLocal}
                              onChange={(next) => {
                                setScheduledAtLocal(next);
                                setError("");
                              }}
                              locale={locale}
                            />
                          )}
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => void handlePublish("DRAFT")}
                            className="w-full h-[42px] rounded-[12px] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-hover-bg)] text-[14px] font-semibold text-[var(--ig-primary-text)] disabled:opacity-40 active:scale-[0.99] transition-all"
                          >
                            {locale === "zh-TW"
                              ? "儲存為草稿"
                              : locale.startsWith("zh")
                              ? "存为草稿"
                              : locale === "ja"
                              ? "下書きに保存"
                              : locale === "ko"
                              ? "임시 저장"
                              : "Save draft"}
                          </button>
                        </div>
                      </>

                      {error && (
                        <p className="p-4 text-[13px] text-[var(--ig-destructive)]">{error}</p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {permissionModal}
    </div>
  );
}
