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
    const { id: messageId } = await context.params;
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const [msg, blockedSet] = await Promise.all([
      prisma.message.findUnique({
        where: { id: messageId },
        include: {
          conversation: { include: { participants: true } },
        },
      }),
      getBidirectionalBlockedIds(userId),
    ]);
    if (!msg) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    const isMember = msg.conversation.participants.some((p) => p.userId === userId);
    if (!isMember) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const otherParticipants = msg.conversation.participants.filter((p) => p.userId !== userId);
    if (
      blockedSet.has(msg.senderId) ||
      (!msg.conversation.isGroup && otherParticipants.some((p) => blockedSet.has(p.userId)))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const updated = await prisma.message.update({
      where: { id: messageId },
      data: { isLiked: !msg.isLiked },
    });

    for (const p of msg.conversation.participants) {
      if (p.userId !== userId && !blockedSet.has(p.userId)) {
        emitRealtimeEvent({
          type: "message_like",
          recipientId: p.userId,
          payload: { conversationId: msg.conversationId, messageId, isLiked: updated.isLiked },
        });
      }
    }

    return NextResponse.json({ isLiked: updated.isLiked });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to like message");
  }
}
