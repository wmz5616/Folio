"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "@/context/AppContext";
import { UserAvatar } from "@/components/common/UserAvatar";
import { CloseIcon } from "@/components/icons/InstagramIcons";
import type { CallRecordStatus } from "@/lib/call-record";

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.cloudflare.com:3478" },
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
  initialIceCandidates?: RTCIceCandidateInit[];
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
  initialIceCandidates,
  peerName,
  peerUsername,
  peerAvatar,
  onClose,
}: CallOverlayModalProps) {
  const { user, t, locale, subscribeRealtimeCallSignal } = useApp();
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(mode === "audio");
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [swapped, setSwapped] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [hasLocalVideo, setHasLocalVideo] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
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

  const mainVideoRef = useRef<HTMLVideoElement | null>(null);
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const callIdRef = useRef<string>(
    propCallId || `call-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  );
  const connectedSecRef = useRef(0);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const localIceRef = useRef<RTCIceCandidateInit[]>([]);
  const iceRestartedRef = useRef(false);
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
    remoteStreamRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setHasLocalVideo(false);
    setHasRemoteVideo(false);
  };

  // Bind remote audio track reliably whenever remoteStream updates
  useEffect(() => {
    const audioEl = remoteAudioRef.current;
    if (!audioEl) return;
    if (remoteStream) {
      if (audioEl.srcObject !== remoteStream) {
        audioEl.srcObject = remoteStream;
      }
      audioEl.play().catch(() => {});
    } else {
      audioEl.srcObject = null;
    }
  }, [remoteStream, open]);

  // Bind main & PiP video elements reactively so late-mounted refs never render black
  useEffect(() => {
    if (!open || mode !== "video") return;
    const isConnected = callState === "connected";
    const mainTargetStream = isConnected
      ? swapped
        ? localStream
        : remoteStream
      : localStream;
    const pipTargetStream = isConnected
      ? swapped
        ? remoteStream
        : localStream
      : null;

    const mainEl = mainVideoRef.current;
    if (mainEl) {
      if (mainTargetStream) {
        if (mainEl.srcObject !== mainTargetStream) {
          mainEl.srcObject = mainTargetStream;
        }
        mainEl.muted = mainTargetStream === localStream;
        mainEl.play().catch(() => {});
      } else {
        mainEl.srcObject = null;
      }
    }

    const pipEl = pipVideoRef.current;
    if (pipEl) {
      if (pipTargetStream) {
        if (pipEl.srcObject !== pipTargetStream) {
          pipEl.srcObject = pipTargetStream;
        }
        pipEl.muted = true; // Audio is already played by remoteAudioRef
        pipEl.play().catch(() => {});
      } else {
        pipEl.srcObject = null;
      }
    }
  }, [open, mode, callState, swapped, localStream, remoteStream, camOff, hasLocalVideo, hasRemoteVideo]);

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
    pendingIceRef.current = [...(initialIceCandidates || [])];
    localIceRef.current = [];
    iceRestartedRef.current = false;
    callIdRef.current =
      propCallId || `call-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setMicMuted(false);
    setCamOff(mode === "audio");
    setFacingMode("user");
    setSwapped(false);
    setControlsVisible(true);
    setLocalStream(null);
    setRemoteStream(null);
    setHasLocalVideo(false);
    setHasRemoteVideo(false);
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
          video: mode === "video" ? { facingMode: "user" } : false,
        });
      } catch (err) {
        if (cancelled) return;
        const errName = err instanceof DOMException ? err.name : "";
        const isNoHardware =
          errName === "NotFoundError" || errName === "DevicesNotFoundError";
        // If video camera is missing (e.g. desktop without webcam), try audio-only fallback first
        if (mode === "video" && isNoHardware) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: true,
              video: false,
            });
          } catch {
            if (isLocalDev) {
              stream = null;
            } else {
              endedRef.current = true;
              cleanupPeer();
              onClose(0, "cancelled", true);
              return;
            }
          }
        } else if (isLocalDev && isNoHardware) {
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

      localStreamRef.current = stream;
      const localVideoTracks = stream?.getVideoTracks() || [];
      setHasLocalVideo(localVideoTracks.length > 0);
      if (mode === "video" && localVideoTracks.length === 0) {
        setCamOff(true);
      }
      setLocalStream(stream);
      setCallState(direction === "incoming" ? "connecting" : "calling");

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      pcRef.current = pc;

      if (stream) {
        stream.getTracks().forEach((track) => pc.addTrack(track, stream!));
      }

      const syncRemoteVideoFlag = (rs: MediaStream) => {
        const liveVideo = rs
          .getVideoTracks()
          .some((tr) => tr.readyState === "live" && tr.enabled && !tr.muted);
        setHasRemoteVideo(liveVideo);
      };

      pc.ontrack = (evt) => {
        let rs = evt.streams[0] || remoteStreamRef.current;
        if (!rs) {
          rs = new MediaStream();
        }
        if (!rs.getTracks().some((t) => t.id === evt.track.id)) {
          rs.addTrack(evt.track);
        }
        remoteStreamRef.current = rs;
        setRemoteStream(rs);

        if (evt.track.kind === "video") {
          syncRemoteVideoFlag(rs);
          evt.track.onunmute = () => syncRemoteVideoFlag(rs!);
          evt.track.onmute = () => syncRemoteVideoFlag(rs!);
          evt.track.onended = () => syncRemoteVideoFlag(rs!);
        }
      };

      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          const json = evt.candidate.toJSON();
          localIceRef.current.push(json);
          void sendSignal("ice", { candidate: json });
        }
      };

      const markConnected = () => {
        if (!endedRef.current) {
          setCallState("connected");
        }
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === "connected") {
          markConnected();
        } else if (st === "failed") {
          if (!endedRef.current) {
            setCallState("failed");
          }
        }
      };

      pc.oniceconnectionstatechange = () => {
        const iceSt = pc.iceConnectionState;
        if (iceSt === "connected" || iceSt === "completed") {
          markConnected();
        } else if (iceSt === "failed" && !endedRef.current) {
          if (!iceRestartedRef.current) {
            iceRestartedRef.current = true;
            try {
              pc.restartIce();
            } catch {
              setCallState("failed");
            }
          } else {
            setCallState("failed");
          }
        }
      };

      if (direction === "outgoing") {
        // Keepalive data channel guarantees ICE + DTLS negotiation completes even without physical mic/cam hardware
        try {
          pc.createDataChannel("call-keepalive");
        } catch {
          // non-fatal
        }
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
        // Replay caller's gathered local ICE candidates so late-answering callee never misses them
        if (localIceRef.current.length > 0) {
          for (const localCand of localIceRef.current) {
            void sendSignal("ice", { candidate: localCand });
          }
        }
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
    if (mode !== "video" || !hasLocalVideo) return;
    const next = !camOff;
    setCamOff(next);
    localStreamRef.current?.getVideoTracks().forEach((tr) => {
      tr.enabled = !next;
    });
  };

  const flipCamera = async () => {
    if (mode !== "video" || !hasLocalVideo || camOff) return;
    const nextFacing: "user" | "environment" =
      facingMode === "user" ? "environment" : "user";
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing } },
        audio: false,
      });
      const newVideoTrack = nextStream.getVideoTracks()[0];
      if (!newVideoTrack) return;

      const curStream = localStreamRef.current;
      if (curStream) {
        curStream.getVideoTracks().forEach((oldTrack) => {
          oldTrack.stop();
          curStream.removeTrack(oldTrack);
        });
        curStream.addTrack(newVideoTrack);
        // Trigger React stream sync with a fresh MediaStream wrapper sharing tracks
        const updated = new MediaStream(curStream.getTracks());
        localStreamRef.current = updated;
        setLocalStream(updated);
      }

      const pc = pcRef.current;
      if (pc) {
        const sender = pc
          .getSenders()
          .find((s) => s.track && s.track.kind === "video");
        if (sender) {
          await sender.replaceTrack(newVideoTrack);
        }
      }
      setFacingMode(nextFacing);
    } catch {
      // Device may only have a single camera
    }
  };

  const mins = Math.floor(connectedSec / 60);
  const secs = connectedSec % 60;
  const formattedTime = `${mins < 10 ? "0" : ""}${mins}:${secs < 10 ? "0" : ""}${secs}`;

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
      ? "等待对方接受邀请..."
      : "Calling...";

  const isVideoConnected = mode === "video" && callState === "connected";
  const localVideoActive = mode === "video" && hasLocalVideo && !camOff;
  const remoteVideoActive = mode === "video" && hasRemoteVideo;

  const mainShowsLocal = isVideoConnected ? swapped : true;
  const mainHasVideo = isVideoConnected
    ? swapped
      ? localVideoActive
      : remoteVideoActive
    : localVideoActive;
  const pipShowsLocal = !swapped;
  const pipHasVideo = pipShowsLocal ? localVideoActive : remoteVideoActive;

  const mainMirror = mainShowsLocal && facingMode === "user";
  const pipMirror = pipShowsLocal && facingMode === "user";
  const selfAvatar = user?.avatarUrl || "";
  const selfName = user?.fullName || user?.username || (isZh ? "我" : "Me");

  const content = (
    <div
      className="fixed inset-0 z-[100] bg-[#111318] flex flex-col items-center justify-between text-white select-none overflow-hidden"
      onClick={() => {
        if (isVideoConnected) {
          setControlsVisible((v) => !v);
        }
      }}
    >
      {/* Ambient Blurred Avatar Backdrop (visible when no full-screen video is active) */}
      {(!mainHasVideo || !isVideoConnected) && Boolean(peerAvatar && peerAvatar.trim()) && (
        <img
          src={peerAvatar}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover scale-125 blur-3xl opacity-30 pointer-events-none"
        />
      )}
      {(!mainHasVideo || !isVideoConnected) && (
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/45 to-black/85 pointer-events-none" />
      )}

      {/* Remote Audio element (always active for both audio and video calls) */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Main Fullscreen Video Layer */}
      {mode === "video" && (
        <video
          ref={mainVideoRef}
          autoPlay
          playsInline
          muted={mainShowsLocal}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
            mainHasVideo
              ? isVideoConnected
                ? "opacity-100"
                : "opacity-55"
              : "opacity-0 pointer-events-none"
          } ${mainMirror ? "-scale-x-100" : ""}`}
        />
      )}

      {/* Top & Bottom Scrims for WeChat-style readability over bright video */}
      {isVideoConnected && (
        <>
          <div
            className={`absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/65 via-black/25 to-transparent pointer-events-none z-10 transition-opacity duration-200 ${
              controlsVisible ? "opacity-100" : "opacity-0"
            }`}
          />
          <div
            className={`absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-black/80 via-black/40 to-transparent pointer-events-none z-10 transition-opacity duration-200 ${
              controlsVisible ? "opacity-100" : "opacity-0"
            }`}
          />
        </>
      )}

      {/* WeChat-style Floating Top-Right PiP Window (tap to swap big/small view) */}
      {isVideoConnected && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setSwapped((s) => !s);
          }}
          aria-label={isZh ? "切换大小画面" : "Swap video view"}
          className="absolute right-3.5 sm:right-5 z-30 w-[104px] h-[156px] sm:w-[126px] sm:h-[188px] rounded-[14px] overflow-hidden bg-[#1a1d24] border border-white/25 shadow-[0_12px_32px_rgba(0,0,0,0.55)] active:scale-[0.97] transition-transform"
          style={{ top: "calc(62px + env(safe-area-inset-top, 0px))" }}
        >
          <video
            ref={pipVideoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${
              pipHasVideo ? "opacity-100" : "opacity-0"
            } ${pipMirror ? "-scale-x-100" : ""}`}
          />
          {!pipHasVideo && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-[#1b1f27] px-2 text-center">
              <UserAvatar
                src={pipShowsLocal ? selfAvatar : peerAvatar}
                alt={pipShowsLocal ? selfName : peerUsername}
                size={44}
              />
              <span className="text-[11px] text-white/65 leading-tight">
                {pipShowsLocal
                  ? isZh
                    ? "镜头已关"
                    : "Cam off"
                  : isZh
                  ? "未开镜头"
                  : "No video"}
              </span>
            </div>
          )}
        </button>
      )}

      {/* Top Bar (WeChat style: clean timer centered at top, no mid-screen pill) */}
      <div
        className={`relative z-20 flex items-center justify-between w-full max-w-[520px] px-4 transition-opacity duration-200 ${
          isVideoConnected && !controlsVisible
            ? "opacity-0 pointer-events-none"
            : "opacity-100"
        }`}
        style={{ paddingTop: "calc(16px + env(safe-area-inset-top, 0px))" }}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="w-9 h-9 shrink-0" />
        <div className="flex flex-col items-center">
          {isVideoConnected ? (
            <span className="text-[16px] font-medium tracking-wide text-white tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.7)]">
              {formattedTime}
            </span>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-[12px] font-medium text-white/95">
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="opacity-80"
              >
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span>{mode === "video" ? t.direct.videoCall : t.direct.audioCall}</span>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={handleHangup}
          aria-label={t.feed.cancel}
          className="w-9 h-9 rounded-full bg-black/30 hover:bg-black/45 backdrop-blur-md border border-white/15 flex items-center justify-center active:scale-95 transition-all"
        >
          <CloseIcon size={16} />
        </button>
      </div>

      {/* Center Content: only shown when NOT displaying active fullscreen video */}
      {callState === "permission_denied" ? (
        <div
          className="relative z-20 w-full max-w-[330px] rounded-[24px] bg-[#161a22]/90 backdrop-blur-xl border border-white/15 px-6 py-7 text-center shadow-2xl space-y-4"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="space-y-1.5">
            <h3 className="text-[17px] font-bold text-white">
              {permissionErrorType === "not_found"
                ? isZh
                  ? "未检测到可用设备"
                  : "No media device found"
                : isZh
                ? "需要设备权限"
                : "Permission Required"}
            </h3>
          </div>
          <div className="pt-1 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => setPermissionRetrySeed((n) => n + 1)}
              className="w-full h-[44px] rounded-[12px] bg-[#0095f6] text-white text-[14px] font-semibold"
            >
              {isZh ? "重新授权" : "Allow Access"}
            </button>
            <button
              type="button"
              onClick={handleHangup}
              className="w-full h-[42px] rounded-[12px] bg-white/10 text-white/90 text-[14px] font-semibold"
            >
              {t.feed.cancel}
            </button>
          </div>
        </div>
      ) : !isVideoConnected ? (
        <div className="relative z-20 flex flex-col items-center gap-3.5 text-center -mt-6 px-4">
          <div className="relative flex items-center justify-center">
            {(callState === "calling" || callState === "connecting") && (
              <>
                <span
                  className="absolute w-[140px] h-[140px] rounded-full border border-white/25 animate-ping"
                  style={{ animationDuration: "2.2s" }}
                />
                <span className="absolute w-[126px] h-[126px] rounded-full bg-white/5" />
              </>
            )}
            <div className="relative rounded-full p-1 ring-2 ring-white/30 shadow-2xl">
              <UserAvatar src={peerAvatar} alt={peerUsername} size={108} />
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-[24px] font-bold tracking-tight leading-tight drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)]">
              {peerName || peerUsername}
            </div>
            {peerName && peerName !== peerUsername && (
              <div className="text-[13px] text-white/65">@{peerUsername}</div>
            )}
          </div>
          <div className="px-3.5 py-1 rounded-full bg-black/30 backdrop-blur-md text-[13px] text-white/90 font-medium tabular-nums">
            {statusText}
          </div>
        </div>
      ) : !mainHasVideo ? (
        /* Connected video call, but the main view side has no active camera -> clean avatar placeholder */
        <div className="relative z-20 flex flex-col items-center gap-3 text-center px-4 pointer-events-none">
          <div className="rounded-full p-1 ring-2 ring-white/20 shadow-2xl">
            <UserAvatar
              src={mainShowsLocal ? selfAvatar : peerAvatar}
              alt={mainShowsLocal ? selfName : peerUsername}
              size={96}
            />
          </div>
          <div className="text-[20px] font-semibold text-white">
            {mainShowsLocal ? selfName : peerName || peerUsername}
          </div>
          <div className="text-[13px] text-white/65">
            {mainShowsLocal
              ? isZh
                ? "摄像头已关闭"
                : "Camera is off"
              : isZh
              ? "对方未开启摄像头"
              : "Camera is off"}
          </div>
        </div>
      ) : (
        <div className="flex-1 pointer-events-none" />
      )}

      {/* Bottom WeChat-Style Call Controls */}
      {callState !== "permission_denied" ? (
        <div
          className={`relative z-20 w-full flex flex-col items-center px-6 transition-opacity duration-200 ${
            isVideoConnected && !controlsVisible
              ? "opacity-0 pointer-events-none"
              : "opacity-100"
          }`}
          style={{ paddingBottom: "calc(28px + env(safe-area-inset-bottom, 0px))" }}
          onClick={(e) => e.stopPropagation()}
        >
          {mode === "video" ? (
            <div className="w-full max-w-[320px] flex flex-col items-center gap-6">
              {/* Row 1: Mute · Flip Camera · Camera On/Off */}
              <div className="w-full flex items-center justify-between">
                <button
                  type="button"
                  onClick={toggleMic}
                  disabled={callState === "requesting_permission"}
                  className="flex flex-col items-center gap-2 disabled:opacity-40"
                  aria-label="Toggle microphone"
                >
                  <span
                    className={`w-[58px] h-[58px] rounded-full flex items-center justify-center backdrop-blur-xl transition-all active:scale-95 ${
                      micMuted
                        ? "bg-white text-black"
                        : "bg-white/20 text-white hover:bg-white/28"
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
                  <span className="text-[12px] text-white/90 font-normal drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]">
                    {micMuted ? (isZh ? "已静音" : "Muted") : isZh ? "静音" : "Mute"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void flipCamera()}
                  disabled={callState === "requesting_permission" || !hasLocalVideo || camOff}
                  className="flex flex-col items-center gap-2 disabled:opacity-40"
                  aria-label={isZh ? "翻转镜头" : "Flip camera"}
                >
                  <span className="w-[58px] h-[58px] rounded-full flex items-center justify-center backdrop-blur-xl bg-white/20 text-white hover:bg-white/28 transition-all active:scale-95">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 7h-3.2l-1.5-2h-6.6l-1.5 2H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2Z" />
                      <path d="M15.2 12.2A3.4 3.4 0 0 0 9.1 11" />
                      <polyline points="15.8 9.6 15.5 12.5 12.6 12.2" />
                      <path d="M8.8 14.8a3.4 3.4 0 0 0 6.1 1.2" />
                      <polyline points="8.2 17.4 8.5 14.5 11.4 14.8" />
                    </svg>
                  </span>
                  <span className="text-[12px] text-white/90 font-normal drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]">
                    {isZh ? "翻转" : "Flip"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={toggleCam}
                  disabled={callState === "requesting_permission" || !hasLocalVideo}
                  className="flex flex-col items-center gap-2 disabled:opacity-40"
                  aria-label="Toggle camera"
                >
                  <span
                    className={`w-[58px] h-[58px] rounded-full flex items-center justify-center backdrop-blur-xl transition-all active:scale-95 ${
                      camOff
                        ? "bg-white text-black"
                        : "bg-white/20 text-white hover:bg-white/28"
                    }`}
                  >
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="23 7 16 12 23 17 23 7" />
                      <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                      {camOff && <line x1="1" y1="1" x2="23" y2="23" />}
                    </svg>
                  </span>
                  <span className="text-[12px] text-white/90 font-normal drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]">
                    {camOff ? (isZh ? "摄像头已关" : "Cam off") : isZh ? "摄像头" : "Camera"}
                  </span>
                </button>
              </div>

              {/* Row 2: Centered WeChat Red Hangup Button */}
              <button
                type="button"
                onClick={handleHangup}
                className="flex flex-col items-center gap-2"
                aria-label={t.direct.endCall}
              >
                <span className="w-[64px] h-[64px] rounded-full bg-[#FA5151] hover:bg-[#e84545] text-white flex items-center justify-center shadow-[0_8px_24px_rgba(250,81,81,0.45)] active:scale-95 transition-all">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91" />
                    <line x1="23" y1="1" x2="1" y2="23" />
                  </svg>
                </span>
              </button>
            </div>
          ) : (
            /* Audio-only Call Controls */
            <div className="w-full max-w-[228px] flex items-center justify-between">
              <button
                type="button"
                onClick={toggleMic}
                disabled={callState === "requesting_permission"}
                className="flex flex-col items-center gap-2 disabled:opacity-40"
                aria-label="Toggle microphone"
              >
                <span
                  className={`w-[60px] h-[60px] rounded-full flex items-center justify-center backdrop-blur-xl transition-all active:scale-95 ${
                    micMuted
                      ? "bg-white text-black"
                      : "bg-white/20 text-white hover:bg-white/28"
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
                <span className="text-[12px] text-white/90 font-normal">
                  {micMuted ? (isZh ? "已静音" : "Muted") : isZh ? "静音" : "Mute"}
                </span>
              </button>

              <button
                type="button"
                onClick={handleHangup}
                className="flex flex-col items-center gap-2"
                aria-label={t.direct.endCall}
              >
                <span className="w-[60px] h-[60px] rounded-full bg-[#FA5151] hover:bg-[#e84545] text-white flex items-center justify-center shadow-[0_8px_24px_rgba(250,81,81,0.45)] active:scale-95 transition-all">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91" />
                    <line x1="23" y1="1" x2="1" y2="23" />
                  </svg>
                </span>
                <span className="text-[12px] text-white/90 font-normal">
                  {isZh ? "挂断" : "End"}
                </span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="h-6" />
      )}
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
