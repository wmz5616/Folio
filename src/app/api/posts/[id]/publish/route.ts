import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { serializePosts } from "@/lib/serializers";
import { handlePrismaRouteError, readJsonBody } from "@/lib/security";

const publishSchema = z.object({
  scheduledAt: z.string().datetime().nullable().optional(),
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
    const { id } = await context.params;
    const existing = await prisma.post.findUnique({
      where: { id },
      select: { id: true, authorId: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }
    if (existing.authorId !== userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await readJsonBody(req).catch(() => ({}));
    const parsed = publishSchema.safeParse(body || {});
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid payload" },
        { status: 400 }
      );
    }

    const now = new Date();
    const nextScheduledAt = parsed.data.scheduledAt
      ? new Date(parsed.data.scheduledAt)
      : null;

    if (nextScheduledAt) {
      if (nextScheduledAt.getTime() <= now.getTime()) {
        return NextResponse.json(
          { error: "Scheduled time must be in the future" },
          { status: 400 }
        );
      }
      const maxFutureMs = 75 * 24 * 60 * 60 * 1000;
      if (nextScheduledAt.getTime() - now.getTime() > maxFutureMs) {
        return NextResponse.json(
          { error: "Cannot schedule more than 75 days in advance" },
          { status: 400 }
        );
      }
    }

    await prisma.post.update({
      where: { id },
      data: (nextScheduledAt
        ? {
            status: "SCHEDULED",
            scheduledAt: nextScheduledAt,
          }
        : {
            status: "PUBLISHED",
            scheduledAt: null,
            createdAt: now,
          }) as never,
    });

    const [post] = await serializePosts([id], userId);
    return NextResponse.json({ post });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to publish post");
  }
}
