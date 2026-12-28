import { NextResponse } from "next/server";
import { PostType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { serializePosts } from "@/lib/serializers";
import { getBidirectionalBlockedIds, handlePrismaRouteError } from "@/lib/security";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const cursor = searchParams.get("cursor")?.trim() || null;
    const rawLimit = Number.parseInt(searchParams.get("limit") || "10", 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(30, Math.max(1, rawLimit)) : 10;

    const currentUserId = await getCurrentUserId();
    const [blockedSet, followRows] = await Promise.all([
      getBidirectionalBlockedIds(currentUserId),
      currentUserId
        ? prisma.follow.findMany({
            where: { followerId: currentUserId },
            select: { followingId: true },
          })
        : Promise.resolve([]),
    ]);
    const blockedIds = Array.from(blockedSet);
    const followedIds = followRows
      .map((f) => f.followingId)
      .filter((id) => !blockedSet.has(id));

    let rows: Array<{ id: string }>;
    try {
      rows = await prisma.post.findMany({
        where: {
          type: PostType.REEL,
          ...(blockedIds.length > 0 ? { authorId: { notIn: blockedIds } } : {}),
          OR: [
            { author: { isPrivate: false } },
            ...(currentUserId
              ? [
                  { authorId: currentUserId },
                  ...(followedIds.length > 0 ? [{ authorId: { in: followedIds } }] : []),
                ]
              : []),
          ],
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: { id: true },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") {
        return NextResponse.json({ reels: [], nextCursor: null, hasMore: false });
      }
      throw e;
    }

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const reels = await serializePosts(
      pageRows.map((r) => r.id),
      currentUserId
    );

    return NextResponse.json({
      reels,
      nextCursor: hasMore ? pageRows[pageRows.length - 1]?.id ?? null : null,
      hasMore,
    });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to load reels");
  }
}
