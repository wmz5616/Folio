"use client";

import React, { useEffect, useRef, useState } from "react";
import { useApp } from "@/context/AppContext";
import { UserAvatar } from "@/components/common/UserAvatar";
import { CloseIcon } from "@/components/icons/InstagramIcons";

interface CallOverlayModalProps {
  open: boolean;
  mode: "audio" | "video";
  peerName: string;
  peerUsername: string;
  peerAvatar: string;
  onClose: (durationSec: number) => void;
}

export function CallOverlayModal({
  open,
  mode,
  peerName,
  peerUsername,
  peerAvatar,
  onClose,
}: CallOverlayModalProps) {
  const { t } = useApp();
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(mode === "audio");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [mediaError, setMediaError] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (!open) return;
    setMicMuted(false);
    setCamOff(mode === "audio");
    setElapsedSec(0);
    setMediaError(false);

    const timer = setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);

    let cancelled = false;
    if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ audio: true, video: mode === "video" })
        .then((stream) => {
          if (cancelled) {
            stream.getTracks().forEach((tr) => tr.stop());
            return;
          }
          streamRef.current = stream;
          if (videoRef.current && mode === "video") {
            videoRef.current.srcObject = stream;
            videoRef.current.play().catch(() => {});
          }
        })
        .catch(() => {
          if (!cancelled) setMediaError(true);
        });
    }

    return () => {
      cancelled = true;
      clearInterval(timer);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
      }
    };
  }, [open, mode]);

  if (!open) return null;

  const toggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    streamRef.current?.getAudioTracks().forEach((tr) => {
      tr.enabled = !next;
    });
  };

  const toggleCam = () => {
    if (mode !== "video") return;
    const next = !camOff;
    setCamOff(next);
    streamRef.current?.getVideoTracks().forEach((tr) => {
      tr.enabled = !next;
    });
  };

  const mins = Math.floor(elapsedSec / 60);
  const secs = elapsedSec % 60;
  const formattedTime = `${mins}:${secs < 10 ? "0" : ""}${secs}`;

  return (
    <div className="fixed inset-0 z-[90] bg-[#0c1014]/95 backdrop-blur-md flex flex-col items-center justify-between py-12 px-6 text-white ig-backdrop-in">
      {mode === "video" && !camOff && !mediaError && (
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          className="absolute inset-0 w-full h-full object-cover opacity-55 pointer-events-none"
        />
      )}

      <div className="relative z-10 flex items-center justify-between w-full max-w-[440px]">
        <span className="text-xs font-semibold uppercase tracking-wider text-white/75">
          {mode === "video" ? t.direct.videoCall : t.direct.audioCall}
        </span>
        <button
          type="button"
          onClick={() => onClose(elapsedSec)}
          aria-label={t.feed.cancel}
          className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
        >
          <CloseIcon size={16} />
        </button>
      </div>

      <div className="relative z-10 flex flex-col items-center text-center gap-3">
        <div className="relative">
          <div className="absolute -inset-3 rounded-full bg-white/10 animate-ping" />
          <UserAvatar src={peerAvatar} alt={peerUsername} size={96} />
        </div>
        <h2 className="text-[22px] font-bold mt-2">{peerName || peerUsername}</h2>
        <p className="text-sm text-white/75">
          {elapsedSec < 3 ? t.direct.calling : formattedTime}
        </p>
        {mediaError && (
          <p className="text-xs text-amber-300/90 max-w-[260px]">
            {t.direct.micPermissionHint}
          </p>
        )}
      </div>

      <div className="relative z-10 flex items-center gap-5">
        <button
          type="button"
          onClick={toggleMic}
          className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors ${
            micMuted ? "bg-white text-black" : "bg-white/20 hover:bg-white/30 text-white"
          }`}
          aria-label="Toggle microphone"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" y1="19" x2="12" y2="23" />
            {micMuted && <line x1="2" y1="2" x2="22" y2="22" />}
          </svg>
        </button>

        {mode === "video" && (
          <button
            type="button"
            onClick={toggleCam}
            className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors ${
              camOff ? "bg-white text-black" : "bg-white/20 hover:bg-white/30 text-white"
            }`}
            aria-label="Toggle camera"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="23 7 16 12 23 17 23 7" />
              <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
              {camOff && <line x1="2" y1="2" x2="22" y2="22" />}
            </svg>
          </button>
        )}

        <button
          type="button"
          onClick={() => onClose(elapsedSec)}
          className="w-16 h-16 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center shadow-lg active:scale-95 transition-all"
          aria-label={t.direct.endCall}
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08a.956.956 0 0 1-.29-.7c0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.71l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.1-.7-.28a11.27 11.27 0 0 0-2.67-1.85.996.996 0 0 1-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z" />
          </svg>
        </button>
      </div>
    </div>
  );
}
