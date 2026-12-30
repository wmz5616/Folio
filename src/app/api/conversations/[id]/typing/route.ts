import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { emitRealtimeEvent } from "@/lib/realtime";
import { getBidirectionalBlockedIds, handlePrismaRouteError } from "@/lib/security";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: conversationId } = await context.params;
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const [participants, blockedSet] = await Promise.all([
      prisma.conversationParticipant.findMany({
        where: { conversationId },
        select: {
          userId: true,
          user: { select: { username: true } },
        },
      }),
      getBidirectionalBlockedIds(userId),
    ]);

    const me = participants.find((p) => p.userId === userId);
    if (!me) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    for (const p of participants) {
      if (p.userId !== userId && !blockedSet.has(p.userId)) {
        emitRealtimeEvent({
          type: "typing",
          recipientId: p.userId,
          payload: {
            conversationId,
            userId,
            username: me.user.username,
            ts: Date.now(),
          },
        });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to send typing indicator");
  }
}
