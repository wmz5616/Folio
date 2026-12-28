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
      orderBy: [{ likes: { _count: "desc" } }, { createdAt: "desc" }],
      take: 45,
      select: { id: true },
    });

    const [posts, trendingTags] = await Promise.all([
      serializePosts(
        rows.map((r) => r.id),
        currentUserId
      ),
      prisma.hashtag.findMany({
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
