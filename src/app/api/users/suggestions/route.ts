import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { getBidirectionalBlockedIds, handlePrismaRouteError } from "@/lib/security";
import {
  adamicAdarScore,
  buildUserRankingProfile,
  exponentialDecay,
  jaccardSimilarity,
} from "@/lib/ranking";

export async function GET() {
  try {
    const currentUserId = await getCurrentUserId();

    let excludeIds: string[] = [];
    let followingIds: string[] = [];
    let blockedIds: string[] = [];

    if (currentUserId) {
      const [myFollows, blockedSet] = await Promise.all([
        prisma.follow.findMany({
          where: { followerId: currentUserId },
          select: { followingId: true },
        }),
        getBidirectionalBlockedIds(currentUserId),
      ]);
      followingIds = myFollows.map((f) => f.followingId);
      blockedIds = Array.from(blockedSet);
      excludeIds = Array.from(new Set([currentUserId, ...followingIds, ...blockedIds]));
    }

    const followingSet = new Set(followingIds);

    let candidates = await prisma.user.findMany({
      where: {
        showAccountSuggestions: true,
        ...(excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}),
      },
      take: 80,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        username: true,
        fullName: true,
        avatarUrl: true,
        isVerified: true,
        _count: { select: { followers: true, posts: true } },
        posts: {
          take: 5,
          orderBy: { createdAt: "desc" },
          select: {
            createdAt: true,
            hashtags: { select: { hashtag: { select: { name: true } } } },
          },
        },
        followers: {
          where: followingIds.length > 0 ? { followerId: { in: followingIds } } : undefined,
          take: 20,
          include: {
            follower: { select: { id: true, username: true, avatarUrl: true } },
          },
        },
      },
    });

    if (candidates.length === 0 && currentUserId) {
      const fallbackExclude = Array.from(new Set([currentUserId, ...blockedIds]));
      candidates = await prisma.user.findMany({
        where: {
          showAccountSuggestions: true,
          id: { notIn: fallbackExclude },
        },
        take: 80,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          username: true,
          fullName: true,
          avatarUrl: true,
          isVerified: true,
          _count: { select: { followers: true, posts: true } },
          posts: {
            take: 5,
            orderBy: { createdAt: "desc" },
            select: {
              createdAt: true,
              hashtags: { select: { hashtag: { select: { name: true } } } },
            },
          },
          followers: {
            where: { followerId: { not: currentUserId } },
            take: 20,
            include: {
              follower: { select: { id: true, username: true, avatarUrl: true } },
            },
          },
        },
      });
    }

    const profile = await buildUserRankingProfile(currentUserId);
    const userInterestTags = new Set<string>(profile.tagWeights.keys());

    // Batch compute degree (number of people each shared neighbor follows) for Adamic-Adar weighting
    const neighborIds = Array.from(
      new Set(candidates.flatMap((c) => c.followers.map((f) => f.follower.id)))
    );
    const neighborDegreeMap = new Map<string, number>();
    if (neighborIds.length > 0) {
      const degrees = await prisma.follow.groupBy({
        by: ["followerId"],
        where: { followerId: { in: neighborIds } },
        _count: { followingId: true },
      });
      for (const d of degrees) {
        neighborDegreeMap.set(d.followerId, d._count.followingId);
      }
    }

    const nowMs = Date.now();
    const rankedCandidates = candidates
      .map((c) => {
        const mutuals = c.followers.map((f) => f.follower);
        const aaScore = adamicAdarScore(
          mutuals.map((m) => ({ degree: neighborDegreeMap.get(m.id) ?? 10 }))
        );
        const candTags = new Set<string>(
          c.posts.flatMap((p) => p.hashtags.map((h) => h.hashtag.name.toLowerCase()))
        );
        const interestJaccard =
          userInterestTags.size > 0 && candTags.size > 0
            ? jaccardSimilarity(userInterestTags, candTags)
            : 0;
        const latestPost = c.posts[0]?.createdAt;
        const activityScore = latestPost
          ? exponentialDecay(Math.max(0, (nowMs - latestPost.getTime()) / 3_600_000), 24 * 7)
          : 0;
        const authorityScore = Math.log1p(c._count.followers) * 0.25 + (c.isVerified ? 0.3 : 0);
        const seeLessPenalty = profile.negativeAuthorIds.has(c.id) ? 5.0 : 0;

        const score =
          aaScore * 3.0 +
          interestJaccard * 2.5 +
          activityScore * 1.2 +
          authorityScore -
          seeLessPenalty;

        let reason = "";
        if (mutuals.length > 0) {
          reason = `${mutuals.length} 位共同关注`;
        } else if (interestJaccard >= 0.15) {
          reason = "兴趣相似";
        } else if (activityScore >= 0.5) {
          reason = "近期活跃";
        } else if (c.isVerified) {
          reason = "精选创作者";
        }

        return { c, mutuals: mutuals.slice(0, 3), score, reason };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    let requestedSet = new Set<string>();
    if (currentUserId && rankedCandidates.length > 0) {
      const myRequests = await prisma.followRequest.findMany({
        where: {
          requesterId: currentUserId,
          targetId: { in: rankedCandidates.map((x) => x.c.id) },
        },
        select: { targetId: true },
      });
      requestedSet = new Set(myRequests.map((r) => r.targetId));
    }

    const suggestions = rankedCandidates.map(({ c, mutuals, reason }) => ({
      id: c.id,
      username: c.username,
      fullName: c.fullName,
      avatarUrl: c.avatarUrl,
      isVerified: c.isVerified,
      isFollowing: followingSet.has(c.id),
      isRequested: requestedSet.has(c.id),
      mutualUsernames: mutuals.map((m) => m.username),
      mutualAvatars: mutuals.map((m) => m.avatarUrl),
      ...(reason ? { reason } : {}),
    }));

    return NextResponse.json({ suggestions });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to load suggestions");
  }
}
