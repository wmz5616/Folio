import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { removeUploadedFile } from "@/lib/storage";
import { handlePrismaRouteError } from "@/lib/security";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: messageId } = await context.params;
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const msg = await prisma.message.findUnique({
      where: { id: messageId },
      select: {
        id: true,
        senderId: true,
        mediaUrl: true,
        conversation: {
          select: {
            participants: {
              where: { userId },
              select: { id: true },
            },
          },
        },
      },
    });
    if (!msg) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }
    if (msg.senderId !== userId || msg.conversation.participants.length === 0) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await prisma.message.delete({ where: { id: messageId } });
    if (msg.mediaUrl) {
      await removeUploadedFile(msg.mediaUrl).catch(() => {});
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to unsend message");
  }
}
