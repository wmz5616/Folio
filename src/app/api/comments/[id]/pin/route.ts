import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { handlePrismaRouteError } from "@/lib/security";

export async function PATCH(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const comment = await prisma.comment.findUnique({
      where: { id },
      select: {
        id: true,
        postId: true,
        parentId: true,
        isPinned: true,
        post: { select: { authorId: true } },
      },
    });

    if (!comment) {
      return NextResponse.json({ error: "Comment not found" }, { status: 404 });
    }
    if (comment.post.authorId !== userId) {
      return NextResponse.json({ error: "Only post author can pin comments" }, { status: 403 });
    }
    if (comment.parentId) {
      return NextResponse.json({ error: "Only top-level comments can be pinned" }, { status: 400 });
    }

    const nextPinned = !comment.isPinned;
    const updated = await prisma.comment.update({
      where: { id: comment.id },
      data: { isPinned: nextPinned },
      select: { id: true, isPinned: true },
    });

    return NextResponse.json({ id: updated.id, isPinned: updated.isPinned });
  } catch (err) {
    return handlePrismaRouteError(err, "PATCH /api/comments/[id]/pin");
  }
}
