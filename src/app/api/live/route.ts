import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { readJsonBody, handlePrismaRouteError } from "@/lib/security";
import { getLiveRoomsMap, serializeLiveRoom, type LiveRoom } from "@/lib/live-store";

const createLiveSchema = z.object({
  title: z.string().max(120).optional().default(""),
  audience: z.enum(["public", "practice", "close_friends"]).optional().default("public"),
});

export async function GET() {
  const rooms = getLiveRoomsMap();
  const active = Array.from(rooms.values())
    .filter((r) => r.status === "LIVE" && r.audience !== "practice")
    .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())
    .map(serializeLiveRoom);
  return NextResponse.json({ rooms: active });
}

export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await readJsonBody(req).catch(() => ({}));
    const parsed = createLiveSchema.safeParse(body || {});
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid payload" },
        { status: 400 }
      );
    }

    const host = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        fullName: true,
        avatarUrl: true,
        isVerified: true,
      },
    });
    if (!host) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const rooms = getLiveRoomsMap();
    // End any previous active room owned by the same host
    for (const existing of rooms.values()) {
      if (existing.host.id === userId && existing.status === "LIVE") {
        existing.status = "ENDED";
      }
    }

    const roomId = `live-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const room: LiveRoom = {
      id: roomId,
      host,
      title: parsed.data.title.trim(),
      audience: parsed.data.audience,
      startedAt: new Date().toISOString(),
      viewerIds: new Set<string>(),
      comments: [],
      likeCount: 0,
      status: "LIVE",
    };
    rooms.set(roomId, room);

    return NextResponse.json({ room: serializeLiveRoom(room) }, { status: 201 });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to start live stream");
  }
}
