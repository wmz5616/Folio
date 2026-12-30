import { prisma } from "./prisma";
import { getBidirectionalBlockedIds } from "./security";
import { decodeReelAltText } from "./reel-overlay";
import type { PostDTO, CommentDTO, UserSummary, UserSettingsData } from "@/types/instagram";

export async function getActiveStoryUserMap(userIds: string[], viewerId?: string | null) {
  if (userIds.length === 0) return new Map<string, { hasActive: boolean; hasUnread: boolean }>();
  const now = new Date();
  const stories = await prisma.story.findMany({
    where: {
      authorId: { in: userIds },
      expiresAt: { gt: now },
    },
    select: {
      id: true,
      authorId: true,
      author: {
        select: { settingsJson: true },
      },
      views: viewerId
        ? {
            where: { viewerId },
            select: { id: true },
          }
        : false,
    },
  });

  const map = new Map<string, { hasActive: boolean; hasUnread: boolean }>();
  for (const s of stories) {
    if (viewerId && s.authorId !== viewerId) {
      const authorSettings = (s.author.settingsJson || {}) as UserSettingsData;
      if (
        Array.isArray(authorSettings.hiddenStoryUserIds) &&
        authorSettings.hiddenStoryUserIds.includes(viewerId)
      ) {
        continue;
      }
    }
    const existing = map.get(s.authorId) ?? { hasActive: true, hasUnread: false };
    const viewed = Array.isArray(s.views) && s.views.length > 0;
    if (!viewed) existing.hasUnread = true;
    map.set(s.authorId, existing);
  }
  return map;
}

