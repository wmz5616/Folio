import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { serializePosts } from "@/lib/serializers";
import { getBidirectionalBlockedIds, handlePrismaRouteError } from "@/lib/security";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const tag = searchParams.get("tag")?.trim().toLowerCase();
    const rawLimit = Number.parseInt(searchParams.get("limit") || "24", 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(48, Math.max(1, rawLimit)) : 24;
    const rawCursor = Number.parseInt(searchParams.get("cursor") || "0", 10);
    const offset = Number.isFinite(rawCursor) && rawCursor > 0 ? rawCursor : 0;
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

    const visibilityFilter: Prisma.PostWhereInput = {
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
    };

    const rows = await prisma.post.findMany({
      where: tag
        ? {
            ...visibilityFilter,
            hashtags: {
              some: {
                hashtag: { name: tag },
              },
            },
          }
        : visibilityFilter,
      orderBy: [{ likes: { _count: "desc" } }, { createdAt: "desc" }, { id: "desc" }],
      skip: offset,
      take: limit + 1,
      select: { id: true },
    });

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? String(offset + pageRows.length) : null;

    const [posts, trendingTags] = await Promise.all([
      serializePosts(
        pageRows.map((r) => r.id),
        currentUserId
      ),
      offset > 0
        ? Promise.resolve([])
        : prisma.hashtag.findMany({
            where: {
              posts: {
                some: { post: visibilityFilter },
              },
            },
            take: 14,
            orderBy: { posts: { _count: "desc" } },
            select: {
              name: true,
              _count: {
                select: {
                  posts: { where: { post: visibilityFilter } },
                },
              },
            },
          }),
    ]);

    return NextResponse.json({
      posts,
      nextCursor,
      hasMore,
      activeTag: tag || null,
      trendingTags: trendingTags
        .filter((t) => t._count.posts > 0)
        .sort((a, b) => b._count.posts - a._count.posts)
        .map((t) => ({
          name: t.name,
          postCount: t._count.posts,
        })),
    });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to load explore");
  }
}
