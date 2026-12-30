import { startReelTrackLoop, findReelTrackByIdOrName } from "./reel-audio-synth";

export interface TrimAndMixOptions {
  sourceFile: File;
  videoUrl: string;
  trimStart: number;
  trimEnd: number;
  originalDuration: number;
  audioName?: string;
}

function pickRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4",
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";
}

/**
 * Performs real client-side video trimming and optional preset audio mixing using
 * Canvas captureStream + Web Audio + MediaRecorder.
 * Falls back cleanly to `sourceFile` when no trim/mix is needed or unsupported.
 */
export async function trimAndMixReelVideo(opts: TrimAndMixOptions): Promise<File> {
  const { sourceFile, videoUrl, trimStart, trimEnd, originalDuration, audioName } = opts;
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    return sourceFile;
  }

  const presetTrack = findReelTrackByIdOrName(audioName);
  const needsTrim =
    originalDuration > 0 &&
    (trimStart > 0.15 || (trimEnd > 0 && originalDuration - trimEnd > 0.15));
  const needsAudioMix = Boolean(presetTrack);

  if (!needsTrim && !needsAudioMix) {
    return sourceFile;
  }

  const start = Math.max(0, trimStart);
  const end =
    trimEnd > start + 0.3
      ? Math.min(trimEnd, originalDuration || trimEnd)
      : Math.max(start + 1, originalDuration || 5);
  const clipDurationSec = Math.min(30, Math.max(0.5, end - start));

  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.playsInline = true;
  video.preload = "auto";
  video.muted = needsAudioMix;
  video.src = videoUrl;

  let audioCtx: AudioContext | null = null;
  let synthHandle: { stop: () => void } | null = null;
  let rafId = 0;

  try {
    await new Promise<void>((resolve, reject) => {
      const t = window.setTimeout(() => reject(new Error("timeout")), 8000);
      video.onloadedmetadata = () => {
        window.clearTimeout(t);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(t);
        reject(new Error("video error"));
      };
      video.load();
    });

    const vw = video.videoWidth || 720;
    const vh = video.videoHeight || 1280;
    const scale = Math.min(1, 720 / Math.max(vw, vh));
    const cw = Math.max(2, Math.round((vw * scale) / 2) * 2);
    const ch = Math.max(2, Math.round((vh * scale) / 2) * 2);

    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d || typeof canvas.captureStream !== "function") {
      return sourceFile;
    }

    // Seek to trimStart
    if (start > 0.05) {
      await new Promise<void>((resolve) => {
        const t = window.setTimeout(resolve, 2500);
        video.onseeked = () => {
          window.clearTimeout(t);
          resolve();
        };
        video.currentTime = start;
      });
    }

    const canvasStream = canvas.captureStream(30);
    const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (AudioCtx) {
      audioCtx = new AudioCtx();
      const dest = audioCtx.createMediaStreamDestination();
      if (needsAudioMix && presetTrack) {
        synthHandle = startReelTrackLoop(presetTrack.id, audioCtx, dest);
        dest.stream.getAudioTracks().forEach((tr) => combinedTracks.push(tr));
      } else {
        try {
          const mediaSource = audioCtx.createMediaElementSource(video);
          mediaSource.connect(dest);
          dest.stream.getAudioTracks().forEach((tr) => combinedTracks.push(tr));
        } catch {
          // Video may have no audio track
        }
      }
    }

    const mimeType = pickRecorderMime();
    const recorder = new MediaRecorder(
      new MediaStream(combinedTracks),
      mimeType ? { mimeType, videoBitsPerSecond: 2_200_000 } : undefined
    );
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const stoppedPromise = new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: mimeType || "video/webm" }));
      };
    });

    const drawLoop = () => {
      if (!video.paused && !video.ended) {
        ctx2d.drawImage(video, 0, 0, cw, ch);
      }
      if (video.currentTime >= end - 0.04 || video.ended) {
        video.pause();
        if (recorder.state !== "inactive") recorder.stop();
        return;
      }
      rafId = requestAnimationFrame(drawLoop);
    };

    recorder.start(200);
    await video.play();
    rafId = requestAnimationFrame(drawLoop);

    // Safety cap timer so recorder always finishes
    await new Promise<void>((resolve) => {
      const cap = window.setTimeout(() => {
        video.pause();
        if (recorder.state !== "inactive") recorder.stop();
        resolve();
      }, Math.round((clipDurationSec + 0.6) * 1000));

      recorder.addEventListener(
        "stop",
        () => {
          window.clearTimeout(cap);
          resolve();
        },
        { once: true }
      );
    });

    const blob = await stoppedPromise;
    if (blob.size < 2048) {
      return sourceFile;
    }
    const ext = blob.type.includes("mp4") ? "mp4" : "webm";
    const baseName = sourceFile.name.replace(/\.[^.]+$/, "") || "reel";
    return new File([blob], `${baseName}-trimmed.${ext}`, {
      type: blob.type || "video/webm",
      lastModified: Date.now(),
    });
  } catch {
    return sourceFile;
  } finally {
    if (rafId) cancelAnimationFrame(rafId);
    synthHandle?.stop();
    if (audioCtx) {
      audioCtx.close().catch(() => {});
    }
    video.pause();
    video.removeAttribute("src");
    video.load();
  }
}
