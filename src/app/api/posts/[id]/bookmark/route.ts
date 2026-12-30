import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { canAccessUserContent, handlePrismaRouteError } from "@/lib/security";

export async function POST(
  req: Request,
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
    const access = await canAccessUserContent(userId, post.authorId);
    if (!access.allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let collectionName = "All Posts";
    let forceSave = false;
    try {
      const body = await req.json();
      if (body?.collectionName && typeof body.collectionName === "string") {
        collectionName = body.collectionName.trim().slice(0, 60) || "All Posts";
      }
      if (body?.forceSave === true) {
        forceSave = true;
      }
    } catch {
      // optional body
    }

    const existing = await prisma.bookmark.findUnique({
      where: { userId_postId: { userId, postId } },
    });

    if (existing) {
      if (forceSave) {
        await prisma.bookmark.update({
          where: { id: existing.id },
          data: { collectionName },
        });
        return NextResponse.json({ isBookmarked: true, collectionName });
      }
      await prisma.bookmark.delete({ where: { id: existing.id } });
      return NextResponse.json({ isBookmarked: false });
    }

    await prisma.bookmark.create({
      data: { userId, postId, collectionName },
    });

    return NextResponse.json({ isBookmarked: true, collectionName });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to toggle bookmark");
  }
}
