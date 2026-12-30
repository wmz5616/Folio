import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { emitRealtimeEvent } from "@/lib/realtime";
import { readJsonBody, handlePrismaRouteError } from "@/lib/security";

const signalSchema = z.object({
  callId: z.string().min(1).max(120),
  conversationId: z.string().min(1).max(120),
  targetUserId: z.string().min(1).max(120),
  signalType: z.enum(["offer", "answer", "ice", "reject", "hangup"]),
  mode: z.enum(["audio", "video"]).optional().default("audio"),
  sdp: z.unknown().optional(),
  candidate: z.unknown().optional(),
});

export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await readJsonBody(req);
    const parsed = signalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid call signal" },
        { status: 400 }
      );
    }

    const { callId, conversationId, targetUserId, signalType, mode, sdp, candidate } =
      parsed.data;

    // Verify caller & target are participants of this conversation
    const participants = await prisma.conversationParticipant.findMany({
      where: {
        conversationId,
        userId: { in: [userId, targetUserId] },
      },
      select: { userId: true },
    });
    const participantSet = new Set(participants.map((p) => p.userId));
    if (!participantSet.has(userId) || !participantSet.has(targetUserId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const caller = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, fullName: true, avatarUrl: true },
    });

    emitRealtimeEvent({
      type: "call_signal",
      recipientId: targetUserId,
      payload: {
        callId,
        conversationId,
        fromUserId: userId,
        caller,
        signalType,
        mode,
        sdp: sdp ?? null,
        candidate: candidate ?? null,
        ts: Date.now(),
      },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to relay call signal");
  }
}
