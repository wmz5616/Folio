import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { serializePosts } from "@/lib/serializers";
import {
  getBidirectionalBlockedIds,
  handlePrismaRouteError,
  safeDecodeURIComponent,
} from "@/lib/security";

export async function GET(
  _req: Request,
  context: { params: Promise<{ tag: string }> }
) {
  try {
    const { tag } = await context.params;
    const decoded = safeDecodeURIComponent(tag);
    if (!decoded) {
      return NextResponse.json({ error: "Invalid tag" }, { status: 400 });
    }
    const normalizedTag = decoded.replace(/^#/, "").trim().toLowerCase();
    if (!normalizedTag) {
      return NextResponse.json({ error: "Invalid tag" }, { status: 400 });
    }

    const currentUserId = await getCurrentUserId();
    const [blockedSet, followRows, hashtag] = await Promise.all([
      getBidirectionalBlockedIds(currentUserId),
      currentUserId
        ? prisma.follow.findMany({
            where: { followerId: currentUserId },
            select: { followingId: true },
          })
        : Promise.resolve([]),
      prisma.hashtag.findUnique({
        where: { name: normalizedTag },
        select: { id: true, name: true },
      }),
    ]);

    if (!hashtag) {
      return NextResponse.json({
        tag: normalizedTag,
        postCount: 0,
        posts: [],
      });
    }

    const blockedIds = Array.from(blockedSet);
    const followedIds = followRows
      .map((f) => f.followingId)
      .filter((id) => !blockedSet.has(id));

    const postVisibility: Prisma.PostWhereInput = {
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

    const whereClause: Prisma.PostHashtagWhereInput = {
      hashtagId: hashtag.id,
      post: postVisibility,
    };

    const [postLinks, totalCount] = await Promise.all([
      prisma.postHashtag.findMany({
        where: whereClause,
        orderBy: { post: { createdAt: "desc" } },
        take: 60,
        select: { postId: true },
      }),
      prisma.postHashtag.count({ where: whereClause }),
    ]);

    const postIds = postLinks.map((l) => l.postId);
    const posts = postIds.length > 0 ? await serializePosts(postIds, currentUserId) : [];

    return NextResponse.json({
      tag: hashtag.name,
      postCount: totalCount,
      posts,
    });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to fetch hashtag posts");
  }
}
