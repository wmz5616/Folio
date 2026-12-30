import { prisma } from "./prisma";
import { getBidirectionalBlockedIds } from "./security";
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
    const groupedViews = await prisma.postImpression.groupBy({
      by: ["postId"],
      where: { postId: { in: postIds } },
      _sum: { seenCount: true },
    });
    for (const g of groupedViews) {
      viewCountMap.set(g.postId, g._sum.seenCount ?? 0);
    }
  } catch {
    // gracefully ignore if post_impressions table is unavailable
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

    byId.set(post.id, {
      id: post.id,
      type: post.type,
      caption: post.caption,
      location: post.location,
      aspectRatio: post.aspectRatio,
      audioName: post.audioName,
      hideLikeCount: post.hideLikeCount,
      disableComments: post.disableComments,
      createdAt: post.createdAt.toISOString(),
      author,
      media: post.media.map((m) => ({
        id: m.id,
        mediaUrl: m.mediaUrl,
        thumbnailUrl: m.thumbnailUrl,
        mediaType: m.mediaType,
        filterCss: m.filterCss,
        altText: m.altText,
        width: m.width,
        height: m.height,
        durationSec: m.durationSec,
        orderIndex: m.orderIndex,
      })),
      likeCount: post._count.likes,
      commentCount: post._count.comments,
      shareCount: post._count.sharedIn,
      viewCount: viewCountMap.get(post.id) ?? 0,
      isLiked: likedPostSet.has(post.id),
      isBookmarked: bookmarkedPostSet.has(post.id),
      previewComments,
      likedByPreview: post.likes.map((l) => l.user.username),
      likedByAvatars: post.likes.slice(0, 2).map((l) => l.user.avatarUrl),
    });
  }

  return postIds.map((id) => byId.get(id)).filter((p): p is PostDTO => Boolean(p));
}
