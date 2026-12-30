import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { handlePrismaRouteError } from "@/lib/security";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: storyId } = await context.params;
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const story = await prisma.story.findUnique({
      where: { id: storyId },
      select: { id: true, authorId: true },
    });
    if (!story) {
      return NextResponse.json({ error: "Story not found" }, { status: 404 });
    }
    if (story.authorId !== userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const rows = await prisma.storyView.findMany({
      where: {
        storyId,
        viewerId: { not: userId },
      },
      orderBy: [{ liked: "desc" }, { viewedAt: "desc" }],
      take: 200,
      include: {
        viewer: {
          select: {
            id: true,
            username: true,
            fullName: true,
            avatarUrl: true,
            isVerified: true,
          },
        },
      },
    });

    return NextResponse.json({
      viewCount: rows.length,
      viewers: rows.map((r) => ({
        user: r.viewer,
        liked: r.liked,
        viewedAt: r.viewedAt.toISOString(),
      })),
    });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to load story viewers");
  }
}
