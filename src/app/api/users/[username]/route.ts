import { NextResponse } from "next/server";
import { PostType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { serializePosts, getActiveStoryUserMap } from "@/lib/serializers";
import { getVisibleNoteForViewer } from "@/lib/notes";
import {
  getBidirectionalBlockedIds,
  handlePrismaRouteError,
  isBlockedBetween,
  safeDecodeURIComponent,
} from "@/lib/security";
import type { UserSettingsData } from "@/types/instagram";

export async function GET(
  _req: Request,
  context: { params: Promise<{ username: string }> }
) {
  try {
    const { username } = await context.params;
    const decodedUsername = safeDecodeURIComponent(username);
    if (!decodedUsername) {
      return NextResponse.json({ error: "Invalid username" }, { status: 400 });
    }
    const currentUserId = await getCurrentUserId();

    const user = await prisma.user.findUnique({
      where: { username: decodedUsername },
      select: {
        id: true,
        username: true,
        fullName: true,
        bio: true,
        website: true,
        avatarUrl: true,
        isVerified: true,
        isPrivate: true,
        settingsJson: true,
        createdAt: true,
        _count: {
          select: {
            posts: true,
            followers: true,
            following: true,
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const isSelf = currentUserId === user.id;

    if (currentUserId && !isSelf) {
      const blocked = await isBlockedBetween(currentUserId, user.id);
      if (blocked) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }
    }

    const [followRow, followReqRow, blockedSet] = await Promise.all([
      currentUserId && !isSelf
        ? prisma.follow.findUnique({
            where: {
              followerId_followingId: {
                followerId: currentUserId,
                followingId: user.id,
              },
            },
          })
        : Promise.resolve(null),
      currentUserId && !isSelf
        ? prisma.followRequest.findUnique({
            where: {
              requesterId_targetId: {
                requesterId: currentUserId,
                targetId: user.id,
              },
            },
          })
        : Promise.resolve(null),
      getBidirectionalBlockedIds(currentUserId),
    ]);

    const canViewContent = isSelf || !user.isPrivate || Boolean(followRow);
    const blockedIds = Array.from(blockedSet);

    const myFollowRows = currentUserId
      ? await prisma.follow.findMany({
          where: { followerId: currentUserId },
          select: { followingId: true },
        })
      : [];
    const viewerFollowingIds = myFollowRows
      .map((f) => f.followingId)
      .filter((id) => !blockedSet.has(id));

    const taggedWhere: Prisma.PostWhereInput = {
      ...(blockedIds.length > 0 ? { authorId: { notIn: blockedIds } } : {}),
      caption: { contains: `@${user.username}` },
      OR: [
        { author: { isPrivate: false } },
        ...(currentUserId
          ? [
              { authorId: currentUserId },
              ...(viewerFollowingIds.length > 0
                ? [{ authorId: { in: viewerFollowingIds } }]
                : []),
            ]
          : []),
      ],
    };

    const [storyMap, userPostRows, savedRows, taggedRows, activeNote] = await Promise.all([
      canViewContent
        ? getActiveStoryUserMap([user.id], currentUserId)
        : Promise.resolve(new Map<string, { hasActive: boolean; hasUnread: boolean }>()),
      canViewContent
        ? prisma.post.findMany({
            where: { authorId: user.id },
            orderBy: { createdAt: "desc" },
            select: { id: true, type: true },
          })
        : Promise.resolve([]),
      isSelf
        ? prisma.bookmark.findMany({
            where: { userId: user.id },
            orderBy: { createdAt: "desc" },
            select: { postId: true },
          })
        : Promise.resolve([]),
      canViewContent
        ? prisma.post.findMany({
            where: taggedWhere,
            orderBy: { createdAt: "desc" },
            take: 60,
            select: { id: true, caption: true },
          })
        : Promise.resolve([]),
      canViewContent
        ? getVisibleNoteForViewer({
            viewerId: currentUserId,
            targetUser: user,
          })
        : Promise.resolve(null),
    ]);

    let mutualFollowers: { username: string; avatarUrl: string }[] = [];
    if (currentUserId && !isSelf && myFollowRows.length > 0) {
      const myFollowingIds = myFollowRows.map((f) => f.followingId);
      const mutualRows = await prisma.follow.findMany({
        where: {
          followingId: user.id,
          followerId: { in: myFollowingIds },
        },
        take: 4,
        include: {
          follower: { select: { username: true, avatarUrl: true } },
        },
      });
      mutualFollowers = mutualRows.map((m) => m.follower);
    }

    // Apply pinned posts ordering (up to 3 pinned posts from settingsJson)
    const userSettings = ((user.settingsJson as UserSettingsData | null) || {}) as UserSettingsData;
    const pinnedIds = Array.isArray(userSettings.pinnedPostIds)
      ? userSettings.pinnedPostIds.filter((id): id is string => typeof id === "string")
      : [];
    const pinnedSet = new Set(pinnedIds);

    const existingPostIdSet = new Set(userPostRows.map((p) => p.id));
    const orderedPinnedIds = pinnedIds.filter((id) => existingPostIdSet.has(id));
    const nonPinnedIds = userPostRows
      .filter((p) => !pinnedSet.has(p.id))
      .map((p) => p.id);
    const allPostIds = [...orderedPinnedIds, ...nonPinnedIds];

    const reelIds = userPostRows.filter((p) => p.type === PostType.REEL).map((p) => p.id);
    const savedIds = savedRows.map((s) => s.postId);

    // Ensure exact @username token match (avoid @anna matching @annabelle)
    const escapedUsername = user.username.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const mentionRegex = new RegExp(`@${escapedUsername}(?![a-zA-Z0-9._])`, "i");
    const taggedIds = taggedRows
      .filter((r) => r.caption && mentionRegex.test(r.caption))
      .map((r) => r.id);

    const [rawPosts, reels, saved, tagged] = await Promise.all([
      serializePosts(allPostIds, currentUserId),
      serializePosts(reelIds, currentUserId),
      isSelf ? serializePosts(savedIds, currentUserId) : Promise.resolve([]),
      serializePosts(taggedIds, currentUserId),
    ]);

    const posts = rawPosts.map((p) =>
      pinnedSet.has(p.id) ? { ...p, isPinned: true } : p
    );

    const storyInfo = storyMap.get(user.id);

    return NextResponse.json({
      profile: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        bio: user.bio,
        website: user.website,
        avatarUrl: user.avatarUrl,
        isVerified: user.isVerified,
        isPrivate: user.isPrivate,
        isPrivateRestricted: !canViewContent,
        isSelf,
        isFollowing: Boolean(followRow),
        isRequested: Boolean(followReqRow),
        hasActiveStory: storyInfo?.hasActive ?? false,
        hasUnreadStory: storyInfo?.hasUnread ?? false,
        postCount: user._count.posts,
        followerCount: user._count.followers,
        followingCount: user._count.following,
        mutualFollowers,
        activeNote,
      },
      posts,
      reels,
      saved,
      tagged,
    });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to load profile");
  }
}
