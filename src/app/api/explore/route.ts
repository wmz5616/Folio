import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { serializePosts } from "@/lib/serializers";
import { getBidirectionalBlockedIds, handlePrismaRouteError } from "@/lib/security";
import { promoteDueScheduledPosts, publishedPostWhere } from "@/lib/post-visibility";
import { getUserSensitiveLevel, isSensitiveText } from "@/lib/settings-enforcer";
import {
  buildUserRankingProfile,
  mmrRerank,
  parseRankCursor,
  rankPaginate,
  scoreExploreCandidate,
  scoreTrendingHashtag,
} from "@/lib/ranking";

export async function GET(req: Request) {
  try {
    await promoteDueScheduledPosts();
    const { searchParams } = new URL(req.url);
    const tag = searchParams.get("tag")?.trim().toLowerCase();
    const audio = searchParams.get("audio")?.trim() || null;
    const location = searchParams.get("location")?.trim() || null;
    const rawLimit = Number.parseInt(searchParams.get("limit") || "24", 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(48, Math.max(1, rawLimit)) : 24;
    const rawCursor = searchParams.get("cursor")?.trim() || null;
    const parsedCursor = parseRankCursor(rawCursor);
    const legacyOffset =
      rawCursor && !rawCursor.startsWith("r:") && /^\d+$/.test(rawCursor)
        ? Math.max(0, Number.parseInt(rawCursor, 10))
        : 0;
    const wantDebug =
      process.env.NODE_ENV === "development" && searchParams.get("debug") === "1";
    const currentUserId = await getCurrentUserId();
    const hourBucket = Math.floor(Date.now() / 3_600_000);
    const filterKey = tag || audio || location || "all";
    const seed = parsedCursor.seed ?? `e:${currentUserId || "anon"}:${filterKey}:${hourBucket}`;
    const isFirstPage = rawCursor ? (rawCursor.startsWith("r:") ? parsedCursor.offset === 0 : legacyOffset === 0) : true;

    const [blockedSet, followRows, profile, sensitiveLevel] = await Promise.all([
      getBidirectionalBlockedIds(currentUserId),
      currentUserId
        ? prisma.follow.findMany({
            where: { followerId: currentUserId },
            select: { followingId: true },
          })
        : Promise.resolve([]),
      buildUserRankingProfile(currentUserId),
      getUserSensitiveLevel(currentUserId),
    ]);
    const blockedIds = Array.from(blockedSet);
    const followedIds = followRows
      .map((f) => f.followingId)
      .filter((id) => !blockedSet.has(id));

    const visibilityFilter: Prisma.PostWhereInput = {
      AND: [
        publishedPostWhere(),
        {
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
      ],
    };

    const candidateWhere: Prisma.PostWhereInput = {
      ...visibilityFilter,
      ...(tag
        ? {
            hashtags: {
              some: {
                hashtag: { name: tag },
              },
            },
          }
        : {}),
      ...(audio ? { audioName: { contains: audio } } : {}),
      ...(location ? { location: { contains: location } } : {}),
    };

    const [candidates, rawTrendingTags] = await Promise.all([
      prisma.post.findMany({
        where: candidateWhere,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 300,
        select: {
          id: true,
          authorId: true,
          type: true,
          createdAt: true,
          author: { select: { isVerified: true } },
          _count: {
            select: {
              likes: true,
              comments: true,
              bookmarks: true,
              sharedIn: true,
            },
          },
          hashtags: {
            select: { hashtag: { select: { name: true } } },
          },
        },
      }),
      !isFirstPage
        ? Promise.resolve([])
        : prisma.hashtag.findMany({
            where: {
              posts: {
                some: { post: visibilityFilter },
              },
            },
            take: 30,
            orderBy: { posts: { _count: "desc" } },
            select: {
              name: true,
              _count: {
                select: {
                  posts: { where: { post: visibilityFilter } },
                },
              },
              posts: {
                where: { post: visibilityFilter },
                take: 25,
                orderBy: { post: { createdAt: "desc" } },
                select: {
                  post: {
                    select: {
                      createdAt: true,
                      _count: {
                        select: { likes: true, comments: true, bookmarks: true, sharedIn: true },
                      },
                    },
                  },
                },
              },
            },
          }),
    ]);

    const nowMs = Date.now();
    const filtered = candidates.filter((c) => !profile.negativePostIds.has(c.id));

    // Aggregate pool impression counts gracefully if available
    const impressionMap = new Map<string, number>();
    try {
      const ids = filtered.map((c) => c.id);
      const impDelegate = (prisma as unknown as Record<string, unknown>).postImpression as
        | {
            groupBy: (args: {
              by: ["postId"];
              where: { postId: { in: string[] } };
              _sum: { seenCount: true };
            }) => Promise<Array<{ postId: string; _sum: { seenCount: number | null } }>>;
          }
        | undefined;
      if (ids.length > 0 && impDelegate && typeof impDelegate.groupBy === "function") {
        const grouped = await impDelegate.groupBy({
          by: ["postId"],
          where: { postId: { in: ids } },
          _sum: { seenCount: true },
        });
        for (const g of grouped) {
          impressionMap.set(g.postId, g._sum.seenCount ?? 0);
        }
      }
    } catch {
      // gracefully ignore if table unavailable
    }

    let totalPoolImpressions = 0;
    for (const v of impressionMap.values()) totalPoolImpressions += v;

    const scored = filtered.map((c) => {
      const tags = c.hashtags.map((h) => h.hashtag.name.toLowerCase());
      const meta = scoreExploreCandidate(
        {
          id: c.id,
          authorId: c.authorId,
          type: c.type,
          createdAt: c.createdAt,
          isVerified: c.author.isVerified,
          impressions: impressionMap.get(c.id) ?? 0,
          counts: {
            likes: c._count.likes,
            comments: c._count.comments,
            bookmarks: c._count.bookmarks,
            shares: c._count.sharedIn,
          },
          hashtags: tags,
        },
        profile,
        { now: nowMs, seed, totalPoolImpressions }
      );
      return {
        item: { id: c.id, authorId: c.authorId, tags },
        meta,
      };
    });

    const reranked = mmrRerank(scored, {
      lambda: 0.68,
      authorRepeatPenalty: 0.4,
      maxPerAuthorWindow: 1,
      windowSize: 3,
      getAuthorId: (x) => x.authorId,
      getTags: (x) => new Set(x.tags),
    });

    const effectiveCursor =
      rawCursor && !rawCursor.startsWith("r:") && /^\d+$/.test(rawCursor)
        ? `r:${legacyOffset}:${seed}`
        : rawCursor;
    const paginated = rankPaginate(reranked, effectiveCursor, limit, seed);
    const serializedPosts = await serializePosts(
      paginated.page.map((e) => e.item.id),
      currentUserId
    );

    const filteredSerialized =
      sensitiveLevel === "less"
        ? serializedPosts.filter((p) => !isSensitiveText(p.caption))
        : serializedPosts;

    const posts = wantDebug
      ? filteredSerialized.map((p, idx) => {
          const meta = paginated.page[idx]?.meta;
          return meta ? { ...p, rankingMeta: meta } : p;
        })
      : filteredSerialized;

    const trendingTags = rawTrendingTags
      .filter((t) => t._count.posts > 0)
      .map((t) => {
        const recentPostDates = t.posts.map((p) => p.post.createdAt);
        const engagementScore = t.posts.reduce(
          (acc, p) =>
            acc +
            p.post._count.likes +
            p.post._count.comments * 3 +
            p.post._count.sharedIn * 4 +
            p.post._count.bookmarks * 5,
          0
        );
        const meta = scoreTrendingHashtag(
          {
            name: t.name,
            postCount: t._count.posts,
            recentPostDates,
            engagementScore,
          },
          { now: nowMs }
        );
        return {
          name: t.name,
          postCount: t._count.posts,
          _score: meta.score,
        };
      })
      .sort((a, b) => b._score - a._score)
      .slice(0, 14)
      .map(({ name, postCount }) => ({ name, postCount }));

    return NextResponse.json({
      posts,
      nextCursor: paginated.nextCursor,
      hasMore: paginated.hasMore,
      activeTag: tag || null,
      activeAudio: audio,
      activeLocation: location,
      trendingTags,
    });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to load explore");
  }
}
