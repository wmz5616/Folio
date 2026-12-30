export interface ReelOverlayMeta {
  subtitleText: string;
  subtitleStyle: "classic" | "highlight" | "outline";
  audioTrackId?: string;
}

const MARKER = "__FOLIO_REEL_META__:";

export function encodeReelAltText(
  plainAltText: string | null | undefined,
  meta?: ReelOverlayMeta | null
): string | null {
  const cleanAlt = (plainAltText || "").trim();
  const hasOverlay =
    meta &&
    (Boolean(meta.subtitleText.trim()) || Boolean(meta.audioTrackId));
  if (!hasOverlay) {
    return cleanAlt || null;
  }
  const payload = {
    alt: cleanAlt || undefined,
    subtitleText: meta.subtitleText.trim(),
    subtitleStyle: meta.subtitleStyle,
    audioTrackId: meta.audioTrackId || undefined,
  };
  return `${MARKER}${JSON.stringify(payload)}`;
}

export function decodeReelAltText(rawAltText: string | null | undefined): {
  altText: string | null;
  reelOverlay: ReelOverlayMeta | null;
} {
  if (!rawAltText || !rawAltText.startsWith(MARKER)) {
    return { altText: rawAltText ?? null, reelOverlay: null };
  }
  try {
    const parsed = JSON.parse(rawAltText.slice(MARKER.length)) as {
      alt?: string;
      subtitleText?: string;
      subtitleStyle?: "classic" | "highlight" | "outline";
      audioTrackId?: string;
    };
    const subtitleText = typeof parsed.subtitleText === "string" ? parsed.subtitleText : "";
    const subtitleStyle =
      parsed.subtitleStyle === "highlight" || parsed.subtitleStyle === "outline"
        ? parsed.subtitleStyle
        : "classic";
    const audioTrackId =
      typeof parsed.audioTrackId === "string" && parsed.audioTrackId
        ? parsed.audioTrackId
        : undefined;
    return {
      altText: parsed.alt || subtitleText || null,
      reelOverlay:
        subtitleText || audioTrackId
          ? { subtitleText, subtitleStyle, audioTrackId }
          : null,
    };
  } catch {
    return { altText: rawAltText, reelOverlay: null };
  }
}
