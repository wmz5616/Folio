"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "@/context/AppContext";
import { UserAvatar } from "@/components/common/UserAvatar";
import { CloseIcon, VerifiedBadgeIcon } from "@/components/icons/InstagramIcons";

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export interface LiveRoomSummary {
  id: string;
  host: {
    id: string;
    username: string;
    fullName: string;
    avatarUrl: string;
    isVerified: boolean;
  };
  title: string;
  audience: string;
  startedAt: string;
  viewerCount: number;
  likeCount: number;
  comments: Array<{
    id: string;
    userId: string;
    username: string;
    avatarUrl: string;
    text: string;
    createdAt: string;
  }>;
  status: "LIVE" | "ENDED";
}

interface LiveViewerModalProps {
  room: LiveRoomSummary | null;
  onClose: () => void;
}

export function LiveViewerModal({ room, onClose }: LiveViewerModalProps) {
  const { user, locale, subscribeRealtimeLiveSignal } = useApp();
  const [viewerCount, setViewerCount] = useState(room?.viewerCount ?? 0);
  const [likeCount, setLikeCount] = useState(room?.likeCount ?? 0);
  const [comments, setComments] = useState(room?.comments ?? []);
  const [draft, setDraft] = useState("");
  const [ended, setEnded] = useState(false);
  const [streamReady, setStreamReady] = useState(false);
  const [muted, setMuted] = useState(true);
  const [hostNoCamera, setHostNoCamera] = useState(false);
  const [hearts, setHearts] = useState<number[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);

  useEffect(() => {
    if (!room || !user) return;
    setViewerCount(room.viewerCount);
    setLikeCount(room.likeCount);
    setComments(room.comments || []);
    setEnded(false);
    setStreamReady(false);
    setHostNoCamera(false);
    setMuted(true);

    // Join room (triggers host to send WebRTC offer to this viewer)
    fetch(`/api/live/${encodeURIComponent(room.id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "join" }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.room) {
          setViewerCount(d.room.viewerCount);
          setLikeCount(d.room.likeCount);
          setComments(d.room.comments || []);
        }
      })
      .catch(() => {});

    const unsub = subscribeRealtimeLiveSignal(async (payload) => {
      if (payload.roomId !== room.id) return;
      const evt = payload.event as string;
      if (evt === "viewer_join" || evt === "viewer_leave") {
        if (typeof payload.viewerCount === "number") setViewerCount(payload.viewerCount);
      } else if (evt === "comment" && payload.comment) {
        const c = payload.comment as LiveRoomSummary["comments"][number];
        setComments((prev) => [...prev.slice(-50), c]);
      } else if (evt === "like") {
        if (typeof payload.likeCount === "number") setLikeCount(payload.likeCount);
        const hid = Date.now() + Math.random();
        setHearts((prev) => [...prev.slice(-10), hid]);
        setTimeout(() => setHearts((prev) => prev.filter((x) => x !== hid)), 1300);
      } else if (evt === "ended") {
        setEnded(true);
      } else if (evt === "host_no_camera") {
        setHostNoCamera(true);
      } else if (evt === "rtc_offer" && payload.sdp) {
        if (pcRef.current) {
          try {
            pcRef.current.close();
          } catch {
            // ignore
          }
        }
        const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
        pcRef.current = pc;
        pc.ontrack = (e) => {
          const stream = e.streams[0];
          if (stream && videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play().catch(() => {});
            setStreamReady(true);
          }
        };
        pc.onicecandidate = (e) => {
          if (e.candidate) {
            void fetch(`/api/live/${encodeURIComponent(room.id)}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "rtc_ice",
                targetUserId: room.host.id,
                candidate: e.candidate.toJSON(),
              }),
            }).catch(() => {});
          }
        };
        await pc.setRemoteDescription(
          new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit)
        );
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await fetch(`/api/live/${encodeURIComponent(room.id)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "rtc_answer",
            targetUserId: room.host.id,
            sdp: answer,
          }),
        }).catch(() => {});
      } else if (evt === "rtc_ice" && payload.candidate && pcRef.current) {
        await pcRef.current
          .addIceCandidate(new RTCIceCandidate(payload.candidate as RTCIceCandidateInit))
          .catch(() => {});
      }
    });

    return () => {
      unsub();
      if (pcRef.current) {
        try {
          pcRef.current.close();
        } catch {
          // ignore
        }
        pcRef.current = null;
      }
      void fetch(`/api/live/${encodeURIComponent(room.id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "leave" }),
      }).catch(() => {});
    };
  }, [room, user, subscribeRealtimeLiveSignal]);

  if (!room) return null;

  const sendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    await fetch(`/api/live/${encodeURIComponent(room.id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "comment", text }),
    }).catch(() => {});
  };

  const sendLike = () => {
    void fetch(`/api/live/${encodeURIComponent(room.id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "like" }),
    }).catch(() => {});
  };

  const viewer = (
    <div className="fixed inset-0 z-[100] bg-black/95 flex items-center justify-center select-none">
      <div className="relative w-full md:max-w-[430px] h-[100dvh] md:h-[92vh] md:max-h-[820px] md:rounded-2xl overflow-hidden bg-[#121214] flex flex-col justify-between text-white shadow-2xl">
        {/* Live Video Stream (starts muted to satisfy browser autoplay policy) */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={muted}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
            streamReady ? "opacity-100" : "opacity-0"
          }`}
        />
        {!streamReady && !ended && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gradient-to-b from-[#1a1026] to-[#0c1014] px-6 text-center">
            <div className="relative">
              <span className="absolute -inset-2 rounded-full border border-[#FF0169]/40 animate-ping" style={{ animationDuration: "2.4s" }} />
              <UserAvatar src={room.host.avatarUrl} alt={room.host.username} size={88} />
            </div>
            <div className="text-[16px] font-bold mt-1">{room.host.username}</div>
            <div className="text-[13px] text-white/75">
              {hostNoCamera
                ? locale.startsWith("zh")
                  ? "主播当前未开启摄像头画面，可继续发送弹幕互动"
                  : "Host camera is off · You can still chat below"
                : locale.startsWith("zh")
                ? "正在连接直播画面..."
                : "Connecting to live video..."}
            </div>
          </div>
        )}
        {streamReady && (
          <button
            type="button"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              if (videoRef.current) {
                videoRef.current.muted = next;
                videoRef.current.play().catch(() => {});
              }
            }}
            className="absolute top-16 right-3 z-30 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md text-[11px] font-semibold text-white border border-white/15"
          >
            {muted
              ? locale.startsWith("zh")
                ? "🔇 点击开启声音"
                : "🔇 Tap for sound"
              : locale.startsWith("zh")
              ? "🔊 声音已开启"
              : "🔊 Sound on"}
          </button>
        )}
        {ended && (
          <div className="absolute inset-0 z-30 bg-black/85 flex flex-col items-center justify-center gap-3">
            <div className="text-[18px] font-bold">
              {locale.startsWith("zh") ? "直播已结束" : "Live video ended"}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-full bg-white text-black text-[14px] font-semibold"
            >
              {locale.startsWith("zh") ? "返回" : "Close"}
            </button>
          </div>
        )}

        {/* Top Host Bar */}
        <div className="relative z-20 p-4 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent">
          <div className="flex items-center gap-2.5 min-w-0">
            <UserAvatar src={room.host.avatarUrl} alt={room.host.username} size={34} />
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[14px] font-bold truncate">
                <span className="truncate">{room.host.username}</span>
                {room.host.isVerified && <VerifiedBadgeIcon size={13} />}
              </div>
              {room.title && (
                <div className="text-[11px] text-white/80 truncate">{room.title}</div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2 py-0.5 rounded bg-[#FF0169] text-[11px] font-bold tracking-wider">
              LIVE
            </span>
            <span className="px-2 py-0.5 rounded bg-black/55 text-[11px] font-semibold">
              👁 {viewerCount}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-8 h-8 rounded-full bg-black/45 flex items-center justify-center"
            >
              <CloseIcon size={16} />
            </button>
          </div>
        </div>

        {/* Floating Hearts */}
        <div className="pointer-events-none absolute right-5 bottom-24 z-20 flex flex-col items-center">
          {hearts.map((h) => (
            <span key={h} className="text-[26px] animate-bounce">
              ❤️
            </span>
          ))}
        </div>

        {/* Bottom Comments + Composer */}
        <div className="relative z-20 p-4 space-y-3 bg-gradient-to-t from-black/85 via-black/45 to-transparent">
          <div className="max-h-[180px] overflow-y-auto space-y-2 pr-8">
            {comments.map((c) => (
              <div key={c.id} className="flex items-start gap-2 text-[13px] leading-[17px]">
                <span className="font-bold text-white/95 shrink-0">{c.username}</span>
                <span className="text-white/90 break-words">{c.text}</span>
              </div>
            ))}
          </div>

          <form onSubmit={sendComment} className="flex items-center gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={locale.startsWith("zh") ? "发送实时弹幕..." : "Add a comment..."}
              className="flex-1 h-[38px] px-4 rounded-full bg-white/15 border border-white/25 text-[13px] text-white placeholder:text-white/65 outline-none"
            />
            <button
              type="button"
              onClick={sendLike}
              className="h-[38px] px-3 rounded-full bg-white/15 hover:bg-white/25 text-[13px] font-semibold flex items-center gap-1 shrink-0"
            >
              ❤️ <span>{likeCount}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(viewer, document.body) : viewer;
}
