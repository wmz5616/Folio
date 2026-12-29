"use client";

import React, { useState, useRef, useEffect } from "react";
import { useApp } from "@/context/AppContext";
import { uploadMedia } from "@/lib/upload-client";
import { useModalEffect } from "@/hooks/useModalEffect";
import { UserAvatar } from "@/components/common/UserAvatar";
import { useMediaPermission } from "@/components/common/MediaPermissionModal";
import { IgSwitch } from "@/components/settings/IgSwitch";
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
    t,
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
  const [liveTitle, setLiveTitle] = useState("");
  const [liveLink, setLiveLink] = useState("");
  const [liveTitleOpen, setLiveTitleOpen] = useState(false);
  const [liveLinkOpen, setLiveLinkOpen] = useState(false);
  const [liveNotice, setLiveNotice] = useState<string | null>(null);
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
  const [altText, setAltText] = useState("");
  const [accessibilityOpen, setAccessibilityOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [hideLikeCount, setHideLikeCount] = useState(false);
  const [disableComments, setDisableComments] = useState(false);
  const [storyBgIdx, setStoryBgIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [videoPaused, setVideoPaused] = useState(false);
  const [videoMuted, setVideoMuted] = useState(true);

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
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = null;
    }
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
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
          liveVideoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError(t.createModal.cameraUnavailable);
    }
  };

  useEffect(() => {
    if (!createModalOpen || step !== 1 || (mode !== "story" && mode !== "live")) {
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
      setAltText("");
      setAccessibilityOpen(false);
      setAdvancedOpen(false);
      setHideLikeCount(false);
      setDisableComments(false);
      setStoryBgIdx(0);
      setError("");
      setVideoPaused(false);
      setVideoMuted(true);
      setMultiSelect(false);
      setPreviewContain(false);
      setCameraError("");
      setCameraToolLabel(null);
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

  const handleCaptureShutter = () => {
    const video = liveVideoRef.current;
    if (cameraActive && video && video.videoWidth > 0 && video.videoHeight > 0) {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        if (cameraFacing === "user") {
          ctx.translate(canvas.width, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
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
        return;
      }
    }
    requestAccess("camera", () => cameraPhotoInputRef.current?.click());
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

  const handlePublish = async () => {
    if (items.length === 0 || submitting || mode === "live") return;
    setSubmitting(true);
    setError("");

    try {
      let filesToUpload: File[];
      if (mode === "story") {
        const base = items[0];
        const hasOverlays =
          storyOverlays.texts.length > 0 ||
          storyOverlays.stickers.length > 0 ||
          storyOverlays.strokes.length > 0;
        if (base.mediaType === "IMAGE" && (hasOverlays || combinedFilterCss !== "none")) {
          const baked = await bakeStoryToFile({
            mediaUrl: base.previewUrl,
            mediaType: base.mediaType,
            bgGradient: STORY_GRADIENTS[storyBgIdx],
            filterCss: combinedFilterCss,
            overlays: storyOverlays,
          });
          filesToUpload = [baked || base.file];
        } else {
          filesToUpload = [base.file];
        }
      } else {
        filesToUpload = await Promise.all(
          items.map((it, idx) =>
            mode === "post" && idx === previewIdx
              ? cropImageToFile(it, aspectRatio, zoom, pan)
              : mode === "post"
              ? cropImageToFile(it, aspectRatio, 1, { x: 0, y: 0 })
              : Promise.resolve(it.file)
          )
        );
      }

      const uploadTarget = mode === "story" ? "stories" : mode === "reel" ? "reels" : "posts";
      const { files } = await uploadMedia(uploadTarget, filesToUpload);

      if (mode === "story") {
        const storyRes = await fetch("/api/stories", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mediaUrl: files[0].url,
            mediaType: files[0].mediaType,
            caption,
            bgGradient: STORY_GRADIENTS[storyBgIdx],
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

        const effectiveCaption =
          isReel && reelEditor.showSubtitleOverlay && reelEditor.subtitleText.trim()
            ? caption.trim()
              ? `${caption.trim()}\n${reelEditor.subtitleText.trim()}`
              : reelEditor.subtitleText.trim()
            : caption;

        const trimmedDuration =
          isReel && reelEditor.durationSec > 0 ? reelEditor.durationSec : null;

        const postRes = await fetch("/api/posts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: files.length > 1 ? "CAROUSEL" : isReel ? "REEL" : "POST",
            caption: effectiveCaption,
            location,
            aspectRatio: isReel ? "9:16" : aspectRatio,
            audioName:
              isReel && reelEditor.audioName.trim()
                ? reelEditor.audioName.trim()
                : undefined,
            hideLikeCount,
            disableComments,
            media: files.map((f: { url: string; mediaType: "IMAGE" | "VIDEO" }, idx: number) => ({
              mediaUrl: f.url,
              thumbnailUrl: idx === 0 && uploadedCoverUrl ? uploadedCoverUrl : null,
              mediaType: f.mediaType,
              filterCss: combinedFilterCss === "none" ? null : combinedFilterCss,
              altText: altText || (reelEditor.subtitleText.trim() || null),
              durationSec: idx === 0 ? trimmedDuration : null,
            })),
          }),
        });
        if (!postRes.ok) throw new Error(t.createModal.genericError);
        bumpFeedVersion();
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
        className={`rounded-none md:rounded-[16px] bg-[var(--ig-elevated-bg)] border-0 md:border border-[var(--ig-subtle-border)] overflow-hidden flex flex-col transition-all duration-200 ig-sheet-up md:ig-modal-in ${
          step <= 2
            ? "w-full h-[100dvh] md:max-w-[608px] md:h-[651px]"
            : "w-full h-[100dvh] md:max-w-[940px] md:h-[651px]"
        }`}
        style={{ boxShadow: "var(--ig-shadow)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <header
          className={`safe-pt border-b border-[var(--ig-elevated-separator)] shrink-0 bg-[var(--ig-primary-bg)] ${
            step === 1 ? "hidden md:block" : ""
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
              {step === 4 && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handlePublish}
                  className="text-[14px] font-semibold text-[var(--ig-link-text)] hover:text-[var(--ig-link-hover)] disabled:opacity-40 whitespace-nowrap"
                >
                  {submitting ? t.createModal.sharing : t.createModal.share}
                </button>
              )}
            </div>
          </div>
        </header>

        {/* STEP 1: Desktop Drag & Drop / Mobile Instagram Gallery & Camera Picker */}
        {step === 1 && (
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
            className={`flex-1 flex flex-col safe-pb transition-colors ${
              dragging ? "bg-[var(--ig-primary-button)]/10" : ""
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
                        className={`w-full h-full object-cover ${
                          cameraActive ? "opacity-100" : "opacity-0 pointer-events-none"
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
                    <button
                      type="button"
                      onClick={() => {
                        setLiveNotice(t.createModal.liveNotConnected);
                        setTimeout(() => setLiveNotice(null), 2600);
                      }}
                      className="h-[36px] px-6 rounded-full bg-[var(--ig-primary-button)] hover:bg-[var(--ig-primary-button-hover)] text-white text-[14px] font-semibold transition-colors"
                    >
                      {t.createModal.liveTitle}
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
                    className={`px-4 py-1.5 rounded-full text-[13px] font-semibold transition-colors ${
                      mode === m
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
                      className={`w-full h-full object-cover ${
                        cameraActive ? "opacity-100" : "opacity-0 pointer-events-none"
                      } ${cameraFacing === "user" ? "-scale-x-100" : ""}`}
                    />
                    {!cameraActive && (
                      <button
                        type="button"
                        onClick={() =>
                          requestAccess("camera", () => startLiveCamera(cameraFacing))
                        }
                        className="relative z-10 flex flex-col items-center gap-3 px-6 py-5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 active:scale-95 transition-transform"
                      >
                        <div className="w-14 h-14 rounded-full bg-white/15 flex items-center justify-center">
                          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="2" />
                            <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14" />
                          </svg>
                        </div>
                        <span className="text-[15px] font-semibold text-white">
                          {t.createModal.tapToEnableCamera}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Live Top Bar */}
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
                    <span className="text-[15px] font-semibold text-white drop-shadow">
                      {t.createModal.liveTitle}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setLiveNotice(t.createModal.liveNotConnected);
                        setTimeout(() => setLiveNotice(null), 2600);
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

                  {/* Left Quick Tools: Link | Title */}
                  <div className="relative z-20 flex-1 flex items-center pl-4 pointer-events-none">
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
                  </div>

                  {/* Bottom Audience Pill + Broadcast Button + Mode Switcher */}
                  <div className="relative z-20 flex flex-col items-center pb-5 px-4 gap-4">
                    {liveNotice && (
                      <div className="px-4 py-2 rounded-full bg-black/75 backdrop-blur-md border border-white/15 text-[12px] text-white text-center">
                        {liveNotice}
                      </div>
                    )}

                    <div className="px-3.5 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-[12px] font-semibold text-white flex items-center gap-1.5">
                      <span>👥</span>
                      <span>{t.createModal.liveAudienceAll}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setLiveNotice(t.createModal.liveNotConnected);
                        setTimeout(() => setLiveNotice(null), 2600);
                      }}
                      aria-label={t.createModal.liveTitle}
                      className="w-[76px] h-[76px] rounded-full border-[4px] border-white flex items-center justify-center p-1 active:scale-95 transition-transform"
                    >
                      <span className="w-full h-full rounded-full bg-white text-black flex items-center justify-center">
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="2" />
                          <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14" />
                        </svg>
                      </span>
                    </button>

                    <div className="w-full flex items-center justify-between gap-2">
                      <span className="w-10 h-10 shrink-0" />
                      <div className="inline-flex items-center p-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15">
                        {(["post", "story", "reel", "live"] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setMode(m)}
                            className={`px-3 py-1.5 rounded-full text-[11px] font-semibold tracking-wide transition-colors whitespace-nowrap ${
                              mode === m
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
                      className={`w-full h-full object-cover ${
                        cameraActive ? "opacity-100" : "opacity-0 pointer-events-none"
                      } ${cameraFacing === "user" ? "-scale-x-100" : ""}`}
                    />
                    {!cameraActive && (
                      <button
                        type="button"
                        onClick={() =>
                          requestAccess("camera", () => {
                            startLiveCamera(cameraFacing);
                          })
                        }
                        className="relative z-10 flex flex-col items-center gap-3 px-6 py-5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 active:scale-95 transition-transform"
                      >
                        <div className="w-14 h-14 rounded-full bg-white/15 flex items-center justify-center">
                          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                            <circle cx="12" cy="13" r="4" />
                          </svg>
                        </div>
                        <span className="text-[15px] font-semibold text-white">
                          {t.createModal.tapToEnableCamera}
                        </span>
                        {cameraError && (
                          <span className="text-[12px] text-white/70 text-center max-w-[240px]">
                            {cameraError}
                          </span>
                        )}
                      </button>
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
                      onClick={() => setCameraFlash((f) => !f)}
                      aria-label="Flash"
                      className={`w-9 h-9 rounded-full bg-black/35 backdrop-blur-sm flex items-center justify-center active:opacity-70 ${
                        cameraFlash ? "text-yellow-300" : "text-white"
                      }`}
                    >
                      <svg width="22" height="22" viewBox="0 0 24 24" fill={cameraFlash ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                      </svg>
                    </button>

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
                  </div>

                  {/* Left Vertical Quick-Tool Rail: Aa 创建 | ∞ | ⊞ */}
                  <div className="relative z-20 flex-1 flex items-center pl-4 pointer-events-none">
                    <div className="pointer-events-auto flex flex-col items-start gap-5">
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
                        onClick={() =>
                          setCameraToolLabel((prev) =>
                            prev === t.createModal.boomerang ? null : t.createModal.boomerang
                          )
                        }
                        className="flex items-center gap-2 text-white active:opacity-70"
                      >
                        <span className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center text-[19px] font-semibold">
                          ∞
                        </span>
                        <span className="text-[13px] font-medium drop-shadow">
                          {t.createModal.boomerang}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setCameraToolLabel((prev) =>
                            prev === t.createModal.layout ? null : t.createModal.layout
                          )
                        }
                        className="flex items-center gap-2 text-white active:opacity-70"
                      >
                        <span className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center text-[16px]">
                          ⊞
                        </span>
                        <span className="text-[13px] font-medium drop-shadow">
                          {t.createModal.layout}
                        </span>
                      </button>
                    </div>
                  </div>

                  {cameraToolLabel && (
                    <div className="relative z-20 self-center mb-2 px-3 py-1 rounded-full bg-black/65 backdrop-blur-md text-[12px] text-white/90">
                      {cameraToolLabel}
                    </div>
                  )}

                  {/* Bottom Shutter + Gallery / Mode Switcher / Flip Camera */}
                  <div className="relative z-20 flex flex-col items-center pb-5 px-4 gap-5">
                    {/* Large White Circular Shutter Button */}
                    <button
                      type="button"
                      onClick={handleCaptureShutter}
                      aria-label={t.createModal.takePhoto}
                      className="w-[76px] h-[76px] rounded-full border-[4px] border-white flex items-center justify-center p-1 active:scale-95 transition-transform"
                    >
                      <span className="w-full h-full rounded-full bg-white block" />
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
                            className={`px-3 py-1.5 rounded-full text-[11px] font-semibold tracking-wide transition-colors whitespace-nowrap ${
                              mode === m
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
                            className={`w-full h-full ${
                              previewContain ? "object-contain" : "object-cover"
                            }`}
                          />
                        ) : (
                          <img
                            src={currentItem.previewUrl}
                            alt="Preview"
                            className={`w-full h-full ${
                              previewContain ? "object-contain" : "object-cover"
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
                      className={`h-[30px] px-3 rounded-full text-[12px] font-semibold flex items-center gap-1.5 transition-colors ${
                        multiSelect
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
                        className={`${
                          mode === "reel" ? "aspect-[9/16]" : "aspect-square"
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
                            className={`relative ${
                              mode === "reel" ? "aspect-[9/16]" : "aspect-square"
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
                              className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center ${
                                isSelected
                                  ? "bg-[#0095F6] text-white"
                                  : "bg-black/65 text-white border border-white/60"
                              }`}
                            >
                              {idx + 1}
                            </span>
                          </button>
                        );
                      })}

                      {/* + Add More Tile */}
                      <button
                        type="button"
                        onClick={() =>
                          requestAccess("gallery", () =>
                            mobileFileInputRef.current?.click()
                          )
                        }
                        aria-label={t.createModal.chooseFromGallery}
                        className={`${
                          mode === "reel" ? "aspect-[9/16]" : "aspect-square"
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
                          className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold tracking-wide transition-colors whitespace-nowrap ${
                            mode === m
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
              className={`relative bg-black flex items-center justify-center overflow-hidden ${
                step >= 3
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
                className={`relative ${previewAspectClass} overflow-hidden flex items-center justify-center touch-none ${
                  step === 2 && mode === "post"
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
                          v.play().catch(() => {});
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
                    className={`w-full h-full object-cover select-none ${
                      panning ? "" : "transition-transform duration-150"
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
                          className={`px-4 py-2.5 text-left text-[13px] font-semibold flex items-center justify-between border-b border-white/10 last:border-b-0 transition-colors ${
                            aspectRatio === ratio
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
                          className={`relative w-14 h-14 rounded-[6px] overflow-hidden shrink-0 border-2 cursor-pointer ${
                            idx === previewIdx ? "border-white" : "border-transparent opacity-65"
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
                        className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors shadow-md ${
                          cropTray === "ratio"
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
                        className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors shadow-md ${
                          cropTray === "zoom"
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
                      className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors shadow-md ${
                        cropTray === "gallery"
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
                        className={`h-[42px] text-[14px] font-semibold border-b-2 transition-colors ${
                          editTab === "filters"
                            ? "border-[var(--ig-primary-text)] text-[var(--ig-primary-text)]"
                            : "border-transparent text-[var(--ig-secondary-text)]"
                        }`}
                      >
                        {t.createModal.filters}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditTab("adjust")}
                        className={`h-[42px] text-[14px] font-semibold border-b-2 transition-colors ${
                          editTab === "adjust"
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
                              className={`w-full aspect-square rounded-[6px] overflow-hidden border-2 ${
                                selectedFilter.name === f.name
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
                              className={`text-[12px] truncate max-w-full ${
                                selectedFilter.name === f.name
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
                              className="w-8 h-8 rounded-md hover:bg-[var(--ig-hover-bg)] text-[18px] flex items-center justify-center"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <>
                        {/* Location Row */}
                        <div className="px-4 py-3 flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={location}
                            onChange={(e) => setLocation(e.target.value)}
                            placeholder={t.createModal.addLocation}
                            className="w-full bg-transparent text-[15px] outline-none placeholder:text-[var(--ig-secondary-text)]"
                          />
                        </div>

                        {/* Collapsible Accessibility */}
                        <div>
                          <button
                            type="button"
                            onClick={() => setAccessibilityOpen((o) => !o)}
                            className="w-full px-4 py-3 flex items-center justify-between text-[15px] font-normal text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
                          >
                            <span>{t.settings.menu.accessibility}</span>
                            <SettingsDownChevronIcon
                              size={12}
                              className={`text-[var(--ig-secondary-text)] transition-transform ${
                                accessibilityOpen ? "rotate-180" : ""
                              }`}
                            />
                          </button>
                          {accessibilityOpen && (
                            <div className="px-4 pb-3">
                              <input
                                type="text"
                                value={altText}
                                onChange={(e) => setAltText(e.target.value)}
                                placeholder={t.createModal.altTextPlaceholder}
                                className="w-full h-[40px] px-3 rounded-[8px] border border-[var(--ig-separator)] bg-transparent text-[14px] outline-none focus:border-[var(--ig-primary-text)]"
                              />
                            </div>
                          )}
                        </div>

                        {/* Collapsible Advanced Settings (with official IgSwitch!) */}
                        <div>
                          <button
                            type="button"
                            onClick={() => setAdvancedOpen((o) => !o)}
                            className="w-full px-4 py-3 flex items-center justify-between text-[15px] font-normal text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
                          >
                            <span>{t.createModal.advancedSettings}</span>
                            <SettingsDownChevronIcon
                              size={12}
                              className={`text-[var(--ig-secondary-text)] transition-transform ${
                                advancedOpen ? "rotate-180" : ""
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
