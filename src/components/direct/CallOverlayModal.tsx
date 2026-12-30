"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "@/context/AppContext";
import { UserAvatar } from "@/components/common/UserAvatar";
import { CloseIcon } from "@/components/icons/InstagramIcons";
import type { CallRecordStatus } from "@/lib/call-record";

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export interface CallOverlayModalProps {
  open: boolean;
  mode: "audio" | "video";
  direction?: "outgoing" | "incoming";
  callId?: string;
  conversationId?: string;
  peerUserId?: string;
  incomingOffer?: RTCSessionDescriptionInit | null;
  peerName: string;
  peerUsername: string;
  peerAvatar: string;
  /** Returns connectedDurationSec, endReason, and whether to skip logging (e.g. blocked before permission) */
  onClose: (
    connectedDurationSec: number,
    endReason: CallRecordStatus,
    skipRecord?: boolean
  ) => void;
}

export function CallOverlayModal({
  open,
  mode,
  direction = "outgoing",
  callId: propCallId,
  conversationId,
  peerUserId,
  incomingOffer,
  peerName,
  peerUsername,
  peerAvatar,
  onClose,
}: CallOverlayModalProps) {
  const { t, locale, subscribeRealtimeCallSignal } = useApp();
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(mode === "audio");
  const [callState, setCallState] = useState<
    | "requesting_permission"
    | "permission_denied"
    | "calling"
    | "connecting"
    | "connected"
    | "rejected"
    | "ended"
    | "failed"
  >("requesting_permission");
  const [permissionRetrySeed, setPermissionRetrySeed] = useState(0);
  const [connectedSec, setConnectedSec] = useState(0);
  const [permissionErrorType, setPermissionErrorType] = useState<"denied" | "not_found">("denied");

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const callIdRef = useRef<string>(
    propCallId || `call-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  );
  const connectedSecRef = useRef(0);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const endedRef = useRef(false);

  const sendSignal = async (
    signalType: "offer" | "answer" | "ice" | "reject" | "hangup",
    extra?: { sdp?: unknown; candidate?: unknown }
  ) => {
    if (!conversationId || !peerUserId) return;
    await fetch("/api/calls/signal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        callId: callIdRef.current,
        conversationId,
        targetUserId: peerUserId,
        signalType,
        mode,
        ...extra,
      }),
    }).catch(() => {});
  };

  const cleanupPeer = () => {
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((tr) => tr.stop());
      localStreamRef.current = null;
    }
  };

  // Timer ONLY ticks when WebRTC is genuinely connected
  useEffect(() => {
    if (!open || callState !== "connected") return;
    const timer = setInterval(() => {
      connectedSecRef.current += 1;
      setConnectedSec(connectedSecRef.current);
    }, 1000);
    return () => clearInterval(timer);
  }, [open, callState]);

  useEffect(() => {
    if (!open) return;
    endedRef.current = false;
    connectedSecRef.current = 0;
    pendingIceRef.current = [];
    callIdRef.current =
      propCallId || `call-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setMicMuted(false);
    setCamOff(mode === "audio");
    setConnectedSec(0);
    setCallState("requesting_permission");

    let cancelled = false;
    let noAnswerTimer: number | null = null;

    const startWebRTC = async () => {
      if (
        typeof RTCPeerConnection === "undefined" ||
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        const isLocalDev =
          typeof window !== "undefined" &&
          (window.location.hostname === "localhost" ||
            window.location.hostname === "127.0.0.1");
        if (!isLocalDev) {
          endedRef.current = true;
          onClose(0, "cancelled", true);
          return;
        }
      }

      let stream: MediaStream | null = null;
      const isLocalDev =
        typeof window !== "undefined" &&
        (window.location.hostname === "localhost" ||
          window.location.hostname === "127.0.0.1");
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: mode === "video",
        });
      } catch (err) {
        if (cancelled) return;
        const errName = err instanceof DOMException ? err.name : "";
        const isNoHardware =
          errName === "NotFoundError" || errName === "DevicesNotFoundError";
        // On local dev without physical mic/cam hardware, proceed directly into call UI for testing
        if (isLocalDev && isNoHardware) {
          stream = null;
        } else {
          // On production or explicit user denial of system permission prompt, exit cleanly without custom modal
          endedRef.current = true;
          cleanupPeer();
          onClose(0, "cancelled", true);
          return;
        }
      }

      if (cancelled) {
        stream?.getTracks().forEach((tr) => tr.stop());
        return;
      }

      setCallState(direction === "incoming" ? "connecting" : "calling");

      localStreamRef.current = stream;
      if (stream && localVideoRef.current && mode === "video") {
        localVideoRef.current.srcObject = stream;
        localVideoRef.current.play().catch(() => {});
      }

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      pcRef.current = pc;

      if (stream) {
        stream.getTracks().forEach((track) => pc.addTrack(track, stream!));
      }

      pc.ontrack = (evt) => {
        const remoteStream = evt.streams[0];
        if (!remoteStream) return;
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
          remoteVideoRef.current.play().catch(() => {});
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
          remoteAudioRef.current.play().catch(() => {});
        }
      };

      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          void sendSignal("ice", { candidate: evt.candidate.toJSON() });
        }
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === "connected") {
          setCallState("connected");
        } else if (st === "failed" || st === "disconnected") {
          if (!endedRef.current) {
            setCallState("failed");
          }
        }
      };

      if (direction === "outgoing") {
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: mode === "video",
        });
        await pc.setLocalDescription(offer);
        await sendSignal("offer", { sdp: offer });

        // 30s unanswered outgoing call timeout -> missed (only starts after real offer sent)
        noAnswerTimer = window.setTimeout(() => {
          if (!endedRef.current && connectedSecRef.current === 0) {
            endedRef.current = true;
            void sendSignal("hangup");
            cleanupPeer();
            onClose(0, "missed");
          }
        }, 30_000);
      } else if (direction === "incoming" && incomingOffer) {
        await pc.setRemoteDescription(new RTCSessionDescription(incomingOffer));
        for (const c of pendingIceRef.current) {
          await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        }
        pendingIceRef.current = [];
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await sendSignal("answer", { sdp: answer });
      }
    };

    void startWebRTC();

    const unsub = subscribeRealtimeCallSignal(async (payload) => {
      if (payload.callId !== callIdRef.current) return;
      const sigType = payload.signalType as string;
      const pc = pcRef.current;

      if (sigType === "answer" && pc && payload.sdp) {
        setCallState("connecting");
        await pc
          .setRemoteDescription(
            new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit)
          )
          .catch(() => {});
        for (const c of pendingIceRef.current) {
          await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        }
        pendingIceRef.current = [];
      } else if (sigType === "ice" && payload.candidate) {
        const cand = payload.candidate as RTCIceCandidateInit;
        if (pc && pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        } else {
          pendingIceRef.current.push(cand);
        }
      } else if (sigType === "reject") {
        endedRef.current = true;
        setCallState("rejected");
        cleanupPeer();
        setTimeout(() => onClose(0, "rejected"), 1200);
      } else if (sigType === "hangup") {
        endedRef.current = true;
        setCallState("ended");
        cleanupPeer();
        onClose(
          connectedSecRef.current,
          connectedSecRef.current > 0 ? "completed" : "missed"
        );
      }
    });

    return () => {
      cancelled = true;
      if (noAnswerTimer !== null) window.clearTimeout(noAnswerTimer);
      unsub();
      cleanupPeer();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, direction, propCallId, permissionRetrySeed]);

  if (!open) return null;

  const handleHangup = () => {
    endedRef.current = true;
    const blockedBeforeCall =
      callState === "requesting_permission" || callState === "permission_denied";
    if (!blockedBeforeCall) {
      void sendSignal("hangup");
    }
    cleanupPeer();
    const reason: CallRecordStatus =
      connectedSecRef.current > 0
        ? "completed"
        : callState === "failed"
        ? "failed"
        : direction === "outgoing"
        ? "cancelled"
        : "missed";
    onClose(connectedSecRef.current, reason, blockedBeforeCall);
  };

  const toggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((tr) => {
      tr.enabled = !next;
    });
  };

  const toggleCam = () => {
    if (mode !== "video") return;
    const next = !camOff;
    setCamOff(next);
    localStreamRef.current?.getVideoTracks().forEach((tr) => {
      tr.enabled = !next;
    });
  };

  const mins = Math.floor(connectedSec / 60);
  const secs = connectedSec % 60;
  const formattedTime = `${mins}:${secs < 10 ? "0" : ""}${secs}`;

  const isZh = locale.startsWith("zh");
  const statusText =
    callState === "requesting_permission"
      ? isZh
        ? mode === "video"
          ? "正在请求摄像头与麦克风权限..."
          : "正在请求麦克风权限..."
        : mode === "video"
        ? "Requesting camera & microphone..."
        : "Requesting microphone..."
      : callState === "connected"
      ? formattedTime
      : callState === "connecting"
      ? isZh
        ? "正在建立加密连接..."
        : "Connecting..."
      : callState === "rejected"
      ? isZh
        ? "对方已拒接"
        : "Call declined"
      : callState === "failed"
      ? isZh
        ? "连接中断或网络受限"
        : "Connection failed"
      : isZh
      ? "正在呼叫对方..."
      : "Calling...";

  const content = (
    <div className="fixed inset-0 z-[100] bg-[#0b0e14] flex flex-col items-center justify-between safe-pt safe-pb px-5 py-6 text-white select-none overflow-hidden">
      {/* Ambient Blurred Avatar Backdrop */}
      {peerAvatar && (
        <img
          src={peerAvatar}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover scale-125 blur-3xl opacity-30 pointer-events-none"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/45 to-black/80 pointer-events-none" />

      {/* Remote Audio element (for audio-only calls) */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Remote Fullscreen Video (when video call connected) */}
      {mode === "video" && (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
            callState === "connected" ? "opacity-100" : "opacity-0"
          }`}
        />
      )}

      {/* Local PiP Camera Preview */}
      {mode === "video" &&
        !camOff &&
        callState !== "permission_denied" &&
        callState !== "requesting_permission" && (
          <video
            ref={localVideoRef}
            muted
            playsInline
            autoPlay
            className={`object-cover transition-all ${
              callState === "connected"
                ? "absolute top-20 right-4 w-[108px] h-[160px] rounded-2xl border border-white/25 shadow-2xl z-20"
                : "absolute inset-0 w-full h-full opacity-35 pointer-events-none"
            }`}
          />
        )}

      {/* Top Bar */}
      <div className="relative z-20 flex items-center justify-between w-full max-w-[440px] pt-1">
        <span className="w-9 h-9 shrink-0" />
        <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-[12px] font-semibold tracking-wide text-white/95">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="opacity-80">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <span>{mode === "video" ? t.direct.videoCall : t.direct.audioCall}</span>
        </div>
        <button
          type="button"
          onClick={handleHangup}
          aria-label={t.feed.cancel}
          className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 flex items-center justify-center active:scale-95 transition-all"
        >
          <CloseIcon size={16} />
        </button>
      </div>

      {/* Center Content: Permission Gate Card OR Peer Identity */}
      {callState === "permission_denied" ? (
        <div className="relative z-20 w-full max-w-[330px] rounded-[24px] bg-[#161a22]/90 backdrop-blur-xl border border-white/15 px-6 py-7 text-center shadow-2xl space-y-4">
          <div className="w-16 h-16 mx-auto rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-white">
            {mode === "video" ? (
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="23 7 16 12 23 17 23 7" />
                <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
              </svg>
            ) : (
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="23" />
                <line x1="8" y1="23" x2="16" y2="23" />
              </svg>
            )}
          </div>
          <div className="space-y-1.5">
            <h3 className="text-[17px] font-bold text-white">
              {permissionErrorType === "not_found"
                ? isZh
                  ? mode === "video"
                    ? "未检测到摄像头或麦克风"
                    : "未检测到麦克风设备"
                  : mode === "video"
                  ? "Camera or microphone not found"
                  : "Microphone not found"
                : isZh
                ? mode === "video"
                  ? "需要摄像头和麦克风权限"
                  : "需要麦克风权限"
                : mode === "video"
                ? "Camera & Microphone Required"
                : "Microphone Permission Required"}
            </h3>
            <p className="text-[13px] leading-[19px] text-white/70">
              {permissionErrorType === "not_found"
                ? isZh
                  ? "请连接可用的音频或视频设备后重试，获得设备授权后方可发起通话。"
                  : "Please connect a working audio/video device to place a call."
                : isZh
                ? mode === "video"
                  ? "发起视频通话前请在浏览器中允许访问摄像头与麦克风。"
                  : "发起语音通话前请在浏览器中允许访问麦克风。"
                : mode === "video"
                ? "Allow camera and microphone access in your browser before starting a video call."
                : "Allow microphone access in your browser before starting an audio call."}
            </p>
          </div>
          <div className="pt-1 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => setPermissionRetrySeed((n) => n + 1)}
              className="w-full h-[44px] rounded-[12px] bg-[#0095f6] hover:bg-[#1877f2] text-white text-[14px] font-semibold active:scale-[0.98] transition-all"
            >
              {isZh ? "重新授权" : "Allow Access"}
            </button>
            <button
              type="button"
              onClick={handleHangup}
              className="w-full h-[42px] rounded-[12px] bg-white/10 hover:bg-white/15 text-white/90 text-[14px] font-semibold active:scale-[0.98] transition-all"
            >
              {t.feed.cancel}
            </button>
          </div>
        </div>
      ) : !(mode === "video" && callState === "connected") ? (
        <div className="relative z-20 flex flex-col items-center gap-3.5 text-center -mt-6">
          <div className="relative flex items-center justify-center">
            {(callState === "calling" || callState === "connecting") && (
              <>
                <span className="absolute w-[144px] h-[144px] rounded-full border border-white/25 animate-ping" style={{ animationDuration: "2.2s" }} />
                <span className="absolute w-[132px] h-[132px] rounded-full bg-white/5" />
              </>
            )}
            <div className="relative rounded-full p-1 ring-2 ring-white/30 shadow-2xl">
              <UserAvatar src={peerAvatar} alt={peerUsername} size={112} />
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-[24px] font-bold tracking-tight leading-tight">
              {peerName || peerUsername}
            </div>
            {peerName && peerName !== peerUsername && (
              <div className="text-[13px] text-white/55">@{peerUsername}</div>
            )}
          </div>
          <div className="px-3.5 py-1 rounded-full bg-white/10 backdrop-blur-md text-[13px] text-white/90 font-medium tabular-nums">
            {statusText}
          </div>
        </div>
      ) : (
        <div className="relative z-20 px-3.5 py-1.5 rounded-full bg-black/50 backdrop-blur-md border border-white/15 text-[13px] font-semibold tabular-nums">
          {peerName || peerUsername} · {formattedTime}
        </div>
      )}

      {/* Bottom Native-Style Call Controls */}
      {callState !== "permission_denied" ? (
        <div
          className={`relative z-20 w-full pb-5 flex items-center ${
            mode === "video"
              ? "max-w-[300px] justify-between"
              : "max-w-[216px] justify-between"
          }`}
        >
          <button
            type="button"
            onClick={toggleMic}
            disabled={callState === "requesting_permission"}
            className="flex flex-col items-center gap-2 disabled:opacity-40"
            aria-label="Toggle microphone"
          >
            <span
              className={`w-[60px] h-[60px] rounded-full flex items-center justify-center backdrop-blur-xl border border-white/15 transition-all active:scale-95 ${
                micMuted
                  ? "bg-white text-black border-white"
                  : "bg-white/16 text-white hover:bg-white/24"
              }`}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                {micMuted ? (
                  <>
                    <line x1="1" y1="1" x2="23" y2="23" />
                    <path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6" />
                    <path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23" />
                    <line x1="12" y1="19" x2="12" y2="23" />
                    <line x1="8" y1="23" x2="16" y2="23" />
                  </>
                ) : (
                  <>
                    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" y1="19" x2="12" y2="23" />
                    <line x1="8" y1="23" x2="16" y2="23" />
                  </>
                )}
              </svg>
            </span>
            <span className="text-[12px] text-white/85 font-medium">
              {micMuted ? (isZh ? "已静音" : "Muted") : isZh ? "静音" : "Mute"}
            </span>
          </button>

          {mode === "video" && (
            <button
              type="button"
              onClick={toggleCam}
              disabled={callState === "requesting_permission"}
              className="flex flex-col items-center gap-2 disabled:opacity-40"
              aria-label="Toggle camera"
            >
              <span
                className={`w-[60px] h-[60px] rounded-full flex items-center justify-center backdrop-blur-xl border border-white/15 transition-all active:scale-95 ${
                  camOff
                    ? "bg-white text-black border-white"
                    : "bg-white/16 text-white hover:bg-white/24"
                }`}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="23 7 16 12 23 17 23 7" />
                  <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                  {camOff && <line x1="1" y1="1" x2="23" y2="23" />}
                </svg>
              </span>
              <span className="text-[12px] text-white/85 font-medium">
                {camOff ? (isZh ? "已关闭" : "Off") : isZh ? "摄像头" : "Camera"}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleHangup}
            className="flex flex-col items-center gap-2"
            aria-label={t.direct.endCall}
          >
            <span className="w-[60px] h-[60px] rounded-full bg-[#FF3B30] hover:bg-[#e6342a] text-white flex items-center justify-center shadow-[0_8px_24px_rgba(255,59,48,0.4)] active:scale-95 transition-all">
              <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91" />
                <line x1="23" y1="1" x2="1" y2="23" />
              </svg>
            </span>
            <span className="text-[12px] text-white/85 font-medium">
              {isZh ? "挂断" : "End"}
            </span>
          </button>
        </div>
      ) : (
        <div className="h-6" />
      )}
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
