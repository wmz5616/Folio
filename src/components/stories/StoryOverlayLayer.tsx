"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { fmt } from "@/i18n";
import { UserAvatar } from "@/components/common/UserAvatar";
import { CloseIcon } from "@/components/icons/InstagramIcons";
import type {
  StoryInteractionsSummary,
  StoryOverlayData,
  StoryPollSummary,
  StoryQuestionAnswer,
} from "@/types/instagram";

interface StoryOverlayLayerProps {
  storyId: string;
  overlays: StoryOverlayData;
  interactions: StoryInteractionsSummary | null | undefined;
  isOwnStory: boolean;
  onCloseViewer: () => void;
  onInteractingChange: (interacting: boolean) => void;
  onNotify?: (msg: string) => void;
}

const FONT_STYLE_MAP: Record<string, string> = {
  modern: "font-sans font-bold tracking-tight",
  serif: "font-serif font-bold",
  mono: "font-mono font-semibold",
  neon: "font-sans font-bold tracking-wide",
};

function isLightHex(hex: string): boolean {
  const clean = hex.replace("#", "").trim();
  if (clean.length < 6) return true;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 150;
}

export function StoryOverlayLayer({
  storyId,
  overlays,
  interactions,
  isOwnStory,
  onCloseViewer,
  onInteractingChange,
  onNotify,
}: StoryOverlayLayerProps) {
  const { user, t } = useApp();
  const [pollState, setPollState] = useState<Record<string, StoryPollSummary>>(
    () => interactions?.polls ?? {}
  );
  const [questionState, setQuestionState] = useState<
    Record<string, { answerCount: number; myAnswer: string | null; answers?: StoryQuestionAnswer[] }>
  >(() => interactions?.questions ?? {});
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [viewingAnswersFor, setViewingAnswersFor] = useState<string | null>(null);
  const [playingMusicId, setPlayingMusicId] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const beatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setPollState(interactions?.polls ?? {});
    setQuestionState(interactions?.questions ?? {});
    setViewingAnswersFor(null);
  }, [storyId, interactions]);

  const stopMusicPreview = () => {
    if (beatTimerRef.current) {
      clearInterval(beatTimerRef.current);
      beatTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setPlayingMusicId(null);
  };

  useEffect(() => {
    return () => {
      stopMusicPreview();
    };
  }, [storyId]);

  const toggleMusicPreview = (stickerId: string) => {
    if (playingMusicId === stickerId) {
      stopMusicPreview();
      return;
    }
    stopMusicPreview();
    setPlayingMusicId(stickerId);
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const notes = [261.63, 329.63, 392.0, 523.25, 392.0, 329.63];
      let step = 0;
      const playNote = () => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = notes[step % notes.length];
        step += 1;
        gain.gain.setValueAtTime(0.06, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.38);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.4);
      };
      playNote();
      beatTimerRef.current = setInterval(playNote, 450);
    } catch {
      // AudioContext blocked or unsupported; keep animated equalizer state
    }
  };

  const handleVote = async (stickerId: string, choice: "A" | "B") => {
    if (!user || submittingId === stickerId) return;
    setSubmittingId(stickerId);
    const prev = pollState[stickerId] ?? { countA: 0, countB: 0, myVote: null };
    const optimistic: StoryPollSummary = {
      countA: prev.countA + (choice === "A" ? 1 : 0) - (prev.myVote === "A" ? 1 : 0),
      countB: prev.countB + (choice === "B" ? 1 : 0) - (prev.myVote === "B" ? 1 : 0),
      myVote: choice,
    };
    setPollState((p) => ({ ...p, [stickerId]: optimistic }));

    try {
      const res = await fetch(`/api/stories/${storyId}/interact`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stickerId, kind: "poll", choice }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.poll) {
          setPollState((p) => ({ ...p, [stickerId]: data.poll }));
        }
      }
    } finally {
      setSubmittingId(null);
    }
  };

  const handleAnswerSubmit = async (stickerId: string, e: React.FormEvent) => {
    e.preventDefault();
    const answer = (draftAnswers[stickerId] || "").trim();
    if (!user || !answer || submittingId === stickerId) return;
    setSubmittingId(stickerId);
    try {
      const res = await fetch(`/api/stories/${storyId}/interact`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stickerId, kind: "question", answer }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.question) {
          setQuestionState((q) => ({ ...q, [stickerId]: data.question }));
        }
        setDraftAnswers((d) => ({ ...d, [stickerId]: "" }));
        onInteractingChange(false);
        onNotify?.(t.stories.questionSent);
      }
    } finally {
      setSubmittingId(null);
    }
  };

  const activeAnswers = viewingAnswersFor
    ? questionState[viewingAnswersFor]?.answers ?? []
    : [];

  return (
    <div className="pointer-events-none absolute inset-0 z-[15] overflow-hidden">
      {/* 1. Vector Drawing Strokes Layer */}
      {overlays.strokes.length > 0 && (
        <svg
          viewBox="0 0 360 640"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          {overlays.strokes.map((stroke, idx) => {
            if (!stroke.points || stroke.points.length === 0) return null;
            const d = stroke.points
              .map((pt, i) => `${i === 0 ? "M" : "L"} ${(pt.x * 360).toFixed(1)} ${(pt.y * 640).toFixed(1)}`)
              .join(" ");
            return (
              <path
                key={idx}
                d={d}
                fill="none"
                stroke={stroke.color}
                strokeWidth={stroke.size}
                strokeLinecap="round"
                strokeLinejoin="round"
                style={
                  stroke.neon
                    ? { filter: `drop-shadow(0 0 6px ${stroke.color})` }
                    : undefined
                }
              />
            );
          })}
        </svg>
      )}

      {/* 2. Text Overlays Layer */}
      {overlays.texts.map((item) => {
        const textStyleClass = FONT_STYLE_MAP[item.style] || FONT_STYLE_MAP.modern;
        const bgColor = item.hasBg ? item.color : "transparent";
        const fgColor = item.hasBg
          ? isLightHex(item.color)
            ? "#111111"
            : "#ffffff"
          : item.color;
        return (
          <div
            key={item.id}
            style={{
              left: `${item.x * 100}%`,
              top: `${item.y * 100}%`,
              backgroundColor: bgColor,
              color: fgColor,
              textShadow:
                item.style === "neon"
                  ? `0 0 10px ${item.color}, 0 0 22px ${item.color}`
                  : item.hasBg
                  ? "none"
                  : "0 2px 8px rgba(0,0,0,0.65)",
            }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 max-w-[82%] px-3 py-1.5 rounded-xl text-center text-[18px] leading-snug break-words whitespace-pre-wrap ${textStyleClass}`}
          >
            {item.text}
          </div>
        );
      })}

      {/* 3. Interactive Stickers Layer */}
      {overlays.stickers.map((stk) => {
        const posStyle: React.CSSProperties = {
          left: `${stk.x * 100}%`,
          top: `${stk.y * 100}%`,
        };

        if (stk.kind === "emoji") {
          return (
            <div
              key={stk.id}
              style={posStyle}
              className="absolute -translate-x-1/2 -translate-y-1/2 text-[44px] leading-none drop-shadow-md"
            >
              {stk.primary}
            </div>
          );
        }

        if (stk.kind === "time") {
          return (
            <div
              key={stk.id}
              style={posStyle}
              className="absolute -translate-x-1/2 -translate-y-1/2 px-3.5 py-1.5 rounded-xl bg-black/55 backdrop-blur-md text-white font-bold text-[15px] tracking-wider shadow-lg"
            >
              🕒 {stk.primary}
            </div>
          );
        }

        if (stk.kind === "location") {
          return (
            <Link
              key={stk.id}
              data-story-interactive
              href={`/explore?location=${encodeURIComponent(stk.primary)}`}
              onClick={onCloseViewer}
              style={posStyle}
              className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 px-3.5 py-1.5 rounded-xl bg-white/95 text-neutral-900 font-bold text-[13px] shadow-lg flex items-center gap-1.5 hover:scale-105 active:scale-95 transition-transform max-w-[80%]"
            >
              <span>📍</span>
              <span className="truncate">{stk.primary}</span>
            </Link>
          );
        }

        if (stk.kind === "mention") {
          const cleanUsername = stk.primary.replace(/^@/, "");
          return (
            <Link
              key={stk.id}
              data-story-interactive
              href={`/${encodeURIComponent(cleanUsername)}`}
              onClick={onCloseViewer}
              style={posStyle}
              className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white font-bold text-[14px] shadow-lg hover:scale-105 active:scale-95 transition-transform max-w-[80%] truncate"
            >
              @{cleanUsername}
            </Link>
          );
        }

        if (stk.kind === "music") {
          const isPlaying = playingMusicId === stk.id;
          return (
            <button
              key={stk.id}
              type="button"
              data-story-interactive
              onClick={(e) => {
                e.stopPropagation();
                toggleMusicPreview(stk.id);
              }}
              style={posStyle}
              className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-black/70 backdrop-blur-md border border-white/15 text-white shadow-xl max-w-[82%] active:scale-95 transition-transform"
            >
              <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#ff758c] to-[#7638fa] flex items-center justify-center shrink-0">
                {isPlaying ? (
                  <span className="flex items-end gap-[2px] h-4">
                    <span className="w-[3px] h-3 bg-white rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                    <span className="w-[3px] h-4 bg-white rounded-full animate-bounce" style={{ animationDelay: "120ms" }} />
                    <span className="w-[3px] h-2.5 bg-white rounded-full animate-bounce" style={{ animationDelay: "240ms" }} />
                  </span>
                ) : (
                  <span className="text-base">♫</span>
                )}
              </div>
              <div className="text-left min-w-0">
                <div className="text-[13px] font-bold leading-tight truncate">
                  {stk.primary}
                </div>
                {stk.secondary && (
                  <div className="text-[11px] text-white/75 truncate">
                    {stk.secondary}
                  </div>
                )}
              </div>
            </button>
          );
        }

        if (stk.kind === "poll") {
          const summary = pollState[stk.id] ?? { countA: 0, countB: 0, myVote: null };
          const total = summary.countA + summary.countB;
          const pctA = total > 0 ? Math.round((summary.countA / total) * 100) : 0;
          const pctB = total > 0 ? 100 - pctA : 0;
          const showResults = Boolean(summary.myVote) || isOwnStory;

          return (
            <div
              key={stk.id}
              data-story-interactive
              onClick={(e) => e.stopPropagation()}
              style={posStyle}
              className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-[236px] rounded-2xl bg-white/95 text-neutral-900 shadow-xl overflow-hidden"
            >
              <div className="px-3.5 py-2.5 bg-neutral-900 text-white text-[13px] font-bold text-center">
                {stk.primary}
              </div>
              <div className="p-2.5 space-y-2">
                {(["A", "B"] as const).map((opt) => {
                  const label = opt === "A" ? stk.secondary || "Yes" : stk.tertiary || "No";
                  const pct = opt === "A" ? pctA : pctB;
                  const picked = summary.myVote === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => handleVote(stk.id, opt)}
                      className={`relative w-full h-9 rounded-xl overflow-hidden border text-[13px] font-semibold px-3 flex items-center justify-between transition-colors ${
                        picked
                          ? "border-[#0095f6] bg-[#0095f6]/10"
                          : "border-neutral-200 bg-neutral-100 hover:bg-neutral-200/70"
                      }`}
                    >
                      {showResults && (
                        <span
                          className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                            picked ? "bg-[#0095f6]/25" : "bg-neutral-300/60"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      )}
                      <span className="relative z-10 truncate">{label}</span>
                      {showResults && (
                        <span className="relative z-10 text-[12px] font-bold tabular-nums">
                          {pct}%
                        </span>
                      )}
                    </button>
                  );
                })}
                {showResults && (
                  <div className="text-center text-[11px] text-neutral-500">
                    {fmt(t.stories.pollVotes, { count: total })}
                  </div>
                )}
              </div>
            </div>
          );
        }

        if (stk.kind === "question") {
          const qInfo = questionState[stk.id];
          return (
            <div
              key={stk.id}
              data-story-interactive
              onClick={(e) => e.stopPropagation()}
              style={posStyle}
              className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-[244px] rounded-2xl bg-white/95 text-neutral-900 shadow-xl p-3 space-y-2"
            >
              <div className="text-[13px] font-bold text-center leading-snug">
                {stk.primary}
              </div>
              {isOwnStory ? (
                <button
                  type="button"
                  onClick={() => {
                    setViewingAnswersFor(stk.id);
                    onInteractingChange(true);
                  }}
                  className="w-full h-9 rounded-xl bg-neutral-900 text-white text-[12px] font-semibold hover:opacity-90"
                >
                  {t.stories.questionAnswersTitle} ({qInfo?.answerCount ?? 0})
                </button>
              ) : qInfo?.myAnswer ? (
                <div className="px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 text-[12px] font-medium text-center">
                  ✓ {t.stories.questionSent}
                </div>
              ) : (
                <form
                  onSubmit={(e) => handleAnswerSubmit(stk.id, e)}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={draftAnswers[stk.id] || ""}
                    onFocus={() => onInteractingChange(true)}
                    onBlur={() => onInteractingChange(false)}
                    onChange={(e) =>
                      setDraftAnswers((d) => ({ ...d, [stk.id]: e.target.value }))
                    }
                    placeholder={t.stories.questionPlaceholder}
                    className="flex-1 min-w-0 h-9 rounded-xl bg-neutral-100 px-3 text-[12px] text-neutral-900 placeholder:text-neutral-400 outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!(draftAnswers[stk.id] || "").trim() || submittingId === stk.id}
                    className="h-9 px-3 rounded-xl bg-[#0095f6] text-white text-[12px] font-semibold disabled:opacity-40 shrink-0"
                  >
                    {t.stories.questionSubmit}
                  </button>
                </form>
              )}
            </div>
          );
        }

        return null;
      })}

      {/* Author Question Answers Sheet */}
      {viewingAnswersFor && isOwnStory && (
        <div
          data-story-interactive
          onClick={() => {
            setViewingAnswersFor(null);
            onInteractingChange(false);
          }}
          className="pointer-events-auto absolute inset-0 z-30 bg-black/55 flex flex-col justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[60%] bg-[var(--ig-elevated-bg)] text-[var(--ig-primary-text)] rounded-t-2xl flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--ig-separator)]">
              <span className="text-[15px] font-bold">{t.stories.questionAnswersTitle}</span>
              <button
                type="button"
                onClick={() => {
                  setViewingAnswersFor(null);
                  onInteractingChange(false);
                }}
                className="p-1 text-[var(--ig-secondary-text)]"
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
              {activeAnswers.length === 0 ? (
                <div className="py-8 text-center text-sm text-[var(--ig-secondary-text)]">
                  {t.stories.noAnswersYet}
                </div>
              ) : (
                activeAnswers.map((ans) => (
                  <div
                    key={ans.id}
                    className="p-3 rounded-xl bg-[var(--ig-secondary-bg)] space-y-1.5"
                  >
                    <div className="flex items-center gap-2">
                      <UserAvatar src={ans.avatarUrl} alt={ans.username} size={24} />
                      <span className="text-xs font-semibold">{ans.username}</span>
                    </div>
                    <p className="text-sm break-words">{ans.text}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
