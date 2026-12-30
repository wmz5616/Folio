import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { emitRealtimeEvent } from "@/lib/realtime";
import { handlePrismaRouteError, readJsonBody } from "@/lib/security";

const ALLOWED_EMOJIS = new Set(["❤️", "😂", "😮", "😢", "😡", "👍", "🔥", "👏"]);

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: messageId } = await context.params;
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await readJsonBody<{ emoji?: string | null }>(req);
    const emoji = typeof body?.emoji === "string" ? body.emoji.trim() : null;
    if (emoji && !ALLOWED_EMOJIS.has(emoji)) {
      return NextResponse.json({ error: "Unsupported reaction emoji" }, { status: 400 });
    }

    const msg = await prisma.message.findUnique({
      where: { id: messageId },
      select: {
        id: true,
        conversationId: true,
        isLiked: true,
        reactionsJson: true,
        conversation: {
          select: {
            participants: { select: { userId: true } },
          },
        },
      },
    });
    if (!msg) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    const isMember = msg.conversation.participants.some((p) => p.userId === userId);
    if (!isMember) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const prevMap: Record<string, string> =
      msg.reactionsJson &&
      typeof msg.reactionsJson === "object" &&
      !Array.isArray(msg.reactionsJson)
        ? { ...(msg.reactionsJson as Record<string, string>) }
        : {};

    if (!emoji || prevMap[userId] === emoji) {
      delete prevMap[userId];
    } else {
      prevMap[userId] = emoji;
    }

    const hasHeart = Object.values(prevMap).includes("❤️");

    await prisma.message.update({
      where: { id: messageId },
      data: {
        reactionsJson: prevMap as Prisma.InputJsonValue,
        isLiked: hasHeart,
      },
    });

    for (const p of msg.conversation.participants) {
      if (p.userId !== userId) {
        emitRealtimeEvent({
          type: "message_reaction",
          recipientId: p.userId,
          payload: {
            conversationId: msg.conversationId,
            messageId,
            reactions: prevMap,
            isLiked: hasHeart,
          },
        });
      }
    }

    return NextResponse.json({
      reactions: prevMap,
      isLiked: hasHeart,
    });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to react to message");
  }
}
