import { prisma } from "@/lib/prisma";
import { exponentialDecay } from "./math";
import type { ImpressionSummary, UserRankingProfile } from "./types";

const PROFILE_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 500;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

const profileCache = new Map<string, { profile: UserRankingProfile; expiresAt: number }>();

function createEmptyProfile(userId: string | null): UserRankingProfile {
  return {
    userId,
    followingIds: new Set(),
    mutualIds: new Set(),
    closeFriendIds: new Set(),
    blockedIds: new Set(),
    authorAffinity: new Map(),
    tagWeights: new Map(),
    seenPostMap: new Map(),
    negativePostIds: new Set(),
    negativeAuthorIds: new Set(),
    totalImpressions: 0,
    createdAt: Date.now(),
  };
}

function addWeight(map: Map<string, number>, key: string, delta: number): void {
  if (!key || delta <= 0) return;
  map.set(key, (map.get(key) ?? 0) + delta);
}

function normalizeMap(map: Map<string, number>): Map<string, number> {
  if (map.size === 0) return map;
  let maxVal = 0;
  for (const val of map.values()) {
    if (val > maxVal) maxVal = val;
  }
  if (maxVal <= 0) return map;
  const normalized = new Map<string, number>();
  for (const [k, v] of map.entries()) {
    normalized.set(k, v / maxVal);
  }
  return normalized;
}

