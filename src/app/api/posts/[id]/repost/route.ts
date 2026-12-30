import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { canAccessUserContent, handlePrismaRouteError } from "@/lib/security";

interface RepostDelegate {
  findUnique: (args: {
    where: { userId_postId: { userId: string; postId: string } };
    select: { id: true };
  }) => Promise<{ id: string } | null>;
  delete: (args: { where: { id: string } }) => Promise<unknown>;
  create: (args: { data: { userId: string; postId: string } }) => Promise<unknown>;
  count: (args: { where: { postId: string } }) => Promise<number>;
}

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id: postId } = await context.params;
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

    const repostDelegate = (prisma as unknown as { repost?: RepostDelegate }).repost;
    if (!repostDelegate) {
      return NextResponse.json(
        { error: "Repost service unavailable, please restart server" },
        { status: 503 }
      );
    }

    const existing = await repostDelegate.findUnique({
      where: { userId_postId: { userId, postId } },
      select: { id: true },
    });

    let isReposted: boolean;
    if (existing) {
      await repostDelegate.delete({ where: { id: existing.id } });
      isReposted = false;
    } else {
      await repostDelegate.create({
        data: { userId, postId },
      });
      isReposted = true;
    }

    const repostCount = await repostDelegate.count({ where: { postId } });
    return NextResponse.json({ isReposted, repostCount });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to toggle repost");
  }
}
