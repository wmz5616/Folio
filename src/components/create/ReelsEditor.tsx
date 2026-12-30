"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/context/AppContext";
import { IgSwitch } from "@/components/settings/IgSwitch";
import {
  startReelTrackLoop,
  type SynthPlaybackHandle,
} from "@/lib/reel-audio-synth";

export interface ReelsEditorValue {
  trimStart: number;
  trimEnd: number;
  durationSec: number;
  coverTime: number;
  customCoverFile: File | null;
  customCoverUrl: string | null;
  audioName: string;
  subtitleText: string;
  showSubtitleOverlay: boolean;
  subtitleStyle: "classic" | "highlight" | "outline";
}

export const PRESET_REEL_AUDIO_TRACKS: Array<{
  id: string;
  title: string;
  artist: string;
}> = [
  { id: "original", title: "Original audio", artist: "Original" },
  { id: "lofi-sunset", title: "Lo-Fi Sunset", artist: "Warm Tape" },
  { id: "city-lights", title: "City Lights", artist: "Night Transit" },
  { id: "morning-acoustic", title: "Morning Acoustic", artist: "Sunday Room" },
  { id: "midnight-synth", title: "Midnight Synth", artist: "Retro Wave" },
  { id: "neon-drive", title: "Neon Drive", artist: "Tokyo Pulse" },
];

export interface ReelsEditorProps {
  mediaUrl: string;
  mediaType: "IMAGE" | "VIDEO";
  videoRef: React.RefObject<HTMLVideoElement | null>;
  value: ReelsEditorValue;
  onChange: (next: ReelsEditorValue) => void;
  defaultUsername: string;
}

export interface ReelsSubtitleOverlayProps {
  text: string;
  subtitleStyle: ReelsEditorValue["subtitleStyle"];
  visible?: boolean;
  className?: string;
}

type EditorTab = "clip" | "cover" | "audio" | "subtitles";

const MIN_CLIP_DURATION = 0.5;
const COVER_FRAME_COUNT = 5;

function formatMMSS(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "00:00";
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function clamp(num: number, min: number, max: number): number {
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

function round1(num: number): number {
  return Math.round(num * 10) / 10;
}

function waitForEvent(
  target: HTMLVideoElement,
  eventName: string,
  timeoutMs: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`Timeout waiting for ${eventName}`));
    }, timeoutMs);

    const onSuccess = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`Video error during ${eventName}`));
    };

    const cleanup = () => {
      window.clearTimeout(timer);
      target.removeEventListener(eventName, onSuccess);
      target.removeEventListener("error", onError);
    };

    target.addEventListener(eventName, onSuccess, { once: true });
    target.addEventListener("error", onError, { once: true });
  });
}

function drawVideoFrameToCanvas(
  video: HTMLVideoElement,
  maxDimension: number,
  quality: number
): { canvas: HTMLCanvasElement; dataUrl: string | null } | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const scale = Math.min(1, maxDimension / Math.max(vw, vh));
  const cw = Math.max(1, Math.round(vw * scale));
  const ch = Math.max(1, Math.round(vh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, cw, ch);

  let dataUrl: string | null = null;
  try {
    dataUrl = canvas.toDataURL("image/jpeg", quality);
  } catch {
    dataUrl = null;
  }
  return { canvas, dataUrl };
}

/**
 * Captures a single video frame at `timeSec` as a JPEG File for use as a Reel cover.
 * Returns null safely if video loading, seeking, or canvas export fails (e.g., CORS).
 */
