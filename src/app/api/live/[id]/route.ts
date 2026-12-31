import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { emitRealtimeEvent } from "@/lib/realtime";
import { readJsonBody, handlePrismaRouteError } from "@/lib/security";
import { getLiveRoomsMap, serializeLiveRoom } from "@/lib/live-store";

const actionSchema = z.object({
  action: z.enum([
    "join",
    "leave",
    "comment",
    "like",
    "rtc_offer",
    "rtc_answer",
    "rtc_ice",
    "host_no_camera",
  ]),
  text: z.string().max(300).optional(),
  targetUserId: z.string().max(120).optional(),
  sdp: z.unknown().optional(),
  candidate: z.unknown().optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const room = getLiveRoomsMap().get(id);
  if (!room) {
    return NextResponse.json({ error: "Live room not found" }, { status: 404 });
  }
  return NextResponse.json({ room: serializeLiveRoom(room) });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await context.params;
    const room = getLiveRoomsMap().get(id);
    if (!room || room.status !== "LIVE") {
      return NextResponse.json({ error: "Live stream has ended" }, { status: 404 });
    }

    const body = await readJsonBody(req);
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid action" },
        { status: 400 }
      );
    }

    const actor = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, avatarUrl: true },
    });
    if (!actor) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const { action, text, targetUserId, sdp, candidate } = parsed.data;
    const broadcastToAll = (payload: Record<string, unknown>) => {
      const recipients = new Set<string>([room.host.id, ...room.viewerIds]);
      for (const rid of recipients) {
        emitRealtimeEvent({
          type: "live_signal",
          recipientId: rid,
          payload: { roomId: room.id, ...payload },
        });
      }
    };

    if (action === "join") {
      if (userId !== room.host.id) {
        room.viewerIds.add(userId);
      }
      broadcastToAll({
        event: "viewer_join",
        viewerId: userId,
        username: actor.username,
        viewerCount: room.viewerIds.size,
      });
      return NextResponse.json({ room: serializeLiveRoom(room) });
    }

    if (action === "leave") {
      room.viewerIds.delete(userId);
      broadcastToAll({
        event: "viewer_leave",
        viewerId: userId,
        viewerCount: room.viewerIds.size,
      });
      return NextResponse.json({ ok: true, viewerCount: room.viewerIds.size });
    }

    if (action === "comment") {
      const trimmed = (text || "").trim();
      if (!trimmed) {
        return NextResponse.json({ error: "Empty comment" }, { status: 400 });
      }
      const comment = {
        id: `lc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        userId: actor.id,
        username: actor.username,
        avatarUrl: actor.avatarUrl,
        text: trimmed,
        createdAt: new Date().toISOString(),
      };
      room.comments.push(comment);
      if (room.comments.length > 100) room.comments.shift();
      broadcastToAll({ event: "comment", comment });
      return NextResponse.json({ comment });
    }

    if (action === "like") {
      room.likeCount += 1;
      broadcastToAll({
        event: "like",
        likeCount: room.likeCount,
        username: actor.username,
      });
      return NextResponse.json({ likeCount: room.likeCount });
    }

    // 1-to-N WebRTC signaling between host and a specific viewer
    if (
      action === "rtc_offer" ||
      action === "rtc_answer" ||
      action === "rtc_ice" ||
      action === "host_no_camera"
    ) {
      const destId = targetUserId || room.host.id;
      emitRealtimeEvent({
        type: "live_signal",
        recipientId: destId,
        payload: {
          roomId: room.id,
          event: action,
          fromUserId: userId,
          sdp: sdp ?? null,
          candidate: candidate ?? null,
        },
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to process live action");
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const room = getLiveRoomsMap().get(id);
  if (!room) {
    return NextResponse.json({ ok: true });
  }
  if (room.host.id !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  room.status = "ENDED";
  for (const vid of room.viewerIds) {
    emitRealtimeEvent({
      type: "live_signal",
      recipientId: vid,
      payload: { roomId: room.id, event: "ended" },
    });
  }
  return NextResponse.json({ ok: true });
}