export async function serializePosts(
  postIds: string[],
  currentUserId?: string | null
): Promise<PostDTO[]> {
  if (postIds.length === 0) return [];

  const blockedSet = await getBidirectionalBlockedIds(currentUserId ?? null);
  const blockedIds = Array.from(blockedSet);

  const posts = await prisma.post.findMany({
    where: { id: { in: postIds } },
    include: {
      author: {
        select: {
          id: true,
          username: true,
          fullName: true,
          avatarUrl: true,
          isVerified: true,
        },
      },
      media: {
        orderBy: { orderIndex: "asc" },
      },
      _count: {
        select: {
          likes: true,
          comments: true,
          sharedIn: true,
        },
      },
      likes: {
        where: blockedIds.length > 0 ? { userId: { notIn: blockedIds } } : undefined,
        take: 3,
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { username: true, avatarUrl: true } },
        },
      },
      comments: {
        where: {
          parentId: null,
          ...(blockedIds.length > 0 ? { authorId: { notIn: blockedIds } } : {}),
        },
        take: 2,
        orderBy: { createdAt: "desc" },
        include: {
          author: {
            select: {
              id: true,
              username: true,
              fullName: true,
              avatarUrl: true,
              isVerified: true,
            },
          },
          _count: {
            select: {
              likes: true,
              replies:
                blockedIds.length > 0
                  ? { where: { authorId: { notIn: blockedIds } } }
                  : true,
            },
          },
        },
      },
    },
  });

  const authorIds = Array.from(new Set(posts.map((p) => p.authorId)));
  const storyMap = await getActiveStoryUserMap(authorIds, currentUserId);

  const viewCountMap = new Map<string, number>();
  try {
    // Count only genuine playback impressions (watchRatio > 0, completed, or dwellMs >= 1500ms), not raw static grid exposures
    const groupedViews = await prisma.postImpression.groupBy({
      by: ["postId"],
      where: {
        postId: { in: postIds },
        OR: [
          { watchRatio: { gt: 0 } },
          { completed: true },
          { dwellMs: { gte: 1500 } },
        ],
      },
      _sum: { seenCount: true },
    });
    for (const g of groupedViews) {
      viewCountMap.set(g.postId, g._sum.seenCount ?? 0);
    }
  } catch {
    // gracefully ignore if post_impressions table is unavailable
  }

  const repostCountMap = new Map<string, number>();
  let repostedPostSet = new Set<string>();
  try {
    const repostDelegate = (prisma as unknown as Record<string, unknown>).repost as
      | {
          groupBy: (args: {
            by: ["postId"];
            where: { postId: { in: string[] } };
            _count: { _all: true };
          }) => Promise<Array<{ postId: string; _count: { _all: number } }>>;
          findMany: (args: {
            where: { userId: string; postId: { in: string[] } };
            select: { postId: true };
          }) => Promise<Array<{ postId: string }>>;
        }
      | undefined;
    if (repostDelegate && typeof repostDelegate.groupBy === "function") {
      const [groupedReposts, myReposts] = await Promise.all([
        repostDelegate.groupBy({
          by: ["postId"],
          where: { postId: { in: postIds } },
          _count: { _all: true },
        }),
        currentUserId
          ? repostDelegate.findMany({
              where: { userId: currentUserId, postId: { in: postIds } },
              select: { postId: true },
            })
          : Promise.resolve([]),
      ]);
      for (const r of groupedReposts) {
        repostCountMap.set(r.postId, r._count._all ?? 0);
      }
      repostedPostSet = new Set(myReposts.map((r) => r.postId));
    }
  } catch {
    // gracefully ignore if reposts table is unavailable
  }

  const taggedUsersMap = new Map<
    string,
    Array<{
      id: string;
      username: string;
      fullName: string;
      avatarUrl: string;
      x: number | null;
      y: number | null;
    }>
  >();
  const collaboratorsMap = new Map<
    string,
    Array<{
      id: string;
      username: string;
      fullName: string;
      avatarUrl: string;
      isVerified: boolean;
    }>
  >();
  try {
    const postTagDelegate = (prisma as unknown as {
      postTag?: {
        findMany: (args: Record<string, unknown>) => Promise<
          Array<{
            postId: string;
            role: "TAG" | "COLLABORATOR";
            x: number | null;
            y: number | null;
            user: {
              id: string;
              username: string;
              fullName: string;
              avatarUrl: string;
              isVerified: boolean;
            };
          }>
        >;
      };
    }).postTag;
    if (postTagDelegate && typeof postTagDelegate.findMany === "function") {
      const approvedTags = await postTagDelegate.findMany({
        where: {
          postId: { in: postIds },
          status: "APPROVED",
          ...(blockedIds.length > 0 ? { userId: { notIn: blockedIds } } : {}),
        },
        include: {
          user: {
            select: {
              id: true,
              username: true,
              fullName: true,
              avatarUrl: true,
              isVerified: true,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      });
      for (const row of approvedTags) {
        if (row.role === "COLLABORATOR") {
          const list = collaboratorsMap.get(row.postId) ?? [];
          list.push(row.user);
          collaboratorsMap.set(row.postId, list);
        } else {
          const list = taggedUsersMap.get(row.postId) ?? [];
          list.push({
            id: row.user.id,
            username: row.user.username,
            fullName: row.user.fullName,
            avatarUrl: row.user.avatarUrl,
            x: row.x,
            y: row.y,
          });
          taggedUsersMap.set(row.postId, list);
        }
      }
    }
  } catch {
    // gracefully ignore if post_tags table is unavailable
  }

  let likedPostSet = new Set<string>();
  let bookmarkedPostSet = new Set<string>();
  let followingSet = new Set<string>();
  let requestedSet = new Set<string>();
  let likedCommentSet = new Set<string>();

  if (currentUserId) {
    const commentIds = posts.flatMap((p) => p.comments.map((c) => c.id));
    const [myLikes, myBookmarks, myFollows, myFollowRequests, myCommentLikes] =
      await Promise.all([
        prisma.like.findMany({
          where: { userId: currentUserId, postId: { in: postIds } },
          select: { postId: true },
        }),
        prisma.bookmark.findMany({
          where: { userId: currentUserId, postId: { in: postIds } },
          select: { postId: true },
        }),
        authorIds.length > 0
          ? prisma.follow.findMany({
              where: { followerId: currentUserId, followingId: { in: authorIds } },
              select: { followingId: true },
            })
          : Promise.resolve([]),
        authorIds.length > 0
          ? prisma.followRequest.findMany({
              where: { requesterId: currentUserId, targetId: { in: authorIds } },
              select: { targetId: true },
            })
          : Promise.resolve([]),
        commentIds.length > 0
          ? prisma.commentLike.findMany({
              where: { userId: currentUserId, commentId: { in: commentIds } },
              select: { commentId: true },
            })
          : Promise.resolve([]),
      ]);

    likedPostSet = new Set(myLikes.map((l) => l.postId));
    bookmarkedPostSet = new Set(myBookmarks.map((b) => b.postId));
    followingSet = new Set(myFollows.map((f) => f.followingId));
    requestedSet = new Set(myFollowRequests.map((r) => r.targetId));
    likedCommentSet = new Set(myCommentLikes.map((cl) => cl.commentId));
  }

  const byId = new Map<string, PostDTO>();
  for (const post of posts) {
    const storyInfo = storyMap.get(post.authorId);
    const author: UserSummary & { isRequested: boolean } = {
      ...post.author,
      isFollowing: followingSet.has(post.authorId),
      isRequested: requestedSet.has(post.authorId),
      hasActiveStory: storyInfo?.hasActive ?? false,
      hasUnreadStory: storyInfo?.hasUnread ?? false,
    };

    const previewComments: CommentDTO[] = post.comments
      .slice()
      .reverse()
      .map((c) => ({
        id: c.id,
        postId: c.postId,
        parentId: c.parentId,
        content: c.content,
        createdAt: c.createdAt.toISOString(),
        author: c.author,
        likeCount: c._count.likes,
        isLiked: likedCommentSet.has(c.id),
        replyCount: c._count.replies,
      }));

    const rawPost = post as unknown as {
      status?: "PUBLISHED" | "DRAFT" | "SCHEDULED";
      scheduledAt?: Date | null;
    };
    const decodedFirst = decodeReelAltText(post.media[0]?.altText);
    byId.set(post.id, {
      id: post.id,
      type: post.type,
      status: rawPost.status ?? "PUBLISHED",
      scheduledAt: rawPost.scheduledAt ? rawPost.scheduledAt.toISOString() : null,
      caption: post.caption,
      location: post.location,
      aspectRatio: post.aspectRatio,
      audioName: post.audioName,
      reelOverlay: decodedFirst.reelOverlay,
      hideLikeCount: post.hideLikeCount,
      disableComments: post.disableComments,
      createdAt: post.createdAt.toISOString(),
      author,
      media: post.media.map((m, idx) => ({
        id: m.id,
        mediaUrl: m.mediaUrl,
        thumbnailUrl: m.thumbnailUrl,
        mediaType: m.mediaType,
        filterCss: m.filterCss,
        altText: idx === 0 ? decodedFirst.altText : m.altText,
        width: m.width,
        height: m.height,
        durationSec: m.durationSec,
        orderIndex: m.orderIndex,
      })),
      likeCount: post._count.likes,
      commentCount: post._count.comments,
      repostCount: repostCountMap.get(post.id) ?? 0,
      shareCount: post._count.sharedIn,
      viewCount: viewCountMap.get(post.id) ?? 0,
      isLiked: likedPostSet.has(post.id),
      isReposted: repostedPostSet.has(post.id),
      isBookmarked: bookmarkedPostSet.has(post.id),
      taggedUsers: taggedUsersMap.get(post.id) ?? [],
      collaborators: collaboratorsMap.get(post.id) ?? [],
      previewComments,
      likedByPreview: post.likes.map((l) => l.user.username),
      likedByAvatars: post.likes.slice(0, 2).map((l) => l.user.avatarUrl),
    });
  }

  return postIds.map((id) => byId.get(id)).filter((p): p is PostDTO => Boolean(p));
}
