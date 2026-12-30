export type LayoutTemplate = "2-row" | "2-col" | "4-grid";

export const LAYOUT_SLOT_COUNTS: Record<LayoutTemplate, number> = {
  "2-row": 2,
  "2-col": 2,
  "4-grid": 4,
};

/**
 * Attempts to toggle hardware LED torch on the active video track.
 * Returns true if hardware torch was applied, false if unsupported (use screen flash fallback).
 */
export async function applyTorchConstraint(
  stream: MediaStream | null,
  enabled: boolean
): Promise<boolean> {
  if (!stream) return false;
  const track = stream.getVideoTracks()[0];
  if (!track) return false;
  try {
    const caps =
      typeof track.getCapabilities === "function"
        ? (track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean })
        : null;
    if (!caps || !caps.torch) return false;
    await track.applyConstraints({
      advanced: [{ torch: enabled } as MediaTrackConstraintSet],
    });
    return true;
  } catch {
    return false;
  }
}

export function pickSupportedVideoMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4",
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // continue
    }
  }
  return "";
}

/**
 * Captures a single frame from a live <video> element into an HTMLCanvasElement.
 */
export function captureVideoFrameCanvas(
  video: HTMLVideoElement,
  mirror: boolean,
  targetWidth?: number,
  targetHeight?: number
): HTMLCanvasElement | null {
  if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return null;
  const w = targetWidth ?? video.videoWidth;
  const h = targetHeight ?? video.videoHeight;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Center-crop cover into target canvas
  const srcRatio = video.videoWidth / video.videoHeight;
  const dstRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = video.videoWidth;
  let sh = video.videoHeight;
  if (srcRatio > dstRatio) {
    sw = video.videoHeight * dstRatio;
    sx = (video.videoWidth - sw) / 2;
  } else {
    sh = video.videoWidth / dstRatio;
    sy = (video.videoHeight - sh) / 2;
  }

  ctx.save();
  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
  ctx.restore();
  return canvas;
}

/**
 * Encodes captured frames into a ping-pong (forward -> reverse -> forward -> reverse) Boomerang video File.
 */
export async function renderBoomerangVideo(
  frames: HTMLCanvasElement[],
  width = 540,
  height = 960,
  fps = 18
): Promise<File | null> {
  if (frames.length < 3 || typeof MediaRecorder === "undefined") return null;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const stream = canvas.captureStream(fps);
  const mimeType = pickSupportedVideoMime();
  const recorder = new MediaRecorder(
    stream,
    mimeType ? { mimeType, videoBitsPerSecond: 2_500_000 } : undefined
  );
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  // Build ping-pong sequence: forward + reverse + forward + reverse
  const reversed = [...frames].reverse().slice(1);
  const oneCycle = [...frames, ...reversed];
  const sequence = [...oneCycle, ...oneCycle.slice(1)];

  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType || "video/webm" }));
    };
  });

  recorder.start();
  const frameIntervalMs = Math.round(1000 / fps);
  for (const frame of sequence) {
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(frame, 0, 0, width, height);
    await new Promise((r) => setTimeout(r, frameIntervalMs));
  }
  recorder.stop();
  stream.getTracks().forEach((t) => t.stop());

  const blob = await done;
  if (!blob || blob.size === 0) return null;
  const ext = blob.type.includes("mp4") ? "mp4" : "webm";
  return new File([blob], `boomerang-${Date.now()}.${ext}`, {
    type: blob.type || "video/webm",
  });
}

/**
 * Composes multiple captured slot data URLs into a single 9:16 (1080x1920) collage JPEG File.
 */
export async function composeLayoutCollage(
  slotDataUrls: string[],
  template: LayoutTemplate,
  outWidth = 1080,
  outHeight = 1920
): Promise<File | null> {
  const needed = LAYOUT_SLOT_COUNTS[template];
  if (slotDataUrls.length < needed) return null;

  const imgs = await Promise.all(
    slotDataUrls.slice(0, needed).map(
      (url) =>
        new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = url;
        })
    )
  );
  if (imgs.some((i) => !i)) return null;

  const canvas = document.createElement("canvas");
  canvas.width = outWidth;
  canvas.height = outHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, outWidth, outHeight);

  const gap = 6;
  const rects: Array<{ x: number; y: number; w: number; h: number }> =
    template === "2-row"
      ? [
          { x: 0, y: 0, w: outWidth, h: (outHeight - gap) / 2 },
          {
            x: 0,
            y: (outHeight + gap) / 2,
            w: outWidth,
            h: (outHeight - gap) / 2,
          },
        ]
      : template === "2-col"
      ? [
          { x: 0, y: 0, w: (outWidth - gap) / 2, h: outHeight },
          {
            x: (outWidth + gap) / 2,
            y: 0,
            w: (outWidth - gap) / 2,
            h: outHeight,
          },
        ]
      : [
          { x: 0, y: 0, w: (outWidth - gap) / 2, h: (outHeight - gap) / 2 },
          {
            x: (outWidth + gap) / 2,
            y: 0,
            w: (outWidth - gap) / 2,
            h: (outHeight - gap) / 2,
          },
          {
            x: 0,
            y: (outHeight + gap) / 2,
            w: (outWidth - gap) / 2,
            h: (outHeight - gap) / 2,
          },
          {
            x: (outWidth + gap) / 2,
            y: (outHeight + gap) / 2,
            w: (outWidth - gap) / 2,
            h: (outHeight - gap) / 2,
          },
        ];

  rects.forEach((r, i) => {
    const img = imgs[i]!;
    const srcRatio = img.width / img.height;
    const dstRatio = r.w / r.h;
    let sx = 0;
    let sy = 0;
    let sw = img.width;
    let sh = img.height;
    if (srcRatio > dstRatio) {
      sw = img.height * dstRatio;
      sx = (img.width - sw) / 2;
    } else {
      sh = img.width / dstRatio;
      sy = (img.height - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, r.x, r.y, r.w, r.h);
  });

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/jpeg", 0.92)
  );
  if (!blob) return null;
  return new File([blob], `layout-${template}-${Date.now()}.jpg`, {
    type: "image/jpeg",
  });
}
