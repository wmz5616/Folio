import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { handlePrismaRouteError } from "@/lib/security";
import type { UserSettingsData } from "@/types/instagram";

const MAX_PINNED_POSTS = 3;

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: postId } = await context.params;
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const post = await prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, authorId: true },
    });
    if (!post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }
    if (post.authorId !== userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const author = await prisma.user.findUnique({
      where: { id: userId },
      select: { settingsJson: true },
    });

    const settings = ((author?.settingsJson as UserSettingsData | null) || {}) as UserSettingsData;
    const currentPinned = Array.isArray(settings.pinnedPostIds)
      ? settings.pinnedPostIds.filter((id): id is string => typeof id === "string")
      : [];

    const alreadyPinned = currentPinned.includes(postId);
    const nextPinned = alreadyPinned
      ? currentPinned.filter((id) => id !== postId)
      : [postId, ...currentPinned.filter((id) => id !== postId)].slice(0, MAX_PINNED_POSTS);

    const nextSettings: UserSettingsData = {
      ...settings,
      pinnedPostIds: nextPinned,
    };

    await prisma.user.update({
      where: { id: userId },
      data: {
        settingsJson: nextSettings as Prisma.InputJsonValue,
      },
    });

    return NextResponse.json({
      isPinned: !alreadyPinned,
      pinnedPostIds: nextPinned,
    });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to update pinned post");
  }
}
