"use client";

import React, { useState, useMemo } from "react";
import { getAppleEmojiUrl } from "@/lib/apple-emoji-manifest";

interface HiFiEmojiProps {
  emoji: string;
  size?: number;
  className?: string;
}

/**
 * Renders a single Unicode emoji using local Apple iOS 64px Retina PNG assets.
 * Falls back transparently to native text if the asset is unavailable.
 */
export function HiFiEmoji({ emoji, size = 20, className = "" }: HiFiEmojiProps) {
  const [failed, setFailed] = useState(false);
  const src = getAppleEmojiUrl(emoji);

  if (!src || failed) {
    return (
      <span
        className={`inline-block leading-none select-text ${className}`}
        style={{ fontSize: `${Math.round(size * 0.92)}px` }}
      >
        {emoji}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={emoji}
      width={size}
      height={size}
      draggable={false}
      decoding="async"
      onError={() => setFailed(true)}
      className={`inline-block shrink-0 select-none align-[-0.18em] ${className}`}
      style={{ width: `${size}px`, height: `${size}px` }}
    />
  );
}

let cachedSegmenter: Intl.Segmenter | null = null;
function getGraphemeSegmenter(): Intl.Segmenter | null {
  if (cachedSegmenter) return cachedSegmenter;
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    cachedSegmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
    return cachedSegmenter;
  }
  return null;
}

function splitTextAndEmojis(text: string): Array<{ type: "text" | "emoji"; value: string }> {
  const result: Array<{ type: "text" | "emoji"; value: string }> = [];
  const segmenter = getGraphemeSegmenter();
  const units = segmenter
    ? Array.from(segmenter.segment(text), (s) => s.segment)
    : Array.from(text);

  let textBuf = "";
  for (const unit of units) {
    // Fast skip for pure ASCII characters
    const firstCp = unit.codePointAt(0) ?? 0;
    if (firstCp < 128) {
      textBuf += unit;
      continue;
    }
    if (getAppleEmojiUrl(unit)) {
      if (textBuf) {
        result.push({ type: "text", value: textBuf });
        textBuf = "";
      }
      result.push({ type: "emoji", value: unit });
    } else {
      textBuf += unit;
    }
  }
  if (textBuf) {
    result.push({ type: "text", value: textBuf });
  }
  return result;
}

interface EmojiTextProps {
  text: string;
  size?: number;
  className?: string;
}

/**
 * Renders arbitrary text while upgrading all supported Unicode emojis inline
 * to high-fidelity Apple iOS Retina PNGs.
 */
export function EmojiText({ text, size = 18, className = "" }: EmojiTextProps) {
  const tokens = useMemo(() => splitTextAndEmojis(text), [text]);

  return (
    <>
      {tokens.map((tok, i) =>
        tok.type === "emoji" ? (
          <HiFiEmoji
            key={i}
            emoji={tok.value}
            size={size}
            className={`mx-[0.5px] ${className}`}
          />
        ) : (
          <React.Fragment key={i}>{tok.value}</React.Fragment>
        )
      )}
    </>
  );
}
