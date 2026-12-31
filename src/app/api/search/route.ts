import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { getBidirectionalBlockedIds, handlePrismaRouteError } from "@/lib/security";
import { buildUserRankingProfile, fuzzyMatchScore } from "@/lib/ranking";

type SearchTab = "top" | "accounts" | "reels" | "tags" | "audio" | "places";

function normalizeTab(raw: string | null): SearchTab {
  switch (raw) {
    case "accounts":
    case "reels":
    case "tags":
    case "audio":
    case "places":
      return raw;
    default:
      return "top";
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim().slice(0, 100);
    const tab = normalizeTab(searchParams.get("type"));
    const currentUserId = await getCurrentUserId();

    if (!q) {
      return NextResponse.json({
        users: [],
        hashtags: [],
        reels: [],
        audio: [],
        places: [],
      });
    }

    const cleanTag = q.startsWith("#") ? q.slice(1).toLowerCase() : q.toLowerCase();
    const cleanUserQ = q.replace(/^@+/, "");
    const [blockedSet, followRows, profile] = await Promise.all([
      getBidirectionalBlockedIds(currentUserId),
      currentUserId
        ? prisma.follow.findMany({
            where: { followerId: currentUserId },
            select: { followingId: true },
          })
        : Promise.resolve([]),
      buildUserRankingProfile(currentUserId),
    ]);
    const blockedIds = Array.from(blockedSet);
    const followedIds = followRows
      .map((f) => f.followingId)
      .filter((id) => !blockedSet.has(id));

    const postVisibilityWhere: Prisma.PostWhereInput = {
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

    const wantAccounts = tab === "top" || tab === "accounts";
    const wantTags = tab === "top" || tab === "tags";
    const wantReels = tab === "top" || tab === "reels";
    const wantAudio = tab === "top" || tab === "audio";
    const wantPlaces = tab === "top" || tab === "places";

    const [rawUsers, rawHashtags, rawReels, rawAudioPosts, rawPlacePosts] =
      await Promise.all([
        wantAccounts && cleanUserQ
          ? prisma.user.findMany({
              where: {
                ...(blockedIds.length > 0 ? { id: { notIn: blockedIds } } : {}),
                OR: [
                  { username: { contains: cleanUserQ } },
                  { fullName: { contains: cleanUserQ } },
                ],
              },
              take: 30,
              select: {
                id: true,
                username: true,
                fullName: true,
                avatarUrl: true,
                isVerified: true,
                _count: { select: { followers: true } },
              },
            })
          : Promise.resolve([]),
        wantTags
          ? prisma.hashtag.findMany({
              where: {
                name: { contains: cleanTag },
              },
              take: 24,
              select: {
                id: true,
                name: true,
                _count: { select: { posts: true } },
              },
            })
          : Promise.resolve([]),
        wantReels
          ? prisma.post.findMany({
              where: {
                AND: [
                  postVisibilityWhere,
                  { type: "REEL" },
                  {
                    OR: [
                      { caption: { contains: q } },
                      { audioName: { contains: q } },
                      { location: { contains: q } },
                      { author: { username: { contains: q } } },
                      { author: { fullName: { contains: q } } },
                      {
                        hashtags: {
                          some: { hashtag: { name: { contains: cleanTag } } },
                        },
                      },
                    ],
                  },
                ],
              },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              take: tab === "reels" ? 24 : 9,
              select: {
                id: true,
                caption: true,
                audioName: true,
                location: true,
                createdAt: true,
                author: {
                  select: {
                    id: true,
                    username: true,
                    avatarUrl: true,
                    isVerified: true,
                  },
                },
                media: {
                  orderBy: { orderIndex: "asc" },
                  take: 1,
                  select: {
                    mediaUrl: true,
                    thumbnailUrl: true,
                    mediaType: true,
                  },
                },
                _count: {
                  select: { likes: true, comments: true },
                },
              },
            })
          : Promise.resolve([]),
        wantAudio
          ? prisma.post.findMany({
              where: {
                AND: [
                  postVisibilityWhere,
                  { audioName: { not: null } },
                  { audioName: { contains: q } },
                ],
              },
              orderBy: [{ createdAt: "desc" }],
              take: 80,
              select: {
                audioName: true,
                author: {
                  select: { username: true, avatarUrl: true },
                },
                media: {
                  orderBy: { orderIndex: "asc" },
                  take: 1,
                  select: { thumbnailUrl: true, mediaUrl: true },
                },
              },
            })
          : Promise.resolve([]),
        wantPlaces
          ? prisma.post.findMany({
              where: {
                AND: [
                  postVisibilityWhere,
                  { location: { not: null } },
                  { location: { contains: q } },
                ],
              },
              orderBy: [{ createdAt: "desc" }],
              take: 80,
              select: {
                location: true,
                media: {
                  orderBy: { orderIndex: "asc" },
                  take: 1,
                  select: { thumbnailUrl: true, mediaUrl: true },
                },
              },
            })
          : Promise.resolve([]),
      ]);

    const rankedUsers = rawUsers
      .map((u) => {
        const textScore = Math.max(
          fuzzyMatchScore(q, u.username),
          fuzzyMatchScore(q, u.fullName) * 0.92
        );
        const authority =
          Math.log1p(u._count.followers) * 0.18 + (u.isVerified ? 0.15 : 0);
        const affinity = (profile.authorAffinity.get(u.id) ?? 0) * 0.65;
        const followBoost = profile.followingIds.has(u.id)
          ? 0.35
          : profile.mutualIds.has(u.id)
          ? 0.55
          : 0;
        const score = textScore * 2.5 + authority + affinity + followBoost;
        return { u, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, tab === "accounts" ? 20 : 12)
      .map((x) => x.u);

    const rankedHashtags = rawHashtags
      .map((h) => {
        const textScore = fuzzyMatchScore(cleanTag, h.name);
        const volume = Math.log1p(h._count.posts) * 0.22;
        const interest = (profile.tagWeights.get(h.name.toLowerCase()) ?? 0) * 0.5;
        const score = textScore * 2.5 + volume + interest;
        return { h, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, tab === "tags" ? 20 : 8)
      .map((x) => x.h);

    // Aggregate real view counts for matched reels
    const reelViewMap = new Map<string, number>();
    if (rawReels.length > 0) {
      try {
        const grouped = await prisma.postImpression.groupBy({
          by: ["postId"],
          where: { postId: { in: rawReels.map((r) => r.id) } },
          _sum: { seenCount: true },
        });
        for (const g of grouped) {
          reelViewMap.set(g.postId, g._sum.seenCount ?? 0);
        }
      } catch {
        // gracefully ignore
      }
    }

    const reels = rawReels.map((r) => ({
      id: r.id,
      caption: r.caption,
      audioName: r.audioName,
      location: r.location,
      createdAt: r.createdAt.toISOString(),
      author: r.author,
      thumbnailUrl: r.media[0]?.thumbnailUrl || r.media[0]?.mediaUrl || "",
      mediaUrl: r.media[0]?.mediaUrl || "",
      likeCount: r._count.likes,
      commentCount: r._count.comments,
      viewCount: reelViewMap.get(r.id) ?? 0,
    }));

    // Group audio results
    const audioMap = new Map<
      string,
      {
        name: string;
        postCount: number;
        authorUsername: string;
        coverUrl: string;
      }
    >();
    for (const row of rawAudioPosts) {
      const name = row.audioName?.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const existing = audioMap.get(key);
      if (existing) {
        existing.postCount += 1;
      } else {
        audioMap.set(key, {
          name,
          postCount: 1,
          authorUsername: row.author.username,
          coverUrl:
            row.media[0]?.thumbnailUrl ||
            row.media[0]?.mediaUrl ||
            row.author.avatarUrl ||
            "",
        });
      }
    }
    const audio = Array.from(audioMap.values())
      .map((item) => ({
        item,
        score:
          fuzzyMatchScore(q, item.name) * 2.2 + Math.log1p(item.postCount) * 0.3,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, tab === "audio" ? 20 : 6)
      .map((x) => x.item);

    // Group place results
    const placeMap = new Map<
      string,
      {
        name: string;
        postCount: number;
        coverUrl: string;
      }
    >();
    for (const row of rawPlacePosts) {
      const name = row.location?.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const existing = placeMap.get(key);
      if (existing) {
        existing.postCount += 1;
      } else {
        placeMap.set(key, {
          name,
          postCount: 1,
          coverUrl: row.media[0]?.thumbnailUrl || row.media[0]?.mediaUrl || "",
        });
      }
    }
    const places = Array.from(placeMap.values())
      .map((item) => ({
        item,
        score:
          fuzzyMatchScore(q, item.name) * 2.2 + Math.log1p(item.postCount) * 0.3,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, tab === "places" ? 20 : 6)
      .map((x) => x.item);

    let followingSet = new Set<string>();
    let requestedSet = new Set<string>();
    if (currentUserId && rankedUsers.length > 0) {
      const userIds = rankedUsers.map((u) => u.id);
      const [follows, requests] = await Promise.all([
        prisma.follow.findMany({
          where: {
            followerId: currentUserId,
            followingId: { in: userIds },
          },
          select: { followingId: true },
        }),
        prisma.followRequest.findMany({
          where: {
            requesterId: currentUserId,
            targetId: { in: userIds },
          },
          select: { targetId: true },
        }),
      ]);
      followingSet = new Set(follows.map((f) => f.followingId));
      requestedSet = new Set(requests.map((r) => r.targetId));
    }

    return NextResponse.json({
      users: rankedUsers.map((u) => ({
        id: u.id,
        username: u.username,
        fullName: u.fullName,
        avatarUrl: u.avatarUrl,
        isVerified: u.isVerified,
        followerCount: u._count.followers,
        isFollowing: followingSet.has(u.id),
        isRequested: requestedSet.has(u.id),
      })),
      hashtags: rankedHashtags.map((h) => ({
        id: h.id,
        name: h.name,
        postCount: h._count.posts,
      })),
      reels,
      audio,
      places,
    });
  } catch (err) {
    return handlePrismaRouteError(err, "Search failed");
  }
}
