"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useApp } from "@/context/AppContext";

/* -------------------------------------------------------------------------- */
/*                               Exported Types                               */
/* -------------------------------------------------------------------------- */

export type StoryTextStyle = "modern" | "serif" | "mono" | "neon";

export interface StoryTextItem {
  id: string;
  text: string;
  x: number; // 0..1 relative to canvas width
  y: number; // 0..1 relative to canvas height
  color: string;
  style: StoryTextStyle;
  hasBg: boolean;
}

export type StoryStickerKind =
  | "emoji"
  | "poll"
  | "question"
  | "location"
  | "time"
  | "mention"
  | "music";

export interface StoryStickerItem {
  id: string;
  kind: StoryStickerKind;
  x: number; // 0..1
  y: number; // 0..1
  primary: string; // emoji char, poll question, question prompt, location, time, @user, song title
  secondary?: string; // poll option A, artist name
  tertiary?: string; // poll option B
}

export interface StoryStroke {
  points: Array<{ x: number; y: number }>; // normalized 0..1
  color: string;
  size: number; // px relative to 360px preview width
  neon: boolean;
}

export interface StoryOverlayState {
  texts: StoryTextItem[];
  stickers: StoryStickerItem[];
  strokes: StoryStroke[];
}

export const EMPTY_STORY_OVERLAYS: StoryOverlayState = {
  texts: [],
  stickers: [],
  strokes: [],
};

export interface StoryEditorCanvasProps {
  mediaUrl: string | null;
  mediaType: "IMAGE" | "VIDEO";
  bgGradient: string;
  filterCss: string;
  overlays: StoryOverlayState;
  onChange: (next: StoryOverlayState) => void;
  defaultUsername: string;
  onBgGradientChange?: (idx: number) => void;
  bgGradientIdx?: number;
  bgGradients?: string[];
}

/* -------------------------------------------------------------------------- */
/*                                  Constants                                 */
/* -------------------------------------------------------------------------- */

const BAKE_W = 1080;
const BAKE_H = 1920;
const PREVIEW_W = 360;
const PREVIEW_H = 640;
const BAKE_SCALE = BAKE_W / PREVIEW_W; // 3

const COLOR_SWATCHES = [
  "#ffffff",
  "#111111",
  "#e1306c",
  "#ff3040",
  "#fd8d32",
  "#feca57",
  "#2dd46c",
  "#3897f0",
];

const TEXT_STYLES: StoryTextStyle[] = ["modern", "serif", "mono", "neon"];

const QUICK_EMOJIS = [
  "🔥",
  "❤️",
  "✨",
  "😍",
  "🤍",
  "🎀",
  "🎉",
  "👏",
  "🌟",
  "💯",
  "☀️",
  "🌙",
  "🎵",
  "☕",
  "📸",
  "🫶",
];

interface MusicPreset {
  id: string;
  title: string;
  artist: string;
  c1: string;
  c2: string;
}

const PRESET_MUSIC_TRACKS: MusicPreset[] = [
  { id: "lofi", title: "Lo-Fi Sunset", artist: "Chillhop Beats", c1: "#ff758c", c2: "#ff7eb3" },
  { id: "city", title: "City Lights", artist: "Nightwave", c1: "#4a5df9", c2: "#7638fa" },
  { id: "morning", title: "Morning Acoustic", artist: "Sienna Park", c1: "#f6d365", c2: "#fda085" },
  { id: "midnight", title: "Midnight Synth", artist: "Analog Dreams", c1: "#667eea", c2: "#764ba2" },
  { id: "neon", title: "Neon Drive", artist: "Retro Pulse", c1: "#00c6ff", c2: "#0072ff" },
  { id: "golden", title: "Golden Hour", artist: "Coastal Echo", c1: "#feda75", c2: "#d62976" },
];

const FALLBACK_ART_PAIRS: Array<[string, string]> = [
  ["#ff758c", "#ff7eb3"],
  ["#4a5df9", "#7638fa"],
  ["#f6d365", "#fda085"],
  ["#00c6ff", "#0072ff"],
  ["#feda75", "#d62976"],
  ["#11998e", "#38ef7d"],
];

function getMusicArtColors(title: string): [string, string] {
  const preset = PRESET_MUSIC_TRACKS.find(
    (track) => track.title.toLowerCase() === title.trim().toLowerCase()
  );
  if (preset) return [preset.c1, preset.c2];
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_ART_PAIRS[hash % FALLBACK_ART_PAIRS.length];
}

function getCurrentTimeLabel(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function isLightColor(hex: string): boolean {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 150;
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 150;
  }
  return true;
}

function strokeToSvgPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const x = points[0].x * PREVIEW_W;
    const y = points[0].y * PREVIEW_H;
    return `M ${x.toFixed(1)} ${y.toFixed(1)} L ${(x + 0.01).toFixed(1)} ${y.toFixed(1)}`;
  }
  let d = `M ${(points[0].x * PREVIEW_W).toFixed(1)} ${(points[0].y * PREVIEW_H).toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const xc = ((points[i].x + points[i + 1].x) / 2) * PREVIEW_W;
    const yc = ((points[i].y + points[i + 1].y) / 2) * PREVIEW_H;
    d += ` Q ${(points[i].x * PREVIEW_W).toFixed(1)} ${(points[i].y * PREVIEW_H).toFixed(1)} ${xc.toFixed(1)} ${yc.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${(last.x * PREVIEW_W).toFixed(1)} ${(last.y * PREVIEW_H).toFixed(1)}`;
  return d;
}

/* -------------------------------------------------------------------------- */
/*                           Canvas Baking Helpers                            */
/* -------------------------------------------------------------------------- */

function parseLinearGradient(css: string): {
  angleDeg: number;
  stops: Array<{ color: string; offset: number }>;
} {
  const defaultResult = {
    angleDeg: 135,
    stops: [
      { color: "#0c1014", offset: 0 },
      { color: "#1c222b", offset: 1 },
    ],
  };

  if (!css || typeof css !== "string") return defaultResult;

  const trimmed = css.trim();
  const lgMatch = trimmed.match(/linear-gradient\(([\s\S]+)\)/i);
  if (!lgMatch) {
    const singleHex = trimmed.match(/#[0-9a-fA-F]{3,8}/);
    if (singleHex) {
      return {
        angleDeg: 135,
        stops: [
          { color: singleHex[0], offset: 0 },
          { color: singleHex[0], offset: 1 },
        ],
      };
    }
    return defaultResult;
  }

  const parts = lgMatch[1]
    .split(/,(?![^(]*\))/)
    .map((p) => p.trim())
    .filter(Boolean);

  let angleDeg = 180;
  let stopParts = parts;

  if (parts.length > 0) {
    const first = parts[0].toLowerCase();
    const degMatch = first.match(/^(-?\d+(?:\.\d+)?)deg$/);
    if (degMatch) {
      angleDeg = parseFloat(degMatch[1]);
      stopParts = parts.slice(1);
    } else if (first.startsWith("to ")) {
      if (first.includes("top") && first.includes("right")) angleDeg = 45;
      else if (first.includes("bottom") && first.includes("right")) angleDeg = 135;
      else if (first.includes("bottom") && first.includes("left")) angleDeg = 225;
      else if (first.includes("top") && first.includes("left")) angleDeg = 315;
      else if (first.includes("right")) angleDeg = 90;
      else if (first.includes("left")) angleDeg = 270;
      else if (first.includes("top")) angleDeg = 0;
      else angleDeg = 180;
      stopParts = parts.slice(1);
    }
  }

  const parsed: Array<{ color: string; offset: number | null }> = [];
  for (const part of stopParts) {
    const colorMatch = part.match(/(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\))/i);
    if (!colorMatch) continue;
    const pctMatch = part.match(/(-?\d+(?:\.\d+)?)%/);
    parsed.push({
      color: colorMatch[1],
      offset: pctMatch ? clamp(parseFloat(pctMatch[1]) / 100, 0, 1) : null,
    });
  }

  if (parsed.length === 0) return defaultResult;
  if (parsed.length === 1) {
    return {
      angleDeg,
      stops: [
        { color: parsed[0].color, offset: 0 },
        { color: parsed[0].color, offset: 1 },
      ],
    };
  }

  const stops = parsed.map((s, idx) => ({
    color: s.color,
    offset: s.offset !== null ? s.offset : idx / (parsed.length - 1),
  }));

  return { angleDeg, stops };
}

function drawGradientBackground(ctx: CanvasRenderingContext2D, css: string, w: number, h: number) {
  const { angleDeg, stops } = parseLinearGradient(css);
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const cx = w / 2;
  const cy = h / 2;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const halfLen = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  const grad = ctx.createLinearGradient(
    cx - dx * halfLen,
    cy - dy * halfLen,
    cx + dx * halfLen,
    cy + dy * halfLen
  );
  for (const stop of stops) {
    try {
      grad.addColorStop(stop.offset, stop.color);
    } catch {
      // Skip invalid color stop gracefully
    }
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split("\n");
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    if (!paragraph) {
      lines.push("");
      continue;
    }
    let line = "";
    for (let i = 0; i < paragraph.length; i++) {
      const ch = paragraph[i];
      const testLine = line + ch;
      if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
        const lastSpace = line.lastIndexOf(" ");
        if (lastSpace > 0 && ch !== " " && !/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(ch)) {
          lines.push(line.slice(0, lastSpace));
          line = line.slice(lastSpace + 1) + ch;
        } else {
          lines.push(line);
          line = ch === " " ? "" : ch;
        }
      } else {
        line = testLine;
      }
    }
    if (line) lines.push(line);
  }
  return lines.length > 0 ? lines : [""];
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:/i.test(url)) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function traceSmoothStroke(
  ctx: CanvasRenderingContext2D,
  points: Array<{ x: number; y: number }>
) {
  ctx.beginPath();
  ctx.moveTo(points[0].x * BAKE_W, points[0].y * BAKE_H);
  for (let i = 1; i < points.length - 1; i++) {
    const xc = ((points[i].x + points[i + 1].x) / 2) * BAKE_W;
    const yc = ((points[i].y + points[i + 1].y) / 2) * BAKE_H;
    ctx.quadraticCurveTo(points[i].x * BAKE_W, points[i].y * BAKE_H, xc, yc);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x * BAKE_W, last.y * BAKE_H);
  ctx.stroke();
}

function drawStrokeOnCanvas(ctx: CanvasRenderingContext2D, stroke: StoryStroke) {
  if (!stroke.points || stroke.points.length === 0) return;
  const lineWidth = Math.max(2, stroke.size * BAKE_SCALE);

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (stroke.points.length === 1) {
    const px = stroke.points[0].x * BAKE_W;
    const py = stroke.points[0].y * BAKE_H;
    if (stroke.neon) {
      ctx.shadowColor = stroke.color;
      ctx.shadowBlur = lineWidth * 2.2;
      ctx.fillStyle = stroke.color;
      ctx.beginPath();
      ctx.arc(px, py, lineWidth * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(px, py, Math.max(2, lineWidth * 0.28), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = stroke.color;
      ctx.beginPath();
      ctx.arc(px, py, lineWidth * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (stroke.neon) {
    ctx.shadowColor = stroke.color;
    ctx.shadowBlur = lineWidth * 2.4;
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = lineWidth * 1.15;
    traceSmoothStroke(ctx, stroke.points);

    ctx.shadowBlur = lineWidth * 0.9;
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = lineWidth * 0.95;
    traceSmoothStroke(ctx, stroke.points);

    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(2, lineWidth * 0.36);
    traceSmoothStroke(ctx, stroke.points);
  } else {
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = lineWidth;
    traceSmoothStroke(ctx, stroke.points);
  }

  ctx.restore();
}

function drawLocationPin(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, fill: string) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(0, -size * 0.14, size * 0.36, Math.PI, 0, false);
  ctx.bezierCurveTo(
    size * 0.36,
    size * 0.16,
    size * 0.1,
    size * 0.36,
    0,
    size * 0.5
  );
  ctx.bezierCurveTo(
    -size * 0.1,
    size * 0.36,
    -size * 0.36,
    size * 0.16,
    -size * 0.36,
    -size * 0.14
  );
  ctx.closePath();
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#d62976";
  ctx.beginPath();
  ctx.arc(0, -size * 0.14, size * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawClockIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, strokeStyle: string) {
  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = r * 0.22;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.52);
  ctx.lineTo(cx, cy);
  ctx.lineTo(cx + r * 0.42, cy + r * 0.22);
  ctx.stroke();
  ctx.restore();
}

function drawStickerOnCanvas(ctx: CanvasRenderingContext2D, item: StoryStickerItem) {
  const cx = item.x * BAKE_W;
  const cy = item.y * BAKE_H;
  const S = BAKE_SCALE;

  ctx.save();
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";

  if (item.kind === "emoji") {
    ctx.shadowColor = "rgba(0,0,0,0.32)";
    ctx.shadowBlur = 12 * S;
    ctx.shadowOffsetY = 4 * S;
    ctx.font = `${58 * S}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    ctx.fillText(item.primary, cx, cy);
    ctx.restore();
    return;
  }

  if (item.kind === "poll") {
    const cardW = 248 * S;
    const padX = 16 * S;
    const padTop = 18 * S;
    const padBottom = 16 * S;
    ctx.font = `700 ${15 * S}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif`;
    const qLines = wrapCanvasText(ctx, item.primary || "What do you think?", cardW - padX * 2);
    const qLineH = 20 * S;
    const qHeight = qLines.length * qLineH;
    const optH = 38 * S;
    const optGap = 8 * S;
    const cardH = padTop + qHeight + 14 * S + optH * 2 + optGap + padBottom;
    const x = cx - cardW / 2;
    const y = cy - cardH / 2;

    // Shadow + white card
    ctx.shadowColor = "rgba(0,0,0,0.28)";
    ctx.shadowBlur = 20 * S;
    ctx.shadowOffsetY = 8 * S;
    ctx.fillStyle = "#ffffff";
    drawRoundRect(ctx, x, y, cardW, cardH, 16 * S);
    ctx.fill();

    // Header gradient bar
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.save();
    drawRoundRect(ctx, x, y, cardW, cardH, 16 * S);
    ctx.clip();
    const hdrGrad = ctx.createLinearGradient(x, y, x + cardW, y);
    hdrGrad.addColorStop(0, "#1c1c1e");
    hdrGrad.addColorStop(1, "#2c2c2e");
    ctx.fillStyle = hdrGrad;
    ctx.fillRect(x, y, cardW, padTop + qHeight + 6 * S);
    ctx.restore();

    // Question text
    ctx.fillStyle = "#ffffff";
    qLines.forEach((line, idx) => {
      ctx.fillText(line, cx, y + padTop + qLineH * (idx + 0.35));
    });

    // Options
    const options = [
      { badge: "A", label: item.secondary || "Yes", color: "#ff3040" },
      { badge: "B", label: item.tertiary || "No", color: "#4a5df9" },
    ];
    let oy = y + padTop + qHeight + 16 * S;
    for (const opt of options) {
      ctx.fillStyle = "#f2f3f5";
      drawRoundRect(ctx, x + padX, oy, cardW - padX * 2, optH, 10 * S);
      ctx.fill();

      // Badge circle
      ctx.fillStyle = opt.color;
      ctx.beginPath();
      ctx.arc(x + padX + 18 * S, oy + optH / 2, 10 * S, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${10 * S}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      ctx.fillText(opt.badge, x + padX + 18 * S, oy + optH / 2 + 0.5 * S);

      // Option label
      ctx.fillStyle = "#111111";
      ctx.font = `600 ${13 * S}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif`;
      ctx.textAlign = "left";
      let displayLabel = opt.label;
      const maxLabelW = cardW - padX * 2 - 46 * S;
      while (ctx.measureText(displayLabel).width > maxLabelW && displayLabel.length > 1) {
        displayLabel = displayLabel.slice(0, -1);
      }
      if (displayLabel !== opt.label) displayLabel = `${displayLabel.slice(0, -1)}…`;
      ctx.fillText(displayLabel, x + padX + 36 * S, oy + optH / 2 + 0.5 * S);
      ctx.textAlign = "center";

      oy += optH + optGap;
    }
    ctx.restore();
    return;
  }

  if (item.kind === "question") {
    const cardW = 248 * S;
    const padX = 16 * S;
    ctx.font = `700 ${14.5 * S}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif`;
    const qLines = wrapCanvasText(ctx, item.primary || "Ask me a question...", cardW - padX * 2);
    const qLineH = 20 * S;
    const qHeight = qLines.length * qLineH;
    const boxH = 38 * S;
    const cardH = 34 * S + qHeight + 12 * S + boxH + 16 * S;
    const x = cx - cardW / 2;
    const y = cy - cardH / 2;

    ctx.shadowColor = "rgba(0,0,0,0.28)";
    ctx.shadowBlur = 20 * S;
    ctx.shadowOffsetY = 8 * S;
    ctx.fillStyle = "#ffffff";
    drawRoundRect(ctx, x, y, cardW, cardH, 16 * S);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Top circular IG badge
    const badgeR = 18 * S;
    const badgeGrad = ctx.createLinearGradient(cx - badgeR, y - badgeR, cx + badgeR, y + badgeR);
    badgeGrad.addColorStop(0, "#feda75");
    badgeGrad.addColorStop(0.45, "#d62976");
    badgeGrad.addColorStop(1, "#962fbf");
    ctx.fillStyle = badgeGrad;
    ctx.beginPath();
    ctx.arc(cx, y, badgeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3 * S;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${16 * S}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillText("?", cx, y + 1 * S);

    // Prompt text
    ctx.fillStyle = "#111111";
    ctx.font = `700 ${14.5 * S}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif`;
    qLines.forEach((line, idx) => {
      ctx.fillText(line, cx, y + 32 * S + qLineH * (idx + 0.45));
    });

    // Reply box
    const boxY = y + 34 * S + qHeight + 10 * S;
    ctx.fillStyle = "#f2f3f5";
    drawRoundRect(ctx, x + padX, boxY, cardW - padX * 2, boxH, 10 * S);
    ctx.fill();
    ctx.fillStyle = "#8e8e93";
    ctx.font = `500 ${12 * S}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif`;
    ctx.fillText("Type something...", cx, boxY + boxH / 2 + 0.5 * S);

    ctx.restore();
    return;
  }

  if (item.kind === "location") {
    const label = (item.primary || "Location").toUpperCase();
    ctx.font = `800 ${14 * S}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif`;
    const textW = Math.min(ctx.measureText(label).width, 250 * S);
    const pillH = 38 * S;
    const pillW = textW + 48 * S;
    const x = cx - pillW / 2;
    const y = cy - pillH / 2;

    ctx.shadowColor = "rgba(0,0,0,0.28)";
    ctx.shadowBlur = 14 * S;
    ctx.shadowOffsetY = 5 * S;
    const grad = ctx.createLinearGradient(x, y, x + pillW, y + pillH);
    grad.addColorStop(0, "#fa7e1e");
    grad.addColorStop(0.55, "#d62976");
    grad.addColorStop(1, "#962fbf");
    ctx.fillStyle = grad;
    drawRoundRect(ctx, x, y, pillW, pillH, 10 * S);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    drawLocationPin(ctx, x + 20 * S, cy, 18 * S, "#ffffff");
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "left";
    ctx.fillText(label, x + 34 * S, cy + 0.5 * S, 250 * S);
    ctx.restore();
    return;
  }

  if (item.kind === "time") {
    const label = item.primary || getCurrentTimeLabel();
    ctx.font = `800 ${16 * S}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
    const textW = ctx.measureText(label).width;
    const pillH = 38 * S;
    const pillW = textW + 48 * S;
    const x = cx - pillW / 2;
    const y = cy - pillH / 2;

    ctx.shadowColor = "rgba(0,0,0,0.24)";
    ctx.shadowBlur = 14 * S;
    ctx.shadowOffsetY = 5 * S;
    ctx.fillStyle = "rgba(255,255,255,0.94)";
    drawRoundRect(ctx, x, y, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    drawClockIcon(ctx, x + 21 * S, cy, 8 * S, "#d62976");
    ctx.fillStyle = "#111111";
    ctx.textAlign = "left";
    ctx.fillText(label, x + 35 * S, cy + 0.5 * S);
    ctx.restore();
    return;
  }

  if (item.kind === "mention") {
    const raw = (item.primary || "@username").trim();
    const label = (raw.startsWith("@") ? raw : `@${raw}`).toUpperCase();
    ctx.font = `800 ${14.5 * S}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif`;
    const textW = Math.min(ctx.measureText(label).width, 250 * S);
    const pillH = 38 * S;
    const pillW = textW + 30 * S;
    const x = cx - pillW / 2;
    const y = cy - pillH / 2;

    ctx.shadowColor = "rgba(0,0,0,0.26)";
    ctx.shadowBlur = 14 * S;
    ctx.shadowOffsetY = 5 * S;
    const grad = ctx.createLinearGradient(x, y, x + pillW, y + pillH);
    grad.addColorStop(0, "#feda75");
    grad.addColorStop(0.35, "#fa7e1e");
    grad.addColorStop(0.7, "#d62976");
    grad.addColorStop(1, "#962fbf");
    ctx.fillStyle = grad;
    drawRoundRect(ctx, x, y, pillW, pillH, 10 * S);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, cx, cy + 0.5 * S, 250 * S);
    ctx.restore();
    return;
  }

  if (item.kind === "music") {
    const title = item.primary || "Lo-Fi Sunset";
    const artist = item.secondary || "Original Audio";
    const cardW = 246 * S;
    const cardH = 62 * S;
    const x = cx - cardW / 2;
    const y = cy - cardH / 2;
    const [c1, c2] = getMusicArtColors(title);

    // Card background
    ctx.shadowColor = "rgba(0,0,0,0.34)";
    ctx.shadowBlur = 18 * S;
    ctx.shadowOffsetY = 6 * S;
    ctx.fillStyle = "rgba(18,18,22,0.88)";
    drawRoundRect(ctx, x, y, cardW, cardH, 14 * S);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = "rgba(255,255,255,0.2)";
    ctx.lineWidth = 1.2 * S;
    ctx.stroke();

    // Album/vinyl thumbnail
    const artSize = 44 * S;
    const artX = x + 9 * S;
    const artY = y + 9 * S;
    const artGrad = ctx.createLinearGradient(artX, artY, artX + artSize, artY + artSize);
    artGrad.addColorStop(0, c1);
    artGrad.addColorStop(1, c2);
    ctx.fillStyle = artGrad;
    drawRoundRect(ctx, artX, artY, artSize, artSize, 10 * S);
    ctx.fill();

    // Vinyl disc inside album square
    const vcx = artX + artSize / 2;
    const vcy = artY + artSize / 2;
    ctx.fillStyle = "rgba(12,12,16,0.72)";
    ctx.beginPath();
    ctx.arc(vcx, vcy, 15 * S, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(vcx, vcy, 4.5 * S, 0, Math.PI * 2);
    ctx.fill();

    // Text
    const textX = artX + artSize + 11 * S;
    const maxTextW = cardW - (artSize + 58 * S);
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${13 * S}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif`;
    ctx.fillText(title, textX, y + 23 * S, maxTextW);

    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.font = `500 ${11 * S}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif`;
    ctx.fillText(artist, textX, y + 41 * S, maxTextW);

    // Equalizer bars on the right
    const barHeights = [10, 18, 13, 20];
    const eqX = x + cardW - 28 * S;
    ctx.fillStyle = "#ffffff";
    barHeights.forEach((bh, i) => {
      const hPx = bh * S;
      drawRoundRect(ctx, eqX + i * 5 * S, cy - hPx / 2, 3 * S, hPx, 1.5 * S);
      ctx.fill();
    });
  }

  ctx.restore();
}

function drawTextOnCanvas(ctx: CanvasRenderingContext2D, item: StoryTextItem) {
  if (!item.text.trim()) return;
  const S = BAKE_SCALE;
  const cx = item.x * BAKE_W;
  const cy = item.y * BAKE_H;

  let font = `700 ${22 * S}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif`;
  let lineHeight = 29 * S;

  if (item.style === "serif") {
    font = `700 italic ${24 * S}px Georgia, "Times New Roman", "Songti SC", serif`;
    lineHeight = 31 * S;
  } else if (item.style === "mono") {
    font = `700 ${19 * S}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
    lineHeight = 27 * S;
  } else if (item.style === "neon") {
    font = `800 ${23 * S}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif`;
    lineHeight = 30 * S;
  }

  ctx.save();
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const maxW = BAKE_W * 0.86;
  const lines = wrapCanvasText(ctx, item.text, maxW);
  const totalH = lines.length * lineHeight;
  const startY = cy - totalH / 2 + lineHeight / 2;

  if (item.hasBg) {
    const padX = 12 * S;
    const padY = 5 * S;
    const bgFill = isLightColor(item.color) ? "rgba(0,0,0,0.7)" : "rgba(255,255,255,0.94)";
    lines.forEach((line, idx) => {
      const ly = startY + idx * lineHeight;
      const lw = ctx.measureText(line).width;
      ctx.fillStyle = bgFill;
      drawRoundRect(ctx, cx - lw / 2 - padX, ly - lineHeight / 2 - padY + 2 * S, lw + padX * 2, lineHeight + padY * 2 - 4 * S, 9 * S);
      ctx.fill();
    });
  }

  lines.forEach((line, idx) => {
    const ly = startY + idx * lineHeight;
    if (item.style === "neon") {
      ctx.shadowColor = item.color;
      ctx.shadowBlur = 18 * S;
      ctx.fillStyle = item.color;
      ctx.fillText(line, cx, ly);
      ctx.shadowBlur = 8 * S;
      ctx.fillStyle = item.color;
      ctx.fillText(line, cx, ly);
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(line, cx, ly);
    } else {
      if (!item.hasBg) {
        ctx.shadowColor = "rgba(0,0,0,0.45)";
        ctx.shadowBlur = 10 * S;
        ctx.shadowOffsetY = 2 * S;
      }
      ctx.fillStyle = item.color;
      ctx.fillText(line, cx, ly);
    }
  });

  ctx.restore();
}

export async function bakeStoryToFile(options: {
  mediaUrl: string | null;
  mediaType: "IMAGE" | "VIDEO";
  bgGradient: string;
  filterCss: string;
  overlays: StoryOverlayState;
}): Promise<File | null> {
  if (typeof document === "undefined") return null;

  const canvas = document.createElement("canvas");
  canvas.width = BAKE_W;
  canvas.height = BAKE_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // 1. Background gradient
  drawGradientBackground(ctx, options.bgGradient, BAKE_W, BAKE_H);

  // 2. Base image (cover fit) with filter
  if (options.mediaType === "IMAGE" && options.mediaUrl) {
    const img = await loadImage(options.mediaUrl);
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const imgRatio = img.naturalWidth / img.naturalHeight;
      const canvasRatio = BAKE_W / BAKE_H;
      let drawW = BAKE_W;
      let drawH = BAKE_H;
      let dx = 0;
      let dy = 0;

      if (imgRatio > canvasRatio) {
        drawH = BAKE_H;
        drawW = BAKE_H * imgRatio;
        dx = (BAKE_W - drawW) / 2;
      } else {
        drawW = BAKE_W;
        drawH = BAKE_W / imgRatio;
        dy = (BAKE_H - drawH) / 2;
      }

      ctx.save();
      try {
        ctx.filter = options.filterCss && options.filterCss !== "none" ? options.filterCss : "none";
      } catch {
        // Older engines may not support ctx.filter
      }
      ctx.drawImage(img, dx, dy, drawW, drawH);
      ctx.restore();
    }
  }

  // 3. Doodle strokes
  for (const stroke of options.overlays.strokes) {
    drawStrokeOnCanvas(ctx, stroke);
  }

  // 4. Stickers
  for (const sticker of options.overlays.stickers) {
    drawStickerOnCanvas(ctx, sticker);
  }

  // 5. Texts
  for (const textItem of options.overlays.texts) {
    drawTextOnCanvas(ctx, textItem);
  }

  return new Promise<File | null>((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          resolve(null);
          return;
        }
        resolve(new File([blob], `story-${Date.now()}.jpg`, { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.92
    );
  });
}

/* -------------------------------------------------------------------------- */
/*                               Inline Icons                                 */
/* -------------------------------------------------------------------------- */

function BrushSvg({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.06 11.9l8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08" />
      <path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z" />
    </svg>
  );
}

function StickerSvg({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z" />
      <path d="M15 3v6h6" />
      <path d="M8 13h0" />
      <path d="M16 13h0" />
      <path d="M10 16s.8 1 2 1c1.3 0 2-1 2-1" />
    </svg>
  );
}

function MusicSvg({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>
  );
}

function UndoSvg({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7v6h6" />
      <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
    </svg>
  );
}

function TrashSvg({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </svg>
  );
}

function PinSvg({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z" />
    </svg>
  );
}

function ClockSvg({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/*                           StoryEditorCanvas                                */
/* -------------------------------------------------------------------------- */

type EditorTool = "none" | "draw" | "stickers" | "music";
type SelectedOverlay =
  | { kind: "text"; id: string }
  | { kind: "sticker"; id: string }
  | null;

export function StoryEditorCanvas({
  mediaUrl,
  mediaType,
  bgGradient,
  filterCss,
  overlays,
  onChange,
  defaultUsername,
  onBgGradientChange,
  bgGradientIdx = 0,
  bgGradients,
}: StoryEditorCanvasProps) {
  const { t } = useApp();
  const svgFilterPrefix = useId().replace(/:/g, "");

  // Safely read createModal.story* keys added concurrently by create-entry
  const cm = t.createModal as unknown as Record<string, string | undefined>;
  const labels = useMemo(
    () => ({
      draw: cm.storyToolDraw ?? "Draw",
      text: cm.storyToolText ?? "Text",
      stickers: cm.storyToolSticker ?? "Stickers",
      music: cm.storyToolMusic ?? "Music",
      undo: cm.storyUndo ?? "Undo",
      clear: cm.storyClear ?? "Clear",
      done: cm.storyDone ?? "Done",
      textPlaceholder: cm.storyAddTextPlaceholder ?? "Type something...",
      poll: cm.storyStickerPoll ?? "Poll",
      question: cm.storyStickerQuestion ?? "Question",
      location: cm.storyStickerLocation ?? "Location",
      time: cm.storyStickerTime ?? "Time",
      mention: cm.storyStickerMention ?? "Mention",
      pollDefaultQ: cm.storyPollDefaultQ ?? "What do you think?",
      pollYes: cm.storyPollYes ?? "Yes",
      pollNo: cm.storyPollNo ?? "No",
      questionDefault: cm.storyQuestionDefault ?? "Ask me a question...",
      brushSize: cm.storyBrushSize ?? "Brush size",
      neon: cm.storyNeon ?? "Neon",
    }),
    [cm]
  );

  const canvasRef = useRef<HTMLDivElement>(null);
  const overlaysRef = useRef(overlays);
  overlaysRef.current = overlays;

  const [tool, setTool] = useState<EditorTool>("none");
  const [selected, setSelected] = useState<SelectedOverlay>(null);

  // Drawing state
  const [brushColor, setBrushColor] = useState<string>("#ffffff");
  const [brushSize, setBrushSize] = useState<number>(6);
  const [brushNeon, setBrushNeon] = useState<boolean>(false);
  const [activeStroke, setActiveStroke] = useState<StoryStroke | null>(null);
  const activeStrokeRef = useRef<StoryStroke | null>(null);

  // Dragging state
  const dragRef = useRef<{
    kind: "text" | "sticker";
    id: string;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [snapX, setSnapX] = useState(false);
  const [snapY, setSnapY] = useState(false);
  const [overTrash, setOverTrash] = useState(false);

  // Text composer modal (new text)
  const [newTextOpen, setNewTextOpen] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [draftColor, setDraftColor] = useState("#ffffff");
  const [draftStyle, setDraftStyle] = useState<StoryTextStyle>("modern");
  const [draftBg, setDraftBg] = useState(false);

  // Music custom inputs
  const [customSong, setCustomSong] = useState("");
  const [customArtist, setCustomArtist] = useState("");

  // Close sheets cleanly on Escape without dismissing outer CreatePostModal
  useEffect(() => {
    if (tool !== "stickers" && tool !== "music" && !newTextOpen && !selected) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (newTextOpen) setNewTextOpen(false);
        else if (tool === "stickers" || tool === "music") setTool("none");
        else if (selected) setSelected(null);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [tool, newTextOpen, selected]);

  const getNormalizedPoint = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0.5, y: 0.5 };
    return {
      x: clamp((clientX - rect.left) / rect.width, 0, 1),
      y: clamp((clientY - rect.top) / rect.height, 0, 1),
    };
  }, []);

  /* ---------------------------- Drawing Handlers --------------------------- */

  const handleDrawPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tool !== "draw") return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    const stroke: StoryStroke = {
      points: [pt],
      color: brushColor,
      size: brushSize,
      neon: brushNeon,
    };
    activeStrokeRef.current = stroke;
    setActiveStroke(stroke);
  };

  const handleDrawPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tool !== "draw" || !activeStrokeRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    const prev = activeStrokeRef.current;
    const last = prev.points[prev.points.length - 1];
    const dist = Math.hypot(pt.x - last.x, pt.y - last.y);
    if (dist < 0.004) return;
    const next: StoryStroke = {
      ...prev,
      points: [...prev.points, pt],
    };
    activeStrokeRef.current = next;
    setActiveStroke(next);
  };

  const finishDrawStroke = (e?: React.PointerEvent<SVGSVGElement>) => {
    if (e && e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const stroke = activeStrokeRef.current;
    if (!stroke) return;
    activeStrokeRef.current = null;
    setActiveStroke(null);
    onChange({
      ...overlaysRef.current,
      strokes: [...overlaysRef.current.strokes, stroke],
    });
  };

  const undoStroke = () => {
    if (overlays.strokes.length === 0) return;
    onChange({
      ...overlays,
      strokes: overlays.strokes.slice(0, -1),
    });
  };

  const clearStrokes = () => {
    if (overlays.strokes.length === 0) return;
    onChange({
      ...overlays,
      strokes: [],
    });
  };

  /* --------------------------- Dragging Handlers --------------------------- */

  const handleItemPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    kind: "text" | "sticker",
    id: string,
    x: number,
    y: number
  ) => {
    if (tool === "draw") return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      kind,
      id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: x,
      startY: y,
      moved: false,
    };
  };

  const handleItemPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
    const dxPx = e.clientX - drag.startClientX;
    const dyPx = e.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dxPx, dyPx) < 6) return;

    if (!drag.moved) {
      drag.moved = true;
      setIsDragging(true);
    }

    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;

    let nx = clamp(drag.startX + dxPx / rect.width, 0.06, 0.94);
    let ny = clamp(drag.startY + dyPx / rect.height, 0.06, 0.94);

    const nearCenterX = Math.abs(nx - 0.5) < 0.025;
    const nearCenterY = Math.abs(ny - 0.5) < 0.022;
    if (nearCenterX) nx = 0.5;
    if (nearCenterY) ny = 0.5;
    setSnapX(nearCenterX);
    setSnapY(nearCenterY);

    const inTrash = ny > 0.85 && nx > 0.32 && nx < 0.68;
    setOverTrash(inTrash);

    const cur = overlaysRef.current;
    if (drag.kind === "text") {
      onChange({
        ...cur,
        texts: cur.texts.map((item) => (item.id === drag.id ? { ...item, x: nx, y: ny } : item)),
      });
    } else {
      onChange({
        ...cur,
        stickers: cur.stickers.map((item) => (item.id === drag.id ? { ...item, x: nx, y: ny } : item)),
      });
    }
  };

  const handleItemPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;

    const wasTrash = overTrash;
    setIsDragging(false);
    setSnapX(false);
    setSnapY(false);
    setOverTrash(false);

    if (drag.moved && wasTrash) {
      const cur = overlaysRef.current;
      if (drag.kind === "text") {
        onChange({ ...cur, texts: cur.texts.filter((i) => i.id !== drag.id) });
      } else {
        onChange({ ...cur, stickers: cur.stickers.filter((i) => i.id !== drag.id) });
      }
      if (selected?.kind === drag.kind && selected.id === drag.id) setSelected(null);
      return;
    }

    if (!drag.moved) {
      setSelected({ kind: drag.kind, id: drag.id });
    }
  };

  /* --------------------------- Overlay Mutations --------------------------- */

  const openNewText = () => {
    setTool("none");
    setSelected(null);
    setDraftText("");
    setDraftColor("#ffffff");
    setDraftStyle("modern");
    setDraftBg(false);
    setNewTextOpen(true);
  };

  const confirmNewText = () => {
    const trimmed = draftText.trim();
    setNewTextOpen(false);
    if (!trimmed) return;
    const offsetY = clamp(0.32 + (overlays.texts.length % 4) * 0.09, 0.2, 0.72);
    const newItem: StoryTextItem = {
      id: makeId("txt"),
      text: trimmed,
      x: 0.5,
      y: offsetY,
      color: draftColor,
      style: draftStyle,
      hasBg: draftBg,
    };
    onChange({
      ...overlays,
      texts: [...overlays.texts, newItem],
    });
    setSelected({ kind: "text", id: newItem.id });
  };

  const updateTextItem = (id: string, patch: Partial<StoryTextItem>) => {
    onChange({
      ...overlays,
      texts: overlays.texts.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    });
  };

  const updateStickerItem = (id: string, patch: Partial<StoryStickerItem>) => {
    onChange({
      ...overlays,
      stickers: overlays.stickers.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    });
  };

  const deleteSelected = () => {
    if (!selected) return;
    if (selected.kind === "text") {
      onChange({ ...overlays, texts: overlays.texts.filter((tItem) => tItem.id !== selected.id) });
    } else {
      onChange({
        ...overlays,
        stickers: overlays.stickers.filter((sItem) => sItem.id !== selected.id),
      });
    }
    setSelected(null);
  };

  const addSticker = (kind: StoryStickerKind, data: Partial<StoryStickerItem> = {}) => {
    const jitter = ((overlays.stickers.length % 5) - 2) * 0.05;
    const item: StoryStickerItem = {
      id: makeId("stk"),
      kind,
      x: clamp(0.5 + jitter * 0.8, 0.2, 0.8),
      y: clamp(0.5 + jitter, 0.22, 0.76),
      primary: data.primary ?? "",
      secondary: data.secondary,
      tertiary: data.tertiary,
    };
    onChange({
      ...overlays,
      stickers: [...overlays.stickers, item],
    });
    setTool("none");
    if (kind !== "emoji") {
      setSelected({ kind: "sticker", id: item.id });
    }
  };

  const addCustomMusic = () => {
    const title = customSong.trim();
    if (!title) return;
    addSticker("music", {
      primary: title,
      secondary: customArtist.trim() || defaultUsername || "Artist",
    });
    setCustomSong("");
    setCustomArtist("");
  };

  const selectedText =
    selected?.kind === "text"
      ? overlays.texts.find((item) => item.id === selected.id) ?? null
      : null;

  const selectedSticker =
    selected?.kind === "sticker"
      ? overlays.stickers.find((item) => item.id === selected.id) ?? null
      : null;

  const allStrokes = activeStroke ? [...overlays.strokes, activeStroke] : overlays.strokes;

  const getTextPreviewStyle = (item: Pick<StoryTextItem, "color" | "style" | "hasBg">): React.CSSProperties => {
    const base: React.CSSProperties = {
      color: item.style === "neon" ? "#ffffff" : item.color,
      lineHeight: 1.28,
      maxWidth: "86%",
      wordBreak: "break-word",
      whiteSpace: "pre-wrap",
      textAlign: "center",
    };

    if (item.style === "serif") {
      base.fontFamily = 'Georgia, "Times New Roman", "Songti SC", serif';
      base.fontWeight = 700;
      base.fontStyle = "italic";
      base.fontSize = "clamp(16px, 5vw, 22px)";
    } else if (item.style === "mono") {
      base.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
      base.fontWeight = 700;
      base.fontSize = "clamp(13px, 4vw, 18px)";
    } else if (item.style === "neon") {
      base.fontWeight = 800;
      base.fontSize = "clamp(16px, 4.8vw, 21px)";
      base.textShadow = `0 0 8px ${item.color}, 0 0 18px ${item.color}, 0 0 32px ${item.color}`;
    } else {
      base.fontWeight = 700;
      base.fontSize = "clamp(15px, 4.6vw, 20px)";
    }

    if (item.hasBg) {
      base.backgroundColor = isLightColor(item.color) ? "rgba(0,0,0,0.7)" : "rgba(255,255,255,0.94)";
      base.padding = "4px 10px";
      base.borderRadius = "9px";
    } else if (item.style !== "neon") {
      base.textShadow = "0 1px 6px rgba(0,0,0,0.5)";
    }

    return base;
  };

  /* -------------------------------- Render --------------------------------- */

  return (
    <div
      className="flex flex-col items-center w-full h-full min-h-0 gap-2.5 select-none"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Compact Top Tool Bar */}
      <div className="w-full max-w-[340px] flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-2xl bg-[var(--ig-secondary-bg)] border border-[var(--ig-elevated-separator)] shrink-0">
        <button
          type="button"
          onClick={openNewText}
          className="flex-1 h-8 px-2 rounded-xl flex items-center justify-center gap-1 text-[12px] font-semibold text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] active:scale-95 transition"
          title={labels.text}
        >
          <span className="font-serif text-[14px] font-bold leading-none">Aa</span>
          <span className="truncate">{labels.text}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSelected(null);
            setTool((cur) => (cur === "draw" ? "none" : "draw"));
          }}
          className={`flex-1 h-8 px-2 rounded-xl flex items-center justify-center gap-1 text-[12px] font-semibold active:scale-95 transition ${
            tool === "draw"
              ? "bg-[#4a5df9] text-white"
              : "text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
          }`}
          title={labels.draw}
        >
          <BrushSvg size={15} />
          <span className="truncate">{labels.draw}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSelected(null);
            setTool((cur) => (cur === "stickers" ? "none" : "stickers"));
          }}
          className={`flex-1 h-8 px-2 rounded-xl flex items-center justify-center gap-1 text-[12px] font-semibold active:scale-95 transition ${
            tool === "stickers"
              ? "bg-[#e1306c] text-white"
              : "text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
          }`}
          title={labels.stickers}
        >
          <StickerSvg size={15} />
          <span className="truncate">{labels.stickers}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSelected(null);
            setTool((cur) => (cur === "music" ? "none" : "music"));
          }}
          className={`flex-1 h-8 px-2 rounded-xl flex items-center justify-center gap-1 text-[12px] font-semibold active:scale-95 transition ${
            tool === "music"
              ? "bg-[#7638fa] text-white"
              : "text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
          }`}
          title={labels.music}
        >
          <MusicSvg size={15} />
          <span className="truncate">{labels.music}</span>
        </button>
      </div>

      {/* Draw Mode Controls */}
      {tool === "draw" && (
        <div className="w-full max-w-[340px] flex flex-col gap-2 px-3 py-2.5 rounded-2xl bg-[var(--ig-secondary-bg)] border border-[var(--ig-elevated-separator)] ig-menu-pop shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setBrushColor(swatch)}
                  aria-label={swatch}
                  className={`w-6 h-6 rounded-full border-2 transition-transform ${
                    brushColor === swatch
                      ? "border-[#4a5df9] scale-115 shadow-sm"
                      : "border-black/15 dark:border-white/25"
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => setTool("none")}
              className="px-3 h-7 rounded-full bg-[#4a5df9] text-white text-[12px] font-semibold shrink-0 hover:bg-[#4150f7] transition"
            >
              {labels.done}
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="text-[11px] font-medium text-[var(--ig-secondary-text)] shrink-0">
              {labels.brushSize}
            </span>
            <input
              type="range"
              min={2}
              max={20}
              step={1}
              value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
              className="flex-1 accent-[#4a5df9] h-1.5"
            />
            <button
              type="button"
              onClick={() => setBrushNeon((n) => !n)}
              className={`px-2 h-6 rounded-full text-[11px] font-semibold border transition shrink-0 ${
                brushNeon
                  ? "bg-gradient-to-r from-[#ff2e93] to-[#7638fa] text-white border-transparent shadow-[0_0_10px_rgba(255,46,147,0.5)]"
                  : "border-[var(--ig-elevated-separator)] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
              }`}
            >
              {labels.neon}
            </button>
            <button
              type="button"
              onClick={undoStroke}
              disabled={overlays.strokes.length === 0}
              title={labels.undo}
              className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)] disabled:opacity-35 transition shrink-0"
            >
              <UndoSvg size={15} />
            </button>
            <button
              type="button"
              onClick={clearStrokes}
              disabled={overlays.strokes.length === 0}
              title={labels.clear}
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#ed4956] hover:bg-[var(--ig-hover-bg)] disabled:opacity-35 transition shrink-0"
            >
              <TrashSvg size={15} />
            </button>
          </div>
        </div>
      )}

      {/* 9:16 Vertical Story Canvas (always dark-framed like official Instagram) */}
      <div className="flex-1 min-h-0 w-full flex items-center justify-center">
        <div
          ref={canvasRef}
          onClick={() => {
            if (tool === "none") setSelected(null);
          }}
          className="relative aspect-[9/16] h-full max-h-[540px] w-auto max-w-full rounded-2xl overflow-hidden bg-[#0c1014] border border-white/15 shadow-xl"
          style={{ background: bgGradient }}
        >
          {/* Base Media */}
          {mediaUrl && mediaType === "VIDEO" ? (
            <video
              src={mediaUrl}
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              style={{ filter: filterCss }}
              autoPlay
              loop
              muted
              playsInline
            />
          ) : mediaUrl ? (
            <img
              src={mediaUrl}
              alt="Story preview"
              draggable={false}
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              style={{ filter: filterCss }}
            />
          ) : null}

          {/* SVG Doodle Layer */}
          <svg
            viewBox={`0 0 ${PREVIEW_W} ${PREVIEW_H}`}
            preserveAspectRatio="none"
            onPointerDown={handleDrawPointerDown}
            onPointerMove={handleDrawPointerMove}
            onPointerUp={finishDrawStroke}
            onPointerCancel={finishDrawStroke}
            className={`absolute inset-0 w-full h-full z-10 ${
              tool === "draw"
                ? "pointer-events-auto touch-none cursor-crosshair"
                : "pointer-events-none"
            }`}
          >
            <defs>
              {allStrokes.map((s, idx) =>
                s.neon ? (
                  <filter
                    key={`f-${idx}`}
                    id={`${svgFilterPrefix}-neon-${idx}`}
                    x="-40%"
                    y="-40%"
                    width="180%"
                    height="180%"
                  >
                    <feGaussianBlur stdDeviation={Math.max(2.5, s.size * 0.7)} result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                ) : null
              )}
            </defs>

            {allStrokes.map((stroke, idx) => {
              const d = strokeToSvgPath(stroke.points);
              if (!d) return null;
              if (stroke.neon) {
                return (
                  <g key={idx}>
                    <path
                      d={d}
                      fill="none"
                      stroke={stroke.color}
                      strokeWidth={stroke.size * 1.15}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      filter={`url(#${svgFilterPrefix}-neon-${idx})`}
                    />
                    <path
                      d={d}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth={Math.max(1.2, stroke.size * 0.36)}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              }
              return (
                <path
                  key={idx}
                  d={d}
                  fill="none"
                  stroke={stroke.color}
                  strokeWidth={stroke.size}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })}
          </svg>

          {/* Center Snap Guides */}
          {isDragging && snapX && (
            <div className="absolute inset-y-0 left-1/2 w-[1px] -translate-x-1/2 bg-[#4a5df9]/90 pointer-events-none z-20" />
          )}
          {isDragging && snapY && (
            <div className="absolute inset-x-0 top-1/2 h-[1px] -translate-y-1/2 bg-[#4a5df9]/90 pointer-events-none z-20" />
          )}

          {/* Stickers Layer */}
          <div className="absolute inset-0 z-20 pointer-events-none overflow-hidden">
            {overlays.stickers.map((item) => {
              const isSelected = selected?.kind === "sticker" && selected.id === item.id;
              return (
                <div
                  key={item.id}
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => handleItemPointerDown(e, "sticker", item.id, item.x, item.y)}
                  onPointerMove={handleItemPointerMove}
                  onPointerUp={handleItemPointerUp}
                  onPointerCancel={handleItemPointerUp}
                  style={{
                    left: `${item.x * 100}%`,
                    top: `${item.y * 100}%`,
                    transform: "translate(-50%, -50%)",
                  }}
                  className={`absolute touch-none select-none ${
                    tool === "draw" ? "pointer-events-none" : "pointer-events-auto cursor-grab active:cursor-grabbing"
                  } ${isSelected ? "ring-2 ring-white/90 rounded-2xl ring-offset-2 ring-offset-black/20" : ""}`}
                >
                  {item.kind === "emoji" && (
                    <span className="block text-[46px] leading-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.35)]">
                      {item.primary}
                    </span>
                  )}

                  {item.kind === "poll" && (
                    <div className="w-[196px] rounded-2xl bg-white shadow-[0_8px_24px_rgba(0,0,0,0.32)] overflow-hidden">
                      <div className="bg-gradient-to-r from-[#1c1c1e] to-[#2c2c2e] px-3 py-2.5 text-center">
                        <p className="text-[12px] font-bold text-white leading-snug break-words">
                          {item.primary || labels.pollDefaultQ}
                        </p>
                      </div>
                      <div className="p-2.5 flex flex-col gap-1.5">
                        <div className="flex items-center gap-2 rounded-lg bg-[#f2f3f5] px-2.5 py-1.5">
                          <span className="w-4 h-4 rounded-full bg-[#ff3040] text-white text-[9px] font-bold flex items-center justify-center shrink-0">
                            A
                          </span>
                          <span className="text-[11px] font-semibold text-[#111111] truncate">
                            {item.secondary || labels.pollYes}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 rounded-lg bg-[#f2f3f5] px-2.5 py-1.5">
                          <span className="w-4 h-4 rounded-full bg-[#4a5df9] text-white text-[9px] font-bold flex items-center justify-center shrink-0">
                            B
                          </span>
                          <span className="text-[11px] font-semibold text-[#111111] truncate">
                            {item.tertiary || labels.pollNo}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {item.kind === "question" && (
                    <div className="relative w-[196px] rounded-2xl bg-white pt-5 pb-2.5 px-3 shadow-[0_8px_24px_rgba(0,0,0,0.32)] text-center">
                      <div
                        className="absolute -top-3.5 left-1/2 -translate-x-1/2 w-7 h-7 rounded-full border-2 border-white flex items-center justify-center text-white font-extrabold text-[13px] shadow"
                        style={{
                          background: "linear-gradient(135deg, #feda75 0%, #d62976 50%, #962fbf 100%)",
                        }}
                      >
                        ?
                      </div>
                      <p className="text-[12px] font-bold text-[#111111] leading-snug mb-2 break-words">
                        {item.primary || labels.questionDefault}
                      </p>
                      <div className="rounded-lg bg-[#f2f3f5] py-1.5 px-2 text-[10px] font-medium text-[#8e8e93]">
                        Type something...
                      </div>
                    </div>
                  )}

                  {item.kind === "location" && (
                    <div
                      className="flex items-center gap-1 px-3 py-1.5 rounded-[10px] text-white text-[11px] font-extrabold uppercase tracking-wide shadow-[0_4px_14px_rgba(0,0,0,0.3)] whitespace-nowrap max-w-[210px]"
                      style={{
                        background: "linear-gradient(135deg, #fa7e1e 0%, #d62976 55%, #962fbf 100%)",
                      }}
                    >
                      <PinSvg size={13} />
                      <span className="truncate">{item.primary || labels.location}</span>
                    </div>
                  )}

                  {item.kind === "time" && (
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/95 text-[#111111] font-mono text-[12px] font-extrabold shadow-[0_4px_14px_rgba(0,0,0,0.28)] whitespace-nowrap">
                      <span className="text-[#d62976] flex items-center">
                        <ClockSvg size={13} />
                      </span>
                      <span>{item.primary || getCurrentTimeLabel()}</span>
                    </div>
                  )}

                  {item.kind === "mention" && (
                    <div
                      className="px-3 py-1.5 rounded-[10px] text-white text-[11.5px] font-extrabold uppercase tracking-wide shadow-[0_4px_14px_rgba(0,0,0,0.3)] whitespace-nowrap max-w-[210px] truncate"
                      style={{
                        background: "linear-gradient(135deg, #feda75 0%, #fa7e1e 35%, #d62976 70%, #962fbf 100%)",
                      }}
                    >
                      {(item.primary || `@${defaultUsername}`).startsWith("@")
                        ? item.primary || `@${defaultUsername}`
                        : `@${item.primary}`}
                    </div>
                  )}

                  {item.kind === "music" && (() => {
                    const [c1, c2] = getMusicArtColors(item.primary || "Lo-Fi Sunset");
                    return (
                      <div className="w-[196px] flex items-center gap-2 p-2 rounded-[14px] bg-[#121216]/90 border border-white/20 shadow-[0_8px_20px_rgba(0,0,0,0.38)] backdrop-blur-md">
                        <div
                          className="w-9 h-9 rounded-[9px] shrink-0 flex items-center justify-center relative overflow-hidden"
                          style={{ background: `linear-gradient(135deg, ${c1}, ${c2})` }}
                        >
                          <div className="w-6 h-6 rounded-full bg-[#0c0c10]/75 flex items-center justify-center">
                            <div className="w-2 h-2 rounded-full bg-white" />
                          </div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-bold text-white truncate leading-tight">
                            {item.primary || "Lo-Fi Sunset"}
                          </p>
                          <p className="text-[9.5px] text-white/70 truncate leading-tight mt-0.5">
                            {item.secondary || defaultUsername}
                          </p>
                        </div>
                        <div className="flex items-end gap-[2px] h-4 shrink-0 pr-0.5">
                          {[45, 90, 60, 100].map((pct, i) => (
                            <span
                              key={i}
                              className="w-[2.5px] rounded-full bg-white animate-pulse"
                              style={{ height: `${pct}%`, animationDelay: `${i * 140}ms` }}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>

          {/* Text Layer */}
          <div className="absolute inset-0 z-30 pointer-events-none overflow-hidden">
            {overlays.texts.map((item) => {
              const isSelected = selected?.kind === "text" && selected.id === item.id;
              return (
                <div
                  key={item.id}
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => handleItemPointerDown(e, "text", item.id, item.x, item.y)}
                  onPointerMove={handleItemPointerMove}
                  onPointerUp={handleItemPointerUp}
                  onPointerCancel={handleItemPointerUp}
                  style={{
                    left: `${item.x * 100}%`,
                    top: `${item.y * 100}%`,
                    transform: "translate(-50%, -50%)",
                    ...getTextPreviewStyle(item),
                  }}
                  className={`absolute touch-none select-none ${
                    tool === "draw" ? "pointer-events-none" : "pointer-events-auto cursor-grab active:cursor-grabbing"
                  } ${isSelected ? "ring-2 ring-white/90 rounded-lg ring-offset-2 ring-offset-black/20" : ""}`}
                >
                  {item.text}
                </div>
              );
            })}
          </div>

          {/* Draw-to-Trash Drop Zone */}
          {isDragging && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-40 pointer-events-none">
              <div
                className={`w-11 h-11 rounded-full flex items-center justify-center border-2 transition-transform ${
                  overTrash
                    ? "bg-[#ed4956] border-white text-white scale-125 shadow-[0_0_18px_rgba(237,73,86,0.75)]"
                    : "bg-black/55 border-white/75 text-white scale-100"
                }`}
              >
                <TrashSvg size={18} />
              </div>
            </div>
          )}

          {/* Subtle gradient dot picker (top-right) when provided */}
          {bgGradients && bgGradients.length > 0 && onBgGradientChange && !isDragging && tool === "none" && (
            <div
              className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-black/45 backdrop-blur-md"
              onClick={(e) => e.stopPropagation()}
            >
              {bgGradients.map((g, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onBgGradientChange(idx)}
                  aria-label={`Background ${idx + 1}`}
                  className={`w-4 h-4 rounded-full border transition-transform ${
                    bgGradientIdx === idx ? "border-white scale-125" : "border-white/40"
                  }`}
                  style={{ background: g }}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Inline Editor Strip for Selected Text */}
      {selectedText && tool === "none" && (
        <div className="w-full max-w-[340px] flex flex-col gap-2 px-3 py-2.5 rounded-2xl bg-[var(--ig-secondary-bg)] border border-[var(--ig-elevated-separator)] ig-menu-pop shrink-0">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={selectedText.text}
              onChange={(e) => updateTextItem(selectedText.id, { text: e.target.value })}
              placeholder={labels.textPlaceholder}
              className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[var(--ig-primary-bg)] border border-[var(--ig-elevated-separator)] text-[13px] text-[var(--ig-primary-text)] outline-none focus:border-[#4a5df9]"
            />
            <button
              type="button"
              onClick={deleteSelected}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#ed4956] hover:bg-[var(--ig-hover-bg)] shrink-0"
              title={labels.clear}
            >
              <TrashSvg size={15} />
            </button>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="px-2.5 h-8 rounded-lg bg-[#4a5df9] text-white text-[12px] font-semibold shrink-0"
            >
              {labels.done}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const nextIdx = (TEXT_STYLES.indexOf(selectedText.style) + 1) % TEXT_STYLES.length;
                  updateTextItem(selectedText.id, { style: TEXT_STYLES[nextIdx] });
                }}
                className="px-2 h-6 rounded-full bg-[var(--ig-primary-bg)] border border-[var(--ig-elevated-separator)] text-[11px] font-semibold text-[var(--ig-primary-text)] capitalize"
              >
                {selectedText.style}
              </button>
              <button
                type="button"
                onClick={() => updateTextItem(selectedText.id, { hasBg: !selectedText.hasBg })}
                className={`px-2 h-6 rounded-full text-[11px] font-bold border ${
                  selectedText.hasBg
                    ? "bg-[var(--ig-primary-text)] text-[var(--ig-primary-bg)] border-transparent"
                    : "border-[var(--ig-elevated-separator)] text-[var(--ig-primary-text)]"
                }`}
              >
                A
              </button>
            </div>
            <div className="flex items-center gap-1">
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => updateTextItem(selectedText.id, { color: swatch })}
                  className={`w-4.5 h-4.5 rounded-full border ${
                    selectedText.color === swatch
                      ? "border-[#4a5df9] scale-125"
                      : "border-black/20 dark:border-white/25"
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Inline Editor Strip for Selected Sticker */}
      {selectedSticker && tool === "none" && (
        <div className="w-full max-w-[340px] flex flex-col gap-1.5 px-3 py-2.5 rounded-2xl bg-[var(--ig-secondary-bg)] border border-[var(--ig-elevated-separator)] ig-menu-pop shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--ig-secondary-text)]">
              {selectedSticker.kind === "poll"
                ? labels.poll
                : selectedSticker.kind === "question"
                ? labels.question
                : selectedSticker.kind === "location"
                ? labels.location
                : selectedSticker.kind === "time"
                ? labels.time
                : selectedSticker.kind === "mention"
                ? labels.mention
                : selectedSticker.kind === "music"
                ? labels.music
                : labels.stickers}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={deleteSelected}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#ed4956] hover:bg-[var(--ig-hover-bg)]"
                title={labels.clear}
              >
                <TrashSvg size={14} />
              </button>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="px-2.5 h-7 rounded-lg bg-[#4a5df9] text-white text-[11px] font-semibold"
              >
                {labels.done}
              </button>
            </div>
          </div>

          {selectedSticker.kind === "poll" && (
            <div className="flex flex-col gap-1.5">
              <input
                type="text"
                value={selectedSticker.primary}
                onChange={(e) => updateStickerItem(selectedSticker.id, { primary: e.target.value })}
                placeholder={labels.pollDefaultQ}
                className="w-full h-7 px-2.5 rounded-lg bg-[var(--ig-primary-bg)] border border-[var(--ig-elevated-separator)] text-[12px] text-[var(--ig-primary-text)] outline-none"
              />
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={selectedSticker.secondary ?? ""}
                  onChange={(e) => updateStickerItem(selectedSticker.id, { secondary: e.target.value })}
                  placeholder={labels.pollYes}
                  className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-[var(--ig-primary-bg)] border border-[var(--ig-elevated-separator)] text-[12px] text-[var(--ig-primary-text)] outline-none"
                />
                <input
                  type="text"
                  value={selectedSticker.tertiary ?? ""}
                  onChange={(e) => updateStickerItem(selectedSticker.id, { tertiary: e.target.value })}
                  placeholder={labels.pollNo}
                  className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-[var(--ig-primary-bg)] border border-[var(--ig-elevated-separator)] text-[12px] text-[var(--ig-primary-text)] outline-none"
                />
              </div>
            </div>
          )}

          {selectedSticker.kind === "question" && (
            <input
              type="text"
              value={selectedSticker.primary}
              onChange={(e) => updateStickerItem(selectedSticker.id, { primary: e.target.value })}
              placeholder={labels.questionDefault}
              className="w-full h-7 px-2.5 rounded-lg bg-[var(--ig-primary-bg)] border border-[var(--ig-elevated-separator)] text-[12px] text-[var(--ig-primary-text)] outline-none"
            />
          )}

          {selectedSticker.kind === "location" && (
            <input
              type="text"
              value={selectedSticker.primary}
              onChange={(e) => updateStickerItem(selectedSticker.id, { primary: e.target.value })}
              placeholder={labels.location}
              className="w-full h-7 px-2.5 rounded-lg bg-[var(--ig-primary-bg)] border border-[var(--ig-elevated-separator)] text-[12px] text-[var(--ig-primary-text)] outline-none"
            />
          )}

          {selectedSticker.kind === "mention" && (
            <input
              type="text"
              value={selectedSticker.primary}
              onChange={(e) => updateStickerItem(selectedSticker.id, { primary: e.target.value })}
              placeholder={`@${defaultUsername}`}
              className="w-full h-7 px-2.5 rounded-lg bg-[var(--ig-primary-bg)] border border-[var(--ig-elevated-separator)] text-[12px] text-[var(--ig-primary-text)] outline-none"
            />
          )}

          {selectedSticker.kind === "music" && (
            <div className="flex gap-1.5">
              <input
                type="text"
                value={selectedSticker.primary}
                onChange={(e) => updateStickerItem(selectedSticker.id, { primary: e.target.value })}
                placeholder="Song title"
                className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-[var(--ig-primary-bg)] border border-[var(--ig-elevated-separator)] text-[12px] text-[var(--ig-primary-text)] outline-none"
              />
              <input
                type="text"
                value={selectedSticker.secondary ?? ""}
                onChange={(e) => updateStickerItem(selectedSticker.id, { secondary: e.target.value })}
                placeholder="Artist"
                className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-[var(--ig-primary-bg)] border border-[var(--ig-elevated-separator)] text-[12px] text-[var(--ig-primary-text)] outline-none"
              />
            </div>
          )}

          {selectedSticker.kind === "time" && (
            <button
              type="button"
              onClick={() => updateStickerItem(selectedSticker.id, { primary: getCurrentTimeLabel() })}
              className="h-7 px-3 rounded-lg bg-[var(--ig-primary-bg)] border border-[var(--ig-elevated-separator)] text-[12px] font-semibold text-[var(--ig-primary-text)] self-start"
            >
              {getCurrentTimeLabel()}
            </button>
          )}
        </div>
      )}

      {/* New Text Composer Sheet */}
      {newTextOpen && (
        <div
          className="fixed inset-0 z-[150] bg-black/75 backdrop-blur-sm flex flex-col items-center justify-between p-4 ig-backdrop-in"
          onClick={() => confirmNewText()}
        >
          <div
            className="w-full max-w-[420px] flex items-center justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setDraftStyle((s) => TEXT_STYLES[(TEXT_STYLES.indexOf(s) + 1) % TEXT_STYLES.length])
                }
                className="px-3 h-8 rounded-full bg-white/15 border border-white/25 text-white text-[12px] font-semibold capitalize"
              >
                {draftStyle}
              </button>
              <button
                type="button"
                onClick={() => setDraftBg((b) => !b)}
                className={`px-3 h-8 rounded-full text-[13px] font-bold border ${
                  draftBg
                    ? "bg-white text-black border-white"
                    : "bg-white/15 text-white border-white/25"
                }`}
              >
                A
              </button>
            </div>
            <button
              type="button"
              onClick={confirmNewText}
              className="px-4 h-8 rounded-full bg-[#4a5df9] text-white text-[13px] font-semibold"
            >
              {labels.done}
            </button>
          </div>

          <div
            className="w-full max-w-[420px] flex items-center justify-center flex-1"
            onClick={(e) => e.stopPropagation()}
          >
            <textarea
              autoFocus
              rows={2}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  confirmNewText();
                }
              }}
              placeholder={labels.textPlaceholder}
              className="w-full bg-transparent outline-none resize-none text-center placeholder:text-white/45"
              style={getTextPreviewStyle({ color: draftColor, style: draftStyle, hasBg: draftBg })}
            />
          </div>

          <div
            className="flex items-center gap-2 pb-2 safe-pb"
            onClick={(e) => e.stopPropagation()}
          >
            {COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                onClick={() => setDraftColor(swatch)}
                className={`w-7 h-7 rounded-full border-2 transition-transform ${
                  draftColor === swatch ? "border-[#4a5df9] scale-115" : "border-white/50"
                }`}
                style={{ backgroundColor: swatch }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Stickers Bottom Sheet Drawer */}
      {tool === "stickers" && (
        <div
          className="fixed inset-0 z-[150] bg-black/55 backdrop-blur-[2px] flex items-end justify-center ig-backdrop-in"
          onClick={() => setTool("none")}
        >
          <div
            className="w-full max-w-[440px] rounded-t-3xl bg-[var(--ig-elevated-bg)] border-t border-[var(--ig-elevated-separator)] px-4 pt-3 pb-5 safe-pb ig-sheet-up max-h-[75dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-9 h-1 rounded-full bg-[var(--ig-stroke)]/60 mx-auto mb-3" />
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[15px] font-bold text-[var(--ig-primary-text)]">
                {labels.stickers}
              </h3>
              <button
                type="button"
                onClick={() => setTool("none")}
                className="text-[13px] font-semibold text-[#4a5df9]"
              >
                {labels.done}
              </button>
            </div>

            {/* Interactive Story Stickers */}
            <div className="grid grid-cols-2 gap-2 mb-4">
              <button
                type="button"
                onClick={() =>
                  addSticker("poll", {
                    primary: labels.pollDefaultQ,
                    secondary: labels.pollYes,
                    tertiary: labels.pollNo,
                  })
                }
                className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-left transition"
              >
                <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#ff3040] to-[#4a5df9] text-white flex items-center justify-center text-[13px] font-bold shrink-0">
                  A/B
                </span>
                <span className="text-[13px] font-semibold text-[var(--ig-primary-text)] truncate">
                  {labels.poll}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  addSticker("question", {
                    primary: labels.questionDefault,
                  })
                }
                className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-left transition"
              >
                <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#feda75] via-[#d62976] to-[#962fbf] text-white flex items-center justify-center text-[15px] font-extrabold shrink-0">
                  ?
                </span>
                <span className="text-[13px] font-semibold text-[var(--ig-primary-text)] truncate">
                  {labels.question}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  addSticker("location", {
                    primary: "Tokyo",
                  })
                }
                className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-left transition"
              >
                <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#fa7e1e] to-[#d62976] text-white flex items-center justify-center shrink-0">
                  <PinSvg size={16} />
                </span>
                <span className="text-[13px] font-semibold text-[var(--ig-primary-text)] truncate">
                  {labels.location}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  addSticker("time", {
                    primary: getCurrentTimeLabel(),
                  })
                }
                className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-left transition"
              >
                <span className="w-8 h-8 rounded-xl bg-[var(--ig-primary-bg)] border border-[var(--ig-elevated-separator)] text-[#d62976] flex items-center justify-center shrink-0">
                  <ClockSvg size={16} />
                </span>
                <span className="text-[13px] font-semibold text-[var(--ig-primary-text)] truncate">
                  {labels.time}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  addSticker("mention", {
                    primary: `@${defaultUsername || "instagram"}`,
                  })
                }
                className="col-span-2 flex items-center gap-2.5 p-2.5 rounded-2xl bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-left transition"
              >
                <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#feda75] via-[#fa7e1e] to-[#962fbf] text-white flex items-center justify-center text-[15px] font-extrabold shrink-0">
                  @
                </span>
                <span className="text-[13px] font-semibold text-[var(--ig-primary-text)] truncate">
                  {labels.mention}
                </span>
              </button>
            </div>

            {/* Quick Emoji Grid */}
            <div className="grid grid-cols-8 gap-1.5">
              {QUICK_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => addSticker("emoji", { primary: emoji })}
                  className="aspect-square rounded-xl flex items-center justify-center text-[24px] hover:bg-[var(--ig-hover-bg)] active:scale-90 transition"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Music Bottom Sheet Drawer */}
      {tool === "music" && (
        <div
          className="fixed inset-0 z-[150] bg-black/55 backdrop-blur-[2px] flex items-end justify-center ig-backdrop-in"
          onClick={() => setTool("none")}
        >
          <div
            className="w-full max-w-[440px] rounded-t-3xl bg-[var(--ig-elevated-bg)] border-t border-[var(--ig-elevated-separator)] px-4 pt-3 pb-5 safe-pb ig-sheet-up max-h-[75dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-9 h-1 rounded-full bg-[var(--ig-stroke)]/60 mx-auto mb-3" />
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[15px] font-bold text-[var(--ig-primary-text)]">
                {labels.music}
              </h3>
              <button
                type="button"
                onClick={() => setTool("none")}
                className="text-[13px] font-semibold text-[#4a5df9]"
              >
                {labels.done}
              </button>
            </div>

            {/* Custom Song / Artist Input */}
            <div className="flex items-center gap-2 mb-4">
              <input
                type="text"
                value={customSong}
                onChange={(e) => setCustomSong(e.target.value)}
                placeholder="Song title"
                className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-[var(--ig-secondary-bg)] text-[13px] text-[var(--ig-primary-text)] outline-none border border-transparent focus:border-[#4a5df9]"
              />
              <input
                type="text"
                value={customArtist}
                onChange={(e) => setCustomArtist(e.target.value)}
                placeholder="Artist"
                className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-[var(--ig-secondary-bg)] text-[13px] text-[var(--ig-primary-text)] outline-none border border-transparent focus:border-[#4a5df9]"
              />
              <button
                type="button"
                onClick={addCustomMusic}
                disabled={!customSong.trim()}
                className="px-3.5 h-9 rounded-xl bg-[#4a5df9] text-white text-[13px] font-semibold disabled:opacity-40 shrink-0"
              >
                +
              </button>
            </div>

            {/* Preset Track List */}
            <div className="flex flex-col gap-2">
              {PRESET_MUSIC_TRACKS.map((track) => (
                <button
                  key={track.id}
                  type="button"
                  onClick={() =>
                    addSticker("music", {
                      primary: track.title,
                      secondary: track.artist,
                    })
                  }
                  className="flex items-center gap-3 p-2.5 rounded-2xl bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-highlight-hover)] text-left transition"
                >
                  <div
                    className="w-11 h-11 rounded-xl shrink-0 flex items-center justify-center"
                    style={{ background: `linear-gradient(135deg, ${track.c1}, ${track.c2})` }}
                  >
                    <div className="w-7 h-7 rounded-full bg-black/65 flex items-center justify-center">
                      <div className="w-2.5 h-2.5 rounded-full bg-white" />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold text-[var(--ig-primary-text)] truncate">
                      {track.title}
                    </p>
                    <p className="text-[12px] text-[var(--ig-secondary-text)] truncate">
                      {track.artist}
                    </p>
                  </div>
                  <span className="text-[#4a5df9] shrink-0">
                    <MusicSvg size={18} />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