export async function captureVideoCoverFile(
  videoUrl: string,
  timeSec: number
): Promise<File | null> {
  if (typeof window === "undefined" || !videoUrl) return null;

  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";

  try {
    const metadataPromise = waitForEvent(video, "loadedmetadata", 8000);
    video.src = videoUrl;
    video.load();
    await metadataPromise;

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const targetTime =
      duration > 0
        ? clamp(timeSec, 0, Math.max(0, duration - 0.05))
        : Math.max(0, timeSec);

    if (video.readyState < 2) {
      await waitForEvent(video, "loadeddata", 5000).catch(() => {});
    }

    if (Math.abs(video.currentTime - targetTime) > 0.04) {
      const seekPromise = waitForEvent(video, "seeked", 5000);
      video.currentTime = targetTime;
      await seekPromise;
    }

    const drawn = drawVideoFrameToCanvas(video, 1080, 0.9);
    if (!drawn) return null;

    const blob = await new Promise<Blob | null>((resolve) => {
      try {
        drawn.canvas.toBlob((b) => resolve(b), "image/jpeg", 0.9);
      } catch {
        resolve(null);
      }
    });

    if (!blob) return null;
    return new File([blob], "reel-cover.jpg", {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch {
    return null;
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
  }
}

/**
 * Presentational live subtitle overlay for the Reel preview canvas.
 */
export function ReelsSubtitleOverlay({
  text,
  subtitleStyle,
  visible = true,
  className = "",
}: ReelsSubtitleOverlayProps) {
  const trimmed = text.trim();
  if (!visible || !trimmed) return null;

  const styleClasses: Record<ReelsEditorValue["subtitleStyle"], string> = {
    classic:
      "text-white font-semibold drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]",
    highlight:
      "text-white font-semibold bg-[#0c1014]/82 px-3 py-1.5 rounded-[10px] shadow-[0_2px_12px_rgba(0,0,0,0.35)] backdrop-blur-[4px]",
    outline: "text-white font-extrabold tracking-[0.01em]",
  };

  const outlineInlineStyle: React.CSSProperties | undefined =
    subtitleStyle === "outline"
      ? {
          WebkitTextStroke: "1.2px rgba(0, 0, 0, 0.92)",
          paintOrder: "stroke fill",
          textShadow:
            "0 2px 0 rgba(0,0,0,0.9), 0 -1px 0 rgba(0,0,0,0.75), 1px 0 0 rgba(0,0,0,0.75), -1px 0 0 rgba(0,0,0,0.75), 0 4px 12px rgba(0,0,0,0.55)",
        }
      : undefined;

  return (
    <div
      className={`pointer-events-none select-none flex justify-center px-4 text-center ${className}`}
      aria-hidden="true"
    >
      <span
        className={`inline-block max-w-[92%] whitespace-pre-wrap break-words text-[15px] leading-[1.35] ${styleClasses[subtitleStyle]}`}
        style={outlineInlineStyle}
      >
        {trimmed}
      </span>
    </div>
  );
}

interface CoverFrameSnapshot {
  timeSec: number;
  dataUrl: string | null;
}

export function ReelsEditor({
  mediaUrl,
  mediaType,
  videoRef,
  value,
  onChange,
  defaultUsername,
}: ReelsEditorProps) {
  const { t } = useApp();
  const cm = t.createModal as unknown as Record<string, string | undefined>;

  const labels = useMemo(
    () => ({
      tabClip: cm.reelEditorTabClip ?? "Clip",
      tabCover: cm.reelEditorTabCover ?? "Cover",
      tabAudio: cm.reelEditorTabAudio ?? "Audio",
      tabSubtitles: cm.reelEditorTabSubtitles ?? "Captions",
      trimStart: cm.reelTrimStart ?? "Start",
      trimEnd: cm.reelTrimEnd ?? "End",
      duration: cm.reelDuration ?? "Duration",
      customCover: cm.reelCustomCover ?? "Upload custom cover",
      audioOriginal: cm.reelAudioOriginal ?? "Original audio",
      audioCustomPlaceholder:
        cm.reelAudioCustomPlaceholder ?? "Enter custom audio name...",
      subtitlePlaceholder:
        cm.reelSubtitlePlaceholder ?? "Type captions to display on your Reel...",
      subtitleShow: cm.reelSubtitleShow ?? "Show captions on video",
    }),
    [
      cm.reelAudioCustomPlaceholder,
      cm.reelAudioOriginal,
      cm.reelCustomCover,
      cm.reelDuration,
      cm.reelEditorTabAudio,
      cm.reelEditorTabClip,
      cm.reelEditorTabCover,
      cm.reelEditorTabSubtitles,
      cm.reelSubtitlePlaceholder,
      cm.reelSubtitleShow,
      cm.reelTrimEnd,
      cm.reelTrimStart,
    ]
  );

  const [activeTab, setActiveTab] = useState<EditorTab>("clip");
  const [sourceDuration, setSourceDuration] = useState<number>(() =>
    value.durationSec > 0 ? value.durationSec : 0
  );
  const [playheadSec, setPlayheadSec] = useState<number>(0);
  const [frames, setFrames] = useState<CoverFrameSnapshot[]>([]);
  const [extractingFrames, setExtractingFrames] = useState<boolean>(false);

  const coverFileInputRef = useRef<HTMLInputElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const draggingHandleRef = useRef<"start" | "end" | null>(null);
  const ownedCoverUrlsRef = useRef<Set<string>>(new Set());

  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const commitChange = useCallback((patch: Partial<ReelsEditorValue>) => {
    onChangeRef.current({ ...valueRef.current, ...patch });
  }, []);

  const syncDuration = useCallback(
    (rawDuration: number) => {
      if (!Number.isFinite(rawDuration) || rawDuration <= 0) return;
      const dur = round1(rawDuration);
      setSourceDuration(dur);

      const current = valueRef.current;
      const minGap = Math.min(MIN_CLIP_DURATION, dur);
      const needsInit = current.trimEnd <= 0 || current.durationSec <= 0;
      const outOfBounds =
        current.trimEnd > dur + 0.05 || current.trimStart >= dur;

      if (needsInit || outOfBounds) {
        const nextStart = outOfBounds ? 0 : clamp(current.trimStart, 0, Math.max(0, dur - minGap));
        const nextEnd = dur;
        const nextCover = clamp(current.coverTime, nextStart, nextEnd);
        onChangeRef.current({
          ...current,
          trimStart: round1(nextStart),
          trimEnd: round1(nextEnd),
          durationSec: round1(Math.max(0.1, nextEnd - nextStart)),
          coverTime: round1(nextCover),
        });
      }
    },
    []
  );

  // Read real video duration from videoRef and fallback metadata probe
  useEffect(() => {
    if (mediaType !== "VIDEO" || !mediaUrl) {
      setSourceDuration(0);
      setPlayheadSec(0);
      return;
    }

    let cancelled = false;
    const videoEl = videoRef.current;

    const handleMeta = () => {
      if (cancelled || !videoEl) return;
      if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
        syncDuration(videoEl.duration);
      }
    };

    const handleTimeUpdate = () => {
      if (cancelled || !videoEl) return;
      setPlayheadSec(videoEl.currentTime);
    };

    if (videoEl) {
      if (videoEl.readyState >= 1 && Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
        syncDuration(videoEl.duration);
      }
      videoEl.addEventListener("loadedmetadata", handleMeta);
      videoEl.addEventListener("durationchange", handleMeta);
      videoEl.addEventListener("timeupdate", handleTimeUpdate);
    }

    // Fallback metadata probe in case videoRef mounts later or hasn't loaded metadata yet
    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.muted = true;
    probe.playsInline = true;
    const onProbeMeta = () => {
      if (!cancelled && Number.isFinite(probe.duration) && probe.duration > 0) {
        syncDuration(probe.duration);
      }
    };
    probe.addEventListener("loadedmetadata", onProbeMeta, { once: true });
    probe.src = mediaUrl;
    probe.load();

    return () => {
      cancelled = true;
      if (videoEl) {
        videoEl.removeEventListener("loadedmetadata", handleMeta);
        videoEl.removeEventListener("durationchange", handleMeta);
        videoEl.removeEventListener("timeupdate", handleTimeUpdate);
      }
      probe.removeEventListener("loadedmetadata", onProbeMeta);
      probe.removeAttribute("src");
      probe.load();
    };
  }, [mediaType, mediaUrl, syncDuration, videoRef]);

  // Auto-extract 5 frame thumbnails across the video duration
  useEffect(() => {
    if (mediaType !== "VIDEO" || !mediaUrl || sourceDuration <= 0) {
      setFrames([]);
      setExtractingFrames(false);
      return;
    }

    let cancelled = false;
    const sampleTimes = Array.from({ length: COVER_FRAME_COUNT }, (_, idx) => {
      const ratio = 0.04 + (idx / (COVER_FRAME_COUNT - 1)) * 0.9;
      return round1(clamp(sourceDuration * ratio, 0, Math.max(0, sourceDuration - 0.05)));
    });

    // Populate timestamp placeholders immediately so UI stays responsive even if extraction fails
    setFrames(sampleTimes.map((timeSec) => ({ timeSec, dataUrl: null })));
    setExtractingFrames(true);

    const offscreen = document.createElement("video");
    offscreen.crossOrigin = "anonymous";
    offscreen.muted = true;
    offscreen.playsInline = true;
    offscreen.preload = "auto";

    (async () => {
      try {
        const metaReady = waitForEvent(offscreen, "loadedmetadata", 8000);
        offscreen.src = mediaUrl;
        offscreen.load();
        await metaReady;

        if (offscreen.readyState < 2) {
          await waitForEvent(offscreen, "loadeddata", 5000).catch(() => {});
        }

        const results: CoverFrameSnapshot[] = [];
        for (const timeSec of sampleTimes) {
          if (cancelled) break;
          let dataUrl: string | null = null;
          try {
            if (Math.abs(offscreen.currentTime - timeSec) > 0.04) {
              const seekReady = waitForEvent(offscreen, "seeked", 4000);
              offscreen.currentTime = timeSec;
              await seekReady;
            }
            const drawn = drawVideoFrameToCanvas(offscreen, 220, 0.78);
            dataUrl = drawn?.dataUrl ?? null;
          } catch {
            dataUrl = null;
          }
          results.push({ timeSec, dataUrl });
          if (!cancelled) {
            setFrames((prev) => {
              const next = [...prev];
              const idx = results.length - 1;
              if (next[idx]) next[idx] = { timeSec, dataUrl };
              return next;
            });
          }
        }
      } catch {
        // Safe fallback: timestamp cards remain clickable
      } finally {
        offscreen.pause();
        offscreen.removeAttribute("src");
        offscreen.load();
        if (!cancelled) setExtractingFrames(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mediaType, mediaUrl, sourceDuration]);

  const seekPreviewVideo = useCallback(
    (timeSec: number) => {
      const videoEl = videoRef.current;
      if (!videoEl || !Number.isFinite(timeSec)) return;
      try {
        const maxT =
          Number.isFinite(videoEl.duration) && videoEl.duration > 0
            ? Math.max(0, videoEl.duration - 0.02)
            : timeSec;
        const target = clamp(timeSec, 0, maxT);
        videoEl.currentTime = target;
        setPlayheadSec(target);
      } catch {
        // Ignore seek errors on unready media elements
      }
    },
    [videoRef]
  );

  const effectiveDuration =
    sourceDuration > 0
      ? sourceDuration
      : value.trimEnd > 0
        ? value.trimEnd
        : Math.max(value.durationSec, 1);

  const minGap = Math.min(MIN_CLIP_DURATION, effectiveDuration);
  const safeTrimStart = clamp(value.trimStart, 0, Math.max(0, effectiveDuration - minGap));
  const safeTrimEnd = clamp(
    value.trimEnd > 0 ? value.trimEnd : effectiveDuration,
    Math.min(effectiveDuration, safeTrimStart + minGap),
    effectiveDuration
  );
  const trimmedDuration = Math.max(0.1, round1(safeTrimEnd - safeTrimStart));

  const updateTrimStart = useCallback(
    (nextRaw: number) => {
      const start = round1(clamp(nextRaw, 0, Math.max(0, safeTrimEnd - minGap)));
      const dur = round1(Math.max(0.1, safeTrimEnd - start));
      const coverTime = clamp(valueRef.current.coverTime, start, safeTrimEnd);
      commitChange({
        trimStart: start,
        trimEnd: round1(safeTrimEnd),
        durationSec: dur,
        coverTime: round1(coverTime),
      });
      seekPreviewVideo(start);
    },
    [commitChange, minGap, safeTrimEnd, seekPreviewVideo]
  );

  const updateTrimEnd = useCallback(
    (nextRaw: number) => {
      const end = round1(
        clamp(nextRaw, Math.min(effectiveDuration, safeTrimStart + minGap), effectiveDuration)
      );
      const dur = round1(Math.max(0.1, end - safeTrimStart));
      const coverTime = clamp(valueRef.current.coverTime, safeTrimStart, end);
      commitChange({
        trimStart: round1(safeTrimStart),
        trimEnd: end,
        durationSec: dur,
        coverTime: round1(coverTime),
      });
      seekPreviewVideo(end);
    },
    [commitChange, effectiveDuration, minGap, safeTrimStart, seekPreviewVideo]
  );

  const handleTimelinePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const handle = draggingHandleRef.current;
      const track = timelineRef.current;
      if (!handle || !track || effectiveDuration <= 0) return;

      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = clamp((e.clientX - rect.left) / rect.width, 0, 1);
      const targetSec = ratio * effectiveDuration;

      if (handle === "start") {
        updateTrimStart(targetSec);
      } else {
        updateTrimEnd(targetSec);
      }
    },
    [effectiveDuration, updateTrimEnd, updateTrimStart]
  );

  const stopTimelineDrag = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingHandleRef.current) {
      draggingHandleRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture was already released
      }
    }
  }, []);

  const handleCustomCoverSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const prevUrl = value.customCoverUrl;
    if (prevUrl && ownedCoverUrlsRef.current.has(prevUrl)) {
      URL.revokeObjectURL(prevUrl);
      ownedCoverUrlsRef.current.delete(prevUrl);
    }

    const nextUrl = URL.createObjectURL(file);
    ownedCoverUrlsRef.current.add(nextUrl);
    commitChange({ customCoverFile: file, customCoverUrl: nextUrl });
  };

  const handleClearCustomCover = () => {
    const prevUrl = value.customCoverUrl;
    if (prevUrl && ownedCoverUrlsRef.current.has(prevUrl)) {
      URL.revokeObjectURL(prevUrl);
      ownedCoverUrlsRef.current.delete(prevUrl);
    }
    commitChange({ customCoverFile: null, customCoverUrl: null });
  };

  const handleSelectCoverTime = (timeSec: number) => {
    const clamped = round1(clamp(timeSec, 0, effectiveDuration));
    if (value.customCoverUrl && ownedCoverUrlsRef.current.has(value.customCoverUrl)) {
      URL.revokeObjectURL(value.customCoverUrl);
      ownedCoverUrlsRef.current.delete(value.customCoverUrl);
    }
    commitChange({
      coverTime: clamped,
      customCoverFile: null,
      customCoverUrl: null,
    });
    seekPreviewVideo(clamped);
  };

  const previewAudioHandleRef = useRef<SynthPlaybackHandle | null>(null);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);

  const stopTrackPreview = useCallback(() => {
    if (previewAudioHandleRef.current) {
      previewAudioHandleRef.current.stop();
      previewAudioHandleRef.current = null;
    }
    setPlayingTrackId(null);
  }, []);

  useEffect(() => {
    return () => {
      if (previewAudioHandleRef.current) {
        previewAudioHandleRef.current.stop();
        previewAudioHandleRef.current = null;
      }
    };
  }, []);

  const handleToggleTrackPreview = (trackId: string) => {
    if (trackId === "original") {
      stopTrackPreview();
      return;
    }
    if (playingTrackId === trackId) {
      stopTrackPreview();
      return;
    }
    stopTrackPreview();
    const handle = startReelTrackLoop(trackId);
    if (handle) {
      previewAudioHandleRef.current = handle;
      setPlayingTrackId(trackId);
    }
  };

  const handleSelectPresetAudio = (track: { id: string; title: string; artist: string }) => {
    if (track.id === "original") {
      stopTrackPreview();
      commitChange({ audioName: labels.audioOriginal });
    } else {
      commitChange({ audioName: `${track.title} · ${track.artist}` });
      handleToggleTrackPreview(track.id);
    }
  };

  const isTrackSelected = (track: { id: string; title: string; artist: string }) => {
    const current = value.audioName.trim();
    if (track.id === "original") {
      return (
        !current ||
        current === labels.audioOriginal ||
        current === "Original audio" ||
        current === `${labels.audioOriginal} · ${defaultUsername}`
      );
    }
    return (
      current === `${track.title} · ${track.artist}` ||
      current === track.title
    );
  };

  const startPct = effectiveDuration > 0 ? (safeTrimStart / effectiveDuration) * 100 : 0;
  const endPct = effectiveDuration > 0 ? (safeTrimEnd / effectiveDuration) * 100 : 100;
  const playheadPct =
    effectiveDuration > 0 ? clamp((playheadSec / effectiveDuration) * 100, 0, 100) : 0;
  const isTrimmed = safeTrimStart > 0.05 || safeTrimEnd < effectiveDuration - 0.05;

  const tabs: Array<{
    id: EditorTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "clip",
      label: labels.tabClip,
      icon: (
        <svg viewBox="0 0 24 24" className="w-[15px] h-[15px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="6" cy="6" r="2.5" />
          <circle cx="6" cy="18" r="2.5" />
          <line x1="20" y1="4" x2="8.1" y2="15.9" />
          <line x1="14.5" y1="14.5" x2="20" y2="20" />
          <line x1="8.1" y1="8.1" x2="12" y2="12" />
        </svg>
      ),
    },
    {
      id: "cover",
      label: labels.tabCover,
      icon: (
        <svg viewBox="0 0 24 24" className="w-[15px] h-[15px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <path d="M21 15l-5-5L5 21" />
        </svg>
      ),
    },
    {
      id: "audio",
      label: labels.tabAudio,
      icon: (
        <svg viewBox="0 0 24 24" className="w-[15px] h-[15px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
      ),
    },
    {
      id: "subtitles",
      label: labels.tabSubtitles,
      icon: (
        <svg viewBox="0 0 24 24" className="w-[15px] h-[15px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="5" width="20" height="14" rx="2.5" />
          <line x1="6" y1="11" x2="11" y2="11" />
          <line x1="13" y1="11" x2="18" y2="11" />
          <line x1="6" y1="15" x2="15" y2="15" />
        </svg>
      ),
    },
  ];

  const subtitleStyles: Array<{
    id: ReelsEditorValue["subtitleStyle"];
    label: string;
    sampleClass: string;
    sampleStyle?: React.CSSProperties;
  }> = [
    {
      id: "classic",
      label: "Classic",
      sampleClass: "text-white font-semibold drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]",
    },
    {
      id: "highlight",
      label: "Highlight",
      sampleClass: "text-white font-semibold bg-[#0c1014]/88 px-2 py-0.5 rounded-[6px]",
    },
    {
      id: "outline",
      label: "Outline",
      sampleClass: "text-white font-extrabold",
      sampleStyle: {
        WebkitTextStroke: "0.9px rgba(0,0,0,0.92)",
        paintOrder: "stroke fill",
        textShadow: "0 1px 3px rgba(0,0,0,0.85)",
      },
    },
  ];

  return (
    <div className="flex flex-col gap-3 w-full">
      {/* 4-Tab Bar */}
      <div
        role="tablist"
        className="grid grid-cols-4 gap-1 p-1 rounded-[12px] bg-[var(--ig-secondary-bg)] border border-[var(--ig-subtle-border)]"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1 py-2 px-1.5 rounded-[9px] text-[12px] font-semibold transition-all duration-150 whitespace-nowrap ${
                active
                  ? "bg-[var(--ig-primary-bg)] text-[var(--ig-primary-text)] shadow-[0_1px_4px_rgba(0,0,0,0.12)]"
                  : "text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)]"
              }`}
            >
              {tab.icon}
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content Panel */}
      <div className="rounded-[12px] border border-[var(--ig-separator)] bg-[var(--ig-primary-bg)] p-3">
        {/* 1. CLIP TAB */}
        {activeTab === "clip" && (
          <div className="flex flex-col gap-3">
            {mediaType === "IMAGE" ? (
              <div className="flex items-start gap-2.5 rounded-[10px] bg-[var(--ig-secondary-bg)] p-3 text-[13px] text-[var(--ig-secondary-text)]">
                <svg viewBox="0 0 24 24" className="w-[18px] h-[18px] shrink-0 mt-0.5 text-[var(--ig-primary-text)]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <circle cx="12" cy="16" r="0.6" fill="currentColor" />
                </svg>
                <div className="flex flex-col gap-1">
                  <span className="font-semibold text-[var(--ig-primary-text)]">
                    Photo Reel
                  </span>
                  <span className="leading-[1.4]">
                    Video trimming is available for video uploads. You can still customize your cover, audio, and captions for this Reel.
                  </span>
                </div>
              </div>
            ) : (
              <>
                {/* Live mm:ss Readouts */}
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-1 rounded-[7px] bg-[var(--ig-secondary-bg)] text-[var(--ig-primary-text)] font-mono font-medium">
                      {labels.trimStart}: {formatMMSS(safeTrimStart)}
                    </span>
                    <span className="text-[var(--ig-tertiary-text)]">–</span>
                    <span className="px-2 py-1 rounded-[7px] bg-[var(--ig-secondary-bg)] text-[var(--ig-primary-text)] font-mono font-medium">
                      {labels.trimEnd}: {formatMMSS(safeTrimEnd)}
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[var(--ig-primary-button)]/14 text-[var(--ig-primary-button)] font-mono font-semibold whitespace-nowrap">
                    {labels.duration} {formatMMSS(trimmedDuration)}
                  </span>
                </div>

                {/* Visual Timeline Bar with Filmstrip & Draggable Handles */}
                <div
                  ref={timelineRef}
                  onPointerMove={handleTimelinePointerMove}
                  onPointerUp={stopTimelineDrag}
                  onPointerCancel={stopTimelineDrag}
                  onClick={(e) => {
                    if (draggingHandleRef.current || effectiveDuration <= 0) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    if (rect.width <= 0) return;
                    const ratio = clamp((e.clientX - rect.left) / rect.width, 0, 1);
                    seekPreviewVideo(ratio * effectiveDuration);
                  }}
                  className="relative h-[52px] w-full rounded-[10px] overflow-hidden bg-[var(--ig-secondary-bg)] border border-[var(--ig-separator)] select-none touch-none cursor-pointer"
                >
                  {/* Filmstrip background thumbnails */}
                  <div className="absolute inset-0 flex">
                    {frames.length > 0
                      ? frames.map((f, i) => (
                          <div
                            key={`${f.timeSec}-${i}`}
                            className="flex-1 h-full overflow-hidden border-r border-black/15 last:border-r-0"
                          >
                            {f.dataUrl ? (
                              <img
                                src={f.dataUrl}
                                alt=""
                                draggable={false}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full bg-gradient-to-br from-[#2b3036] to-[#1a1e23] opacity-70" />
                            )}
                          </div>
                        ))
                      : Array.from({ length: 12 }).map((_, i) => (
                          <div
                            key={i}
                            className="flex-1 h-full border-r border-[var(--ig-separator)] last:border-r-0 opacity-45"
                            style={{
                              background:
                                i % 2 === 0
                                  ? "var(--ig-highlight-bg)"
                                  : "var(--ig-secondary-bg)",
                            }}
                          />
                        ))}
                  </div>

                  {/* Dimmed excluded regions */}
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 left-0 bg-black/58"
                    style={{ width: `${startPct}%` }}
                  />
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 right-0 bg-black/58"
                    style={{ width: `${Math.max(0, 100 - endPct)}%` }}
                  />

                  {/* Active highlighted trim segment */}
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 border-y-[2.5px] border-[#4a5df9] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.28)]"
                    style={{
                      left: `${startPct}%`,
                      width: `${Math.max(0, endPct - startPct)}%`,
                    }}
                  />

                  {/* Playhead indicator */}
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_4px_rgba(0,0,0,0.8)]"
                    style={{ left: `calc(${playheadPct}% - 1px)` }}
                  />

                  {/* Start Handle */}
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label={labels.trimStart}
                    aria-valuemin={0}
                    aria-valuemax={Math.max(0, round1(safeTrimEnd - minGap))}
                    aria-valuenow={safeTrimStart}
                    aria-valuetext={formatMMSS(safeTrimStart)}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      draggingHandleRef.current = "start";
                      e.currentTarget.parentElement?.setPointerCapture(e.pointerId);
                    }}
                    className="absolute top-0 bottom-0 w-[12px] bg-[#4a5df9] flex items-center justify-center cursor-ew-resize rounded-l-[4px] shadow-[0_0_6px_rgba(0,0,0,0.4)]"
                    style={{ left: `clamp(0px, calc(${startPct}% - 2px), calc(100% - 12px))` }}
                  >
                    <span className="w-[2px] h-4 rounded-full bg-white/90" />
                  </div>

                  {/* End Handle */}
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label={labels.trimEnd}
                    aria-valuemin={Math.min(effectiveDuration, round1(safeTrimStart + minGap))}
                    aria-valuemax={effectiveDuration}
                    aria-valuenow={safeTrimEnd}
                    aria-valuetext={formatMMSS(safeTrimEnd)}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      draggingHandleRef.current = "end";
                      e.currentTarget.parentElement?.setPointerCapture(e.pointerId);
                    }}
                    className="absolute top-0 bottom-0 w-[12px] bg-[#4a5df9] flex items-center justify-center cursor-ew-resize rounded-r-[4px] shadow-[0_0_6px_rgba(0,0,0,0.4)]"
                    style={{
                      left: `clamp(0px, calc(${endPct}% - 10px), calc(100% - 12px))`,
                    }}
                  >
                    <span className="w-[2px] h-4 rounded-full bg-white/90" />
                  </div>
                </div>

                {/* Precision Start & End Range Sliders */}
                <div className="flex flex-col gap-2.5 pt-0.5">
                  <label className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-[var(--ig-secondary-text)]">
                        {labels.trimStart}
                      </span>
                      <span className="font-mono text-[var(--ig-primary-text)]">
                        {formatMMSS(safeTrimStart)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0.1, round1(safeTrimEnd - minGap))}
                      step={0.1}
                      value={safeTrimStart}
                      onChange={(e) => updateTrimStart(parseFloat(e.target.value))}
                      className="w-full h-1.5 rounded-full accent-[#4a5df9] bg-[var(--ig-secondary-bg)] cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-[var(--ig-secondary-text)]">
                        {labels.trimEnd}
                      </span>
                      <span className="font-mono text-[var(--ig-primary-text)]">
                        {formatMMSS(safeTrimEnd)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={Math.min(effectiveDuration, round1(safeTrimStart + minGap))}
                      max={Math.max(minGap, effectiveDuration)}
                      step={0.1}
                      value={safeTrimEnd}
                      onChange={(e) => updateTrimEnd(parseFloat(e.target.value))}
                      className="w-full h-1.5 rounded-full accent-[#4a5df9] bg-[var(--ig-secondary-bg)] cursor-pointer"
                    />
                  </label>
                </div>

                {isTrimmed && (
                  <button
                    type="button"
                    onClick={() => {
                      commitChange({
                        trimStart: 0,
                        trimEnd: round1(effectiveDuration),
                        durationSec: round1(effectiveDuration),
                        coverTime: round1(clamp(value.coverTime, 0, effectiveDuration)),
                      });
                      seekPreviewVideo(0);
                    }}
                    className="self-end text-[12px] font-semibold text-[var(--ig-primary-link-text)] hover:opacity-80 transition-opacity"
                  >
                    Reset trim
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {/* 2. COVER TAB */}
        {activeTab === "cover" && (
          <div className="flex flex-col gap-3">
            {mediaType === "VIDEO" && (
              <>
                <div className="grid grid-cols-5 gap-1.5">
                  {(frames.length > 0
                    ? frames
                    : Array.from({ length: COVER_FRAME_COUNT }, (_, idx) => ({
                        timeSec: round1((idx / (COVER_FRAME_COUNT - 1)) * effectiveDuration),
                        dataUrl: null,
                      }))
                  ).map((frame, idx) => {
                    const isSelected =
                      !value.customCoverUrl &&
                      Math.abs(value.coverTime - frame.timeSec) <=
                        Math.max(0.35, effectiveDuration / (COVER_FRAME_COUNT * 2.2));
                    return (
                      <button
                        key={`${frame.timeSec}-${idx}`}
                        type="button"
                        onClick={() => handleSelectCoverTime(frame.timeSec)}
                        className={`relative aspect-[9/16] rounded-[8px] overflow-hidden border-2 transition-all bg-[var(--ig-secondary-bg)] ${
                          isSelected
                            ? "border-[#4a5df9] scale-[1.03] shadow-[0_2px_10px_rgba(74,93,249,0.3)]"
                            : "border-transparent hover:border-[var(--ig-stroke)]"
                        }`}
                        title={formatMMSS(frame.timeSec)}
                      >
                        {frame.dataUrl ? (
                          <img
                            src={frame.dataUrl}
                            alt={formatMMSS(frame.timeSec)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div
                            className={`w-full h-full flex flex-col items-center justify-center gap-1 px-1 ${
                              extractingFrames ? "animate-pulse" : ""
                            } bg-gradient-to-b from-[#2c3138] to-[#171a1f] text-white/85`}
                          >
                            <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 opacity-70" fill="currentColor">
                              <path d="M8 5v14l11-7z" />
                            </svg>
                            <span className="text-[10px] font-mono">
                              {formatMMSS(frame.timeSec)}
                            </span>
                          </div>
                        )}
                        <span className="absolute bottom-0.5 right-0.5 px-1 py-0 rounded bg-black/65 text-[9px] font-mono text-white leading-[1.4]">
                          {formatMMSS(frame.timeSec)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Frame Scrubber Slider */}
                <label className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-medium text-[var(--ig-secondary-text)]">
                      Frame position
                    </span>
                    <span className="font-mono text-[var(--ig-primary-text)]">
                      {formatMMSS(value.coverTime)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0.1, effectiveDuration)}
                    step={0.1}
                    value={clamp(value.coverTime, 0, Math.max(0.1, effectiveDuration))}
                    onChange={(e) => handleSelectCoverTime(parseFloat(e.target.value))}
                    className="w-full h-1.5 rounded-full accent-[#4a5df9] bg-[var(--ig-secondary-bg)] cursor-pointer"
                  />
                </label>
              </>
            )}

            {/* Custom Cover Upload (IMAGE & VIDEO) */}
            <div className="flex items-center gap-3 pt-1 border-t border-[var(--ig-separator)]">
              <div className="relative w-[48px] h-[64px] shrink-0 rounded-[8px] overflow-hidden border border-[var(--ig-separator)] bg-[var(--ig-secondary-bg)] flex items-center justify-center">
                {value.customCoverUrl ? (
                  <img
                    src={value.customCoverUrl}
                    alt={labels.customCover}
                    className="w-full h-full object-cover"
                  />
                ) : mediaType === "IMAGE" && mediaUrl ? (
                  <img
                    src={mediaUrl}
                    alt="Current cover"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <svg viewBox="0 0 24 24" className="w-5 h-5 text-[var(--ig-secondary-text)]" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <rect x="3" y="3" width="18" height="18" rx="3" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <path d="M21 15l-5-5L5 21" />
                  </svg>
                )}
              </div>

              <div className="flex flex-col gap-1.5 flex-1 min-w-0">
                <input
                  ref={coverFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleCustomCoverSelected}
                />
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => coverFileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-[8px] bg-[var(--ig-secondary-button)] hover:bg-[var(--ig-secondary-button-hover)] text-[var(--ig-primary-text)] text-[12px] font-semibold transition-colors"
                  >
                    {labels.customCover}
                  </button>
                  {value.customCoverUrl && (
                    <button
                      type="button"
                      onClick={handleClearCustomCover}
                      className="px-2.5 py-1.5 rounded-[8px] text-[12px] font-semibold text-[var(--ig-destructive)] hover:bg-[var(--ig-hover-bg)] transition-colors"
                    >
                      Reset
                    </button>
                  )}
                </div>
                {value.customCoverFile && (
                  <span className="text-[11px] text-[var(--ig-secondary-text)] truncate">
                    {value.customCoverFile.name}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 3. AUDIO TAB */}
        {activeTab === "audio" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {PRESET_REEL_AUDIO_TRACKS.map((track) => {
                const selected = isTrackSelected(track);
                const displayTitle =
                  track.id === "original" ? labels.audioOriginal : track.title;
                const displayArtist =
                  track.id === "original" ? defaultUsername || "Creator" : track.artist;

                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => handleSelectPresetAudio(track)}
                    className={`flex items-center gap-2.5 px-2.5 py-2 rounded-[10px] border text-left transition-all ${
                      selected
                        ? "border-[#4a5df9] bg-[#4a5df9]/10 text-[var(--ig-primary-text)]"
                        : "border-[var(--ig-separator)] bg-[var(--ig-secondary-bg)]/60 hover:bg-[var(--ig-hover-bg)] text-[var(--ig-primary-text)]"
                    }`}
                  >
                    <span
                      className={`w-[30px] h-[30px] shrink-0 rounded-[8px] flex items-center justify-center ${
                        selected
                          ? "bg-[#4a5df9] text-white"
                          : "bg-[var(--ig-elevated-bg)] text-[var(--ig-secondary-text)] border border-[var(--ig-subtle-border)]"
                      }`}
                    >
                      {playingTrackId === track.id ? (
                        <svg viewBox="0 0 24 24" className="w-[14px] h-[14px]" fill="currentColor">
                          <rect x="6" y="5" width="4" height="14" rx="1" />
                          <rect x="14" y="5" width="4" height="14" rx="1" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" className="w-[14px] h-[14px]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M9 18V5l12-2v13" />
                          <circle cx="6" cy="18" r="2.8" />
                          <circle cx="18" cy="16" r="2.8" />
                        </svg>
                      )}
                    </span>
                    <div className="flex flex-col min-w-0 flex-1">
                      <span className="text-[12.5px] font-semibold truncate leading-[1.25]">
                        {displayTitle}
                      </span>
                      <span className="text-[11px] text-[var(--ig-secondary-text)] truncate leading-[1.25]">
                        {displayArtist}
                      </span>
                    </div>
                    {selected && (
                      <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0 text-[#4a5df9]" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Custom audio input */}
            <div className="relative flex items-center">
              <input
                type="text"
                value={value.audioName}
                onChange={(e) => commitChange({ audioName: e.target.value })}
                placeholder={labels.audioCustomPlaceholder}
                maxLength={80}
                className="w-full h-[38px] pl-3 pr-8 rounded-[10px] bg-[var(--ig-secondary-bg)] border border-[var(--ig-separator)] text-[13px] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-tertiary-text)] outline-none focus:border-[#4a5df9] transition-colors"
              />
              {value.audioName && (
                <button
                  type="button"
                  aria-label="Clear audio name"
                  onClick={() => commitChange({ audioName: "" })}
                  className="absolute right-2 w-5 h-5 rounded-full flex items-center justify-center text-[var(--ig-secondary-text)] hover:text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
                >
                  <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              )}
            </div>
          </div>
        )}

        {/* 4. CAPTIONS / SUBTITLES TAB */}
        {activeTab === "subtitles" && (
          <div className="flex flex-col gap-3">
            {/* Show subtitle toggle */}
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] font-medium text-[var(--ig-primary-text)]">
                {labels.subtitleShow}
              </span>
              <IgSwitch
                checked={value.showSubtitleOverlay}
                onChange={(checked) =>
                  commitChange({ showSubtitleOverlay: checked })
                }
                ariaLabel={labels.subtitleShow}
              />
            </div>

            {/* Subtitle text input */}
            <div className="relative">
              <textarea
                value={value.subtitleText}
                onChange={(e) => {
                  const nextText = e.target.value;
                  commitChange({
                    subtitleText: nextText,
                    ...(nextText.trim() && !value.showSubtitleOverlay
                      ? { showSubtitleOverlay: true }
                      : {}),
                  });
                }}
                placeholder={labels.subtitlePlaceholder}
                rows={2}
                maxLength={140}
                className="w-full resize-none rounded-[10px] bg-[var(--ig-secondary-bg)] border border-[var(--ig-separator)] px-3 py-2 text-[13px] leading-[1.4] text-[var(--ig-primary-text)] placeholder:text-[var(--ig-tertiary-text)] outline-none focus:border-[#4a5df9] transition-colors"
              />
              <div className="flex items-center justify-between mt-1 px-0.5 text-[11px] text-[var(--ig-tertiary-text)]">
                <span>
                  {value.subtitleText.trim() && value.showSubtitleOverlay
                    ? "Live on preview"
                    : "Overlay hidden"}
                </span>
                <span className="font-mono">{value.subtitleText.length}/140</span>
              </div>
            </div>

            {/* 3 Style Pills */}
            <div className="grid grid-cols-3 gap-1.5">
              {subtitleStyles.map((item) => {
                const active = value.subtitleStyle === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => commitChange({ subtitleStyle: item.id })}
                    className={`flex flex-col items-center justify-center gap-1 py-2 px-2 rounded-[10px] border transition-all ${
                      active
                        ? "border-[#4a5df9] bg-[#4a5df9]/10"
                        : "border-[var(--ig-separator)] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-hover-bg)]"
                    }`}
                  >
                    <span className="flex items-center justify-center h-[24px] w-full rounded-[6px] bg-gradient-to-r from-[#2c3138] via-[#414852] to-[#2c3138] px-1">
                      <span
                        className={`text-[11px] leading-none ${item.sampleClass}`}
                        style={item.sampleStyle}
                      >
                        Aa
                      </span>
                    </span>
                    <span
                      className={`text-[12px] font-semibold ${
                        active
                          ? "text-[#4a5df9]"
                          : "text-[var(--ig-secondary-text)]"
                      }`}
                    >
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Mini preview */}
            {value.subtitleText.trim() && value.showSubtitleOverlay && (
              <div className="rounded-[10px] py-3 px-2 bg-gradient-to-br from-[#1f242b] via-[#2c333d] to-[#171b20] border border-[var(--ig-subtle-border)]">
                <ReelsSubtitleOverlay
                  text={value.subtitleText}
                  subtitleStyle={value.subtitleStyle}
                  visible={value.showSubtitleOverlay}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
