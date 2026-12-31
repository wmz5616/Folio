import { NextResponse } from "next/server";
import { PostType } from "@prisma/client";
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
  scoreReelCandidate,
} from "@/lib/ranking";

export async function GET(req: Request) {
  try {
    await promoteDueScheduledPosts();
    const { searchParams } = new URL(req.url);
    const cursor = searchParams.get("cursor")?.trim() || null;
    const parsedCursor = parseRankCursor(cursor);
    const wantDebug =
      process.env.NODE_ENV === "development" && searchParams.get("debug") === "1";
    const rawLimit = Number.parseInt(searchParams.get("limit") || "10", 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(30, Math.max(1, rawLimit)) : 10;

    const currentUserId = await getCurrentUserId();
    const hourBucket = Math.floor(Date.now() / 3_600_000);
    const seed = parsedCursor.seed ?? `r:${currentUserId || "anon"}:${hourBucket}`;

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

    const candidates = await prisma.post.findMany({
      where: {
        AND: [
          publishedPostWhere(),
          {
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
        ],
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 300,
      select: {
        id: true,
        authorId: true,
        createdAt: true,
        author: { select: { isVerified: true } },
        media: {
          take: 1,
          orderBy: { orderIndex: "asc" },
          select: { durationSec: true },
        },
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
    });

    const filtered = candidates.filter((c) => !profile.negativePostIds.has(c.id));

    // Aggregate watch metrics from post_impressions gracefully
    const watchStats = new Map<
      string,
      { impressions: number; avgWatchRatio: number; completionRate: number }
    >();
    try {
      const ids = filtered.map((c) => c.id);
      const impDelegate = (prisma as unknown as Record<string, unknown>).postImpression as
        | {
            findMany: (args: {
              where: { postId: { in: string[] }; source: "reels" };
              take: number;
              select: {
                postId: true;
                seenCount: true;
                watchRatio: true;
                completed: true;
              };
            }) => Promise<
              Array<{
                postId: string;
                seenCount: number;
                watchRatio: number;
                completed: boolean;
              }>
            >;
          }
        | undefined;
      if (ids.length > 0 && impDelegate && typeof impDelegate.findMany === "function") {
        const rows = await impDelegate.findMany({
          where: { postId: { in: ids }, source: "reels" },
          take: 1000,
          select: {
            postId: true,
            seenCount: true,
            watchRatio: true,
            completed: true,
          },
        });
        const agg = new Map<
          string,
          { impressions: number; watchSum: number; completeCount: number; rows: number }
        >();
        for (const r of rows) {
          const cur = agg.get(r.postId) ?? {
            impressions: 0,
            watchSum: 0,
            completeCount: 0,
            rows: 0,
          };
          cur.impressions += r.seenCount;
          cur.watchSum += r.watchRatio;
          cur.completeCount += r.completed ? 1 : 0;
          cur.rows += 1;
          agg.set(r.postId, cur);
        }
        for (const [postId, cur] of agg.entries()) {
          watchStats.set(postId, {
            impressions: cur.impressions,
            avgWatchRatio: cur.rows > 0 ? cur.watchSum / cur.rows : 0,
            completionRate: cur.rows > 0 ? cur.completeCount / cur.rows : 0,
          });
        }
      }
    } catch {
      // gracefully ignore if table unavailable
    }

    let totalPoolImpressions = 0;
    for (const s of watchStats.values()) totalPoolImpressions += s.impressions;

    const nowMs = Date.now();
    const scored = filtered.map((c) => {
      const tags = c.hashtags.map((h) => h.hashtag.name.toLowerCase());
      const ws = watchStats.get(c.id);
      const meta = scoreReelCandidate(
        {
          id: c.id,
          authorId: c.authorId,
          createdAt: c.createdAt,
          isVerified: c.author.isVerified,
          durationSec: c.media[0]?.durationSec ?? null,
          impressions: ws?.impressions ?? 0,
          avgWatchRatio: ws?.avgWatchRatio,
          completionRate: ws?.completionRate,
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
      lambda: 0.7,
      authorRepeatPenalty: 0.5,
      maxPerAuthorWindow: 1,
      windowSize: 3,
      getAuthorId: (x) => x.authorId,
      getTags: (x) => new Set(x.tags),
    });

    const paginated = rankPaginate(reranked, cursor, limit, seed);
    const serialized = await serializePosts(
      paginated.page.map((e) => e.item.id),
      currentUserId
    );
    const filteredSerialized =
      sensitiveLevel === "less"
        ? serialized.filter((r) => !isSensitiveText(r.caption))
        : serialized;
    const reels = wantDebug
      ? filteredSerialized.map((r, idx) => {
          const meta = paginated.page[idx]?.meta;
          return meta ? { ...r, rankingMeta: meta } : r;
        })
      : filteredSerialized;

    return NextResponse.json({
      reels,
      nextCursor: paginated.nextCursor,
      hasMore: paginated.hasMore,
    });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to load reels");
  }
}