function extractHashtagsFromQuery(raw: string): string[] {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return [];
  const matches = cleaned.match(/#?([a-z0-9_\u4e00-\u9fff]+)/gi) || [];
  return matches
    .map((m) => (m.startsWith("#") ? m.slice(1) : m).toLowerCase())
    .filter((t) => t.length >= 2 && t.length <= 64);
}

export function invalidateUserRankingCache(userId: string): void {
  profileCache.delete(userId);
}

function pruneCacheIfNeeded(now: number): void {
  if (profileCache.size <= MAX_CACHE_ENTRIES) return;
  for (const [key, entry] of profileCache.entries()) {
    if (entry.expiresAt <= now) {
      profileCache.delete(key);
    }
  }
  if (profileCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = profileCache.keys().next().value;
    if (oldestKey !== undefined) profileCache.delete(oldestKey);
  }
}

/**
 * Builds (or returns cached 30s TTL) user ranking profile using bounded parallel Prisma queries.
 * Safe for TiDB Cloud Starter; gracefully degrades if impression/feedback tables are unavailable.
 */
export async function buildUserRankingProfile(
  userId: string | null
): Promise<UserRankingProfile> {
  if (!userId) return createEmptyProfile(null);

  const now = Date.now();
  const cached = profileCache.get(userId);
  if (cached && cached.expiresAt > now) {
    return cached.profile;
  }

  const since = new Date(now - THIRTY_DAYS_MS);
  const profile = createEmptyProfile(userId);
  const rawAuthorAffinity = new Map<string, number>();
  const rawTagWeights = new Map<string, number>();

  const hoursAgo = (d: Date | string) => Math.max(0, (now - new Date(d).getTime()) / 3_600_000);

  // Batch parallel social graph + engagement queries (no N+1)
  const [
    followingRows,
    followerRows,
    closeFriendRows,
    blockedRows,
    likeRows,
    bookmarkRows,
    commentRows,
    storyViewRows,
    messageRows,
    searchRows,
  ] = await Promise.all([
    prisma.follow.findMany({
      where: { followerId: userId },
      select: { followingId: true },
    }),
    prisma.follow.findMany({
      where: { followingId: userId },
      select: { followerId: true },
    }),
    prisma.closeFriend.findMany({
      where: { userId },
      select: { friendId: true },
    }),
    prisma.blockedUser.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    }),
    prisma.like.findMany({
      where: { userId, createdAt: { gte: since } },
      take: 200,
      orderBy: { createdAt: "desc" },
      select: {
        createdAt: true,
        post: {
          select: {
            authorId: true,
            hashtags: { select: { hashtag: { select: { name: true } } } },
          },
        },
      },
    }),
    prisma.bookmark.findMany({
      where: { userId, createdAt: { gte: since } },
      take: 150,
      orderBy: { createdAt: "desc" },
      select: {
        createdAt: true,
        post: {
          select: {
            authorId: true,
            hashtags: { select: { hashtag: { select: { name: true } } } },
          },
        },
      },
    }),
    prisma.comment.findMany({
      where: { authorId: userId, createdAt: { gte: since } },
      take: 150,
      orderBy: { createdAt: "desc" },
      select: {
        createdAt: true,
        post: {
          select: {
            authorId: true,
            hashtags: { select: { hashtag: { select: { name: true } } } },
          },
        },
      },
    }),
    prisma.storyView.findMany({
      where: { viewerId: userId, viewedAt: { gte: since } },
      take: 150,
      orderBy: { viewedAt: "desc" },
      select: {
        liked: true,
        viewedAt: true,
        story: { select: { authorId: true } },
      },
    }),
    prisma.message.findMany({
      where: { senderId: userId, createdAt: { gte: since } },
      take: 150,
      orderBy: { createdAt: "desc" },
      select: {
        createdAt: true,
        sharedPost: { select: { authorId: true } },
        conversation: {
          select: {
            participants: { select: { userId: true } },
          },
        },
      },
    }),
    prisma.searchHistory.findMany({
      where: { userId, createdAt: { gte: since } },
      take: 50,
      orderBy: { createdAt: "desc" },
      select: { query: true, type: true, createdAt: true },
    }),
  ]);

  const followerSet = new Set(followerRows.map((r) => r.followerId));
  for (const r of followingRows) {
    profile.followingIds.add(r.followingId);
    if (followerSet.has(r.followingId)) {
      profile.mutualIds.add(r.followingId);
    }
  }

  for (const r of closeFriendRows) {
    profile.closeFriendIds.add(r.friendId);
  }

  for (const r of blockedRows) {
    if (r.blockerId === userId) profile.blockedIds.add(r.blockedId);
    if (r.blockedId === userId) profile.blockedIds.add(r.blockerId);
  }

  // Likes: author +1.2, tags +1.0 (time-decayed over 14d half-life)
  for (const row of likeRows) {
    const decay = 0.35 + 0.65 * exponentialDecay(hoursAgo(row.createdAt), 24 * 14);
    if (row.post.authorId !== userId) {
      addWeight(rawAuthorAffinity, row.post.authorId, 1.2 * decay);
    }
    for (const h of row.post.hashtags) {
      addWeight(rawTagWeights, h.hashtag.name.toLowerCase(), 1.0 * decay);
    }
  }

  // Bookmarks: strong interest signal (author +2.5, tags +3.0)
  for (const row of bookmarkRows) {
    const decay = 0.4 + 0.6 * exponentialDecay(hoursAgo(row.createdAt), 24 * 21);
    if (row.post.authorId !== userId) {
      addWeight(rawAuthorAffinity, row.post.authorId, 2.5 * decay);
    }
    for (const h of row.post.hashtags) {
      addWeight(rawTagWeights, h.hashtag.name.toLowerCase(), 3.0 * decay);
    }
  }

  // Comments: strong relationship signal (author +3.0, tags +1.8)
  for (const row of commentRows) {
    const decay = 0.35 + 0.65 * exponentialDecay(hoursAgo(row.createdAt), 24 * 14);
    if (row.post.authorId !== userId) {
      addWeight(rawAuthorAffinity, row.post.authorId, 3.0 * decay);
    }
    for (const h of row.post.hashtags) {
      addWeight(rawTagWeights, h.hashtag.name.toLowerCase(), 1.8 * decay);
    }
  }

  // Story views: good relationship signal (viewed +0.8, liked +1.8)
  for (const row of storyViewRows) {
    if (row.story.authorId === userId) continue;
    const decay = 0.3 + 0.7 * exponentialDecay(hoursAgo(row.viewedAt), 24 * 7);
    addWeight(rawAuthorAffinity, row.story.authorId, (row.liked ? 1.8 : 0.8) * decay);
  }

  // DMs & post shares: strongest social affinity signal
  for (const row of messageRows) {
    const decay = 0.3 + 0.7 * exponentialDecay(hoursAgo(row.createdAt), 24 * 10);
    if (row.sharedPost && row.sharedPost.authorId !== userId) {
      addWeight(rawAuthorAffinity, row.sharedPost.authorId, 2.8 * decay);
    }
    const others = row.conversation.participants.filter((p) => p.userId !== userId);
    // Avoid over-weighting huge group chats
    const dmWeight = others.length === 1 ? 2.2 : 0.6 / Math.max(1, others.length);
    for (const other of others) {
      addWeight(rawAuthorAffinity, other.userId, dmWeight * decay);
    }
  }

  // Search history hashtags
  for (const row of searchRows) {
    const decay = 0.25 + 0.75 * exponentialDecay(hoursAgo(row.createdAt), 24 * 7);
    if (row.type === "hashtag" || row.query.trim().startsWith("#")) {
      const tags = extractHashtagsFromQuery(row.query);
      for (const tag of tags) {
        addWeight(rawTagWeights, tag, 2.0 * decay);
      }
    }
  }

  profile.authorAffinity = normalizeMap(rawAuthorAffinity);
  profile.tagWeights = normalizeMap(rawTagWeights);

  // Gracefully query telemetry tables (degrade without crashing if table/model missing)
  try {
    const impressionDelegate = (prisma as unknown as Record<string, unknown>).postImpression as
      | {
          findMany: (args: {
            where: { userId: string };
            take: number;
            orderBy: { updatedAt: "desc" };
            select: {
              postId: true;
              dwellMs: true;
              watchRatio: true;
              completed: true;
              seenCount: true;
              updatedAt: true;
            };
          }) => Promise<
            Array<{
              postId: string;
              dwellMs: number;
              watchRatio: number;
              completed: boolean;
              seenCount: number;
              updatedAt: Date;
            }>
          >;
        }
      | undefined;

    if (impressionDelegate && typeof impressionDelegate.findMany === "function") {
      const impressions = await impressionDelegate.findMany({
        where: { userId },
        take: 400,
        orderBy: { updatedAt: "desc" },
        select: {
          postId: true,
          dwellMs: true,
          watchRatio: true,
          completed: true,
          seenCount: true,
          updatedAt: true,
        },
      });

      let total = 0;
      for (const imp of impressions) {
        const prev = profile.seenPostMap.get(imp.postId);
        const merged: ImpressionSummary = prev
          ? {
              dwellMs: Math.max(prev.dwellMs, imp.dwellMs),
              watchRatio: Math.max(prev.watchRatio, imp.watchRatio),
              completed: prev.completed || imp.completed,
              seenCount: prev.seenCount + imp.seenCount,
              lastSeenAt: prev.lastSeenAt > imp.updatedAt ? prev.lastSeenAt : imp.updatedAt,
            }
          : {
              dwellMs: imp.dwellMs,
              watchRatio: imp.watchRatio,
              completed: imp.completed,
              seenCount: imp.seenCount,
              lastSeenAt: imp.updatedAt,
            };
        profile.seenPostMap.set(imp.postId, merged);
        total += imp.seenCount;
      }
      profile.totalImpressions = total;
    }
  } catch {
    // Table may not exist yet; continue cleanly
  }

  try {
    const feedbackDelegate = (prisma as unknown as Record<string, unknown>).userFeedback as
      | {
          findMany: (args: {
            where: { userId: string };
            take: number;
            orderBy: { createdAt: "desc" };
            select: { postId: true; authorId: true; type: true };
          }) => Promise<Array<{ postId: string | null; authorId: string | null; type: string }>>;
        }
      | undefined;

    if (feedbackDelegate && typeof feedbackDelegate.findMany === "function") {
      const feedbacks = await feedbackDelegate.findMany({
        where: { userId },
        take: 200,
        orderBy: { createdAt: "desc" },
        select: { postId: true, authorId: true, type: true },
      });

      for (const fb of feedbacks) {
        if (fb.postId) {
          profile.negativePostIds.add(fb.postId);
        }
        if (fb.type === "SEE_LESS_AUTHOR" && fb.authorId) {
          profile.negativeAuthorIds.add(fb.authorId);
        }
      }
    }
  } catch {
    // Table may not exist yet; continue cleanly
  }

  pruneCacheIfNeeded(now);
  profileCache.set(userId, { profile, expiresAt: now + PROFILE_TTL_MS });
  return profile;
}
