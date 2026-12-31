"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "@/context/AppContext";
import { UserAvatar } from "@/components/common/UserAvatar";
import { CallOverlayModal } from "@/components/direct/CallOverlayModal";

interface IncomingCallData {
  callId: string;
  conversationId: string;
  fromUserId: string;
  mode: "audio" | "video";
  offer: RTCSessionDescriptionInit;
  iceCandidates?: RTCIceCandidateInit[];
  caller: {
    id: string;
    username: string;
    fullName: string;
    avatarUrl: string;
  };
}

export function IncomingCallManager() {
  const { user, locale, subscribeRealtimeCallSignal } = useApp();
  const [ringing, setRinging] = useState<IncomingCallData | null>(null);
  const [accepted, setAccepted] = useState<IncomingCallData | null>(null);
  const bufferedIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());

  useEffect(() => {
    if (!user) return;
    return subscribeRealtimeCallSignal((payload) => {
      const sigType = payload.signalType as string;
      const cid = String(payload.callId || "");
      if (sigType === "offer" && payload.sdp && payload.caller) {
        const caller = payload.caller as IncomingCallData["caller"];
        if (!bufferedIceRef.current.has(cid)) {
          bufferedIceRef.current.set(cid, []);
        }
        setRinging({
          callId: cid,
          conversationId: String(payload.conversationId),
          fromUserId: String(payload.fromUserId),
          mode: payload.mode === "video" ? "video" : "audio",
          offer: payload.sdp as RTCSessionDescriptionInit,
          caller,
        });
      } else if (sigType === "ice" && cid && payload.candidate) {
        // Buffer caller ICE candidates that arrive while the phone is still ringing
        const list = bufferedIceRef.current.get(cid) || [];
        list.push(payload.candidate as RTCIceCandidateInit);
        bufferedIceRef.current.set(cid, list);
      } else if (sigType === "hangup" || sigType === "reject") {
        bufferedIceRef.current.delete(cid);
        setRinging((cur) => (cur && cur.callId === cid ? null : cur));
      }
    });
  }, [user, subscribeRealtimeCallSignal]);

  const handleDecline = () => {
    if (!ringing) return;
    bufferedIceRef.current.delete(ringing.callId);
    void fetch("/api/calls/signal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        callId: ringing.callId,
        conversationId: ringing.conversationId,
        targetUserId: ringing.fromUserId,
        signalType: "reject",
        mode: ringing.mode,
      }),
    }).catch(() => { });
    setRinging(null);
  };

  if (accepted) {
    return (
      <CallOverlayModal
        open
        mode={accepted.mode}
        direction="incoming"
        callId={accepted.callId}
        conversationId={accepted.conversationId}
        peerUserId={accepted.fromUserId}
        incomingOffer={accepted.offer}
        initialIceCandidates={accepted.iceCandidates}
        peerName={accepted.caller.fullName || accepted.caller.username}
        peerUsername={accepted.caller.username}
        peerAvatar={accepted.caller.avatarUrl}
        onClose={() => {
          bufferedIceRef.current.delete(accepted.callId);
          setAccepted(null);
        }}
      />
    );
  }

  if (!ringing) return null;

  const banner = (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[110] w-[calc(100%-24px)] max-w-[380px] rounded-[18px] bg-[#161a20]/95 backdrop-blur-md border border-white/15 p-4 text-white shadow-2xl flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="rounded-full ring-2 ring-emerald-400 p-0.5 shrink-0">
          <UserAvatar
            src={ringing.caller.avatarUrl}
            alt={ringing.caller.username}
            size={44}
          />
        </div>
        <div className="min-w-0">
          <div className="text-[14px] font-bold truncate">
            {ringing.caller.fullName || ringing.caller.username}
          </div>
          <div className="text-[12px] text-white/75 truncate">
            {ringing.mode === "video"
              ? locale.startsWith("zh")
                ? "邀请你视频通话..."
                : "Incoming video call..."
              : locale.startsWith("zh")
                ? "邀请你语音通话..."
                : "Incoming audio call..."}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleDecline}
          className="h-[36px] px-3 rounded-full bg-[#ED4956] hover:bg-[#d93644] text-white text-[12px] font-semibold"
        >
          {locale.startsWith("zh") ? "拒绝" : "Decline"}
        </button>
        <button
          type="button"
          onClick={() => {
            const target = ringing;
            const buffered = bufferedIceRef.current.get(target.callId) || [];
            bufferedIceRef.current.delete(target.callId);
            setRinging(null);
            setAccepted({ ...target, iceCandidates: buffered });
          }}
          className="h-[36px] px-3.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-[12px] font-semibold"
        >
          {locale.startsWith("zh") ? "接听" : "Accept"}
        </button>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(banner, document.body) : banner;
}
