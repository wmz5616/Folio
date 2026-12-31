import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { serializePosts } from "@/lib/serializers";
import { handlePrismaRouteError } from "@/lib/security";
import { promoteDueScheduledPosts } from "@/lib/post-visibility";

export async function GET() {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await promoteDueScheduledPosts();
    const now = new Date();
    const rows = (await prisma.post.findMany({
      where: {
        authorId: userId,
        OR: [
          { status: "DRAFT" },
          {
            AND: [{ status: "SCHEDULED" }, { scheduledAt: { gt: now } }],
          },
        ],
      } as never,
      orderBy: [{ updatedAt: "desc" }],
      take: 50,
      select: { id: true },
    })) as Array<{ id: string }>;

    const drafts = await serializePosts(
      rows.map((r) => r.id),
      userId
    );
    return NextResponse.json({ drafts });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to load drafts");
  }
}
