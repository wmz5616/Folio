import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { invalidateUserRankingCache } from "@/lib/ranking";
import { handlePrismaRouteError, readJsonBody } from "@/lib/security";

const feedbackSchema = z.object({
  type: z.enum(["NOT_INTERESTED", "SEE_LESS_AUTHOR"]).default("NOT_INTERESTED"),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: postId } = await context.params;
    const rawBody = await readJsonBody(req);
    const parsed = feedbackSchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid feedback payload" },
        { status: 400 }
      );
    }

    const post = await prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, authorId: true },
    });
    if (!post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const type = parsed.data.type;
    const existing = await prisma.userFeedback.findFirst({
      where: { userId, postId, type },
      select: { id: true },
    });

    if (existing) {
      invalidateUserRankingCache(userId);
      return NextResponse.json({ ok: true, id: existing.id });
    }

    const created = await prisma.userFeedback.create({
      data: {
        userId,
        postId,
        authorId: post.authorId,
        type,
      },
      select: { id: true },
    });

    invalidateUserRankingCache(userId);
    return NextResponse.json({ ok: true, id: created.id });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to record feedback");
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: postId } = await context.params;
    await prisma.userFeedback.deleteMany({
      where: { userId, postId },
    });

    invalidateUserRankingCache(userId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to remove feedback");
  }
}
