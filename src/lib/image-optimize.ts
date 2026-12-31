import sharp from "sharp";

export type OptimizeFolder = "avatars" | "posts" | "stories" | "reels" | "messages";

export interface OptimizedImageResult {
  buffer: Buffer;
  mimeType: string;
  extension: string;
  wasOptimized: boolean;
  originalSize: number;
  optimizedSize: number;
}

const OPTIMIZABLE_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

function extForMime(mime: string): string {
  switch (mime) {
    case "image/webp":
      return ".webp";
    case "image/png":
      return ".png";
    case "image/gif":
      return ".gif";
    default:
      return ".jpg";
  }
}

/**
 * Optimizes uploaded images & avatars using sharp:
 * - Auto-rotates based on EXIF and strips GPS/camera metadata.
 * - Preserves GIFs untouched to keep animations intact.
 * - Avatars: capped at 512x512 (no upscaling), lossless/near-lossless WebP.
 * - Posts / Stories / Messages: capped at 2048px (no upscaling);
 *   PNG/alpha -> true pixel-lossless WebP;
 *   Photos (JPEG/WebP) -> compares lossless/near-lossless WebP vs mozjpeg progressive JPEG
 *   and picks the smallest output.
 * - Never-grow guarantee: keeps original buffer if compression does not reduce size
 *   (unless EXIF orientation needed baking or format was HEIC/HEIF).
 */
export async function optimizeImageBuffer(
  inputBuffer: Buffer,
  mimeType: string,
  folder: OptimizeFolder = "posts"
): Promise<OptimizedImageResult> {
  const normalizedMime = mimeType.trim().toLowerCase();
  const originalSize = inputBuffer.length;

  if (!OPTIMIZABLE_IMAGE_MIMES.has(normalizedMime)) {
    return {
      buffer: inputBuffer,
      mimeType: normalizedMime || "application/octet-stream",
      extension: extForMime(normalizedMime),
      wasOptimized: false,
      originalSize,
      optimizedSize: originalSize,
    };
  }

  try {
    const meta = await sharp(inputBuffer, { failOn: "none" }).metadata();
    const needsFormatConversion =
      normalizedMime === "image/heic" || normalizedMime === "image/heif";
    const needsOrientationBake = Boolean(meta.orientation && meta.orientation !== 1);
    const hasAlpha = Boolean(meta.hasAlpha);

    const maxEdge = folder === "avatars" ? 512 : 2048;

    const basePipeline = () =>
      sharp(inputBuffer, { failOn: "none" })
        .rotate() // auto-orient & strip EXIF metadata
        .resize({
          width: maxEdge,
          height: maxEdge,
          fit: "inside",
          withoutEnlargement: true,
        });

    let bestBuffer: Buffer;
    let bestMime: string;

    if (normalizedMime === "image/png" || hasAlpha) {
      // True mathematical pixel-lossless WebP (usually 25%-55% smaller than PNG)
      const losslessWebp = await basePipeline()
        .webp({ lossless: true, effort: 5 })
        .toBuffer();
      bestBuffer = losslessWebp;
      bestMime = "image/webp";
    } else {
      // Photos (JPEG / opaque WebP / HEIC): compare near-lossless WebP vs mozjpeg progressive JPEG
      const [webpCandidate, jpegCandidate] = await Promise.all([
        basePipeline()
          .webp({
            nearLossless: true,
            quality: folder === "avatars" ? 90 : 92,
            effort: 5,
          })
          .toBuffer(),
        basePipeline()
          .jpeg({
            quality: folder === "avatars" ? 90 : 92,
            mozjpeg: true,
            progressive: true,
            chromaSubsampling: "4:4:4",
          })
          .toBuffer(),
      ]);

      if (webpCandidate.length <= jpegCandidate.length) {
        bestBuffer = webpCandidate;
        bestMime = "image/webp";
      } else {
        bestBuffer = jpegCandidate;
        bestMime = "image/jpeg";
      }
    }

    // Never-grow guarantee: if already smaller and doesn't need format/orientation fix, keep original
    if (
      !needsFormatConversion &&
      !needsOrientationBake &&
      bestBuffer.length >= originalSize
    ) {
      return {
        buffer: inputBuffer,
        mimeType: normalizedMime,
        extension: extForMime(normalizedMime),
        wasOptimized: false,
        originalSize,
        optimizedSize: originalSize,
      };
    }

    return {
      buffer: bestBuffer,
      mimeType: bestMime,
      extension: extForMime(bestMime),
      wasOptimized: true,
      originalSize,
      optimizedSize: bestBuffer.length,
    };
  } catch {
    return {
      buffer: inputBuffer,
      mimeType: normalizedMime,
      extension: extForMime(normalizedMime),
      wasOptimized: false,
      originalSize,
      optimizedSize: originalSize,
    };
  }
}
