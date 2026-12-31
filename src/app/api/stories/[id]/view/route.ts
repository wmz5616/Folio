import { NextResponse } from "next/server";
import { NotificationType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { emitRealtimeEvent } from "@/lib/realtime";
import { canAccessUserContent, handlePrismaRouteError } from "@/lib/security";
import type { UserSettingsData } from "@/types/instagram";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: storyId } = await context.params;
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let toggleLike = false;
    try {
      const body = await req.json();
      toggleLike = Boolean(body?.toggleLike);
    } catch {
      // view only
    }

    const story = await prisma.story.findUnique({
      where: { id: storyId },
      select: {
        id: true,
        authorId: true,
        expiresAt: true,
        author: { select: { settingsJson: true } },
      },
    });
    if (!story || story.expiresAt <= new Date()) {
      return NextResponse.json({ error: "Story not found" }, { status: 404 });
    }

    const access = await canAccessUserContent(userId, story.authorId);
    if (!access.allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (story.authorId !== userId) {
      const authorSettings = (story.author.settingsJson || {}) as UserSettingsData;
      if (
        Array.isArray(authorSettings.hiddenStoryUserIds) &&
        authorSettings.hiddenStoryUserIds.includes(userId)
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    let liked: boolean;
    if (!toggleLike) {
      await prisma.storyView.createMany({
        data: [{ storyId, viewerId: userId, liked: false }],
        skipDuplicates: true,
      });
      const view = await prisma.storyView.findUnique({
        where: { storyId_viewerId: { storyId, viewerId: userId } },
        select: { liked: true },
      });
      liked = Boolean(view?.liked);
    } else {
      const existing = await prisma.storyView.findUnique({
        where: { storyId_viewerId: { storyId, viewerId: userId } },
      });
      liked = existing ? !existing.liked : true;
      if (existing) {
        await prisma.storyView.update({
          where: { storyId_viewerId: { storyId, viewerId: userId } },
          data: { liked },
        });
      } else {
        await prisma.storyView.createMany({
          data: [{ storyId, viewerId: userId, liked }],
          skipDuplicates: true,
        });
        await prisma.storyView.update({
          where: { storyId_viewerId: { storyId, viewerId: userId } },
          data: { liked },
        });
      }
    }

    if (toggleLike && liked && story.authorId !== userId) {
      const recentNotif = await prisma.notification.findFirst({
        where: {
          recipientId: story.authorId,
          actorId: userId,
          type: NotificationType.STORY_LIKE,
          createdAt: { gt: new Date(Date.now() - 24 * 3600 * 1000) },
        },
        select: { id: true },
      });
      if (!recentNotif) {
        const notif = await prisma.notification.create({
          data: {
            recipientId: story.authorId,
            actorId: userId,
            type: NotificationType.STORY_LIKE,
          },
        });
        emitRealtimeEvent({
          type: "notification",
          recipientId: story.authorId,
          payload: { id: notif.id, type: "STORY_LIKE" },
        });
      }
    }

    return NextResponse.json({ isViewed: true, isLiked: liked });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to record story view");
  }
}
