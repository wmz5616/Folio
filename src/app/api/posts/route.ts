import { NextResponse } from "next/server";
import { z } from "zod";
import { PostType, MediaType, NotificationType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { serializePosts } from "@/lib/serializers";
import { extractHashtags } from "@/lib/format";
import { emitRealtimeEvent } from "@/lib/realtime";
import { promoteDueScheduledPosts, publishedPostWhere } from "@/lib/post-visibility";
import { evaluateNotificationDelivery } from "@/lib/settings-enforcer";
import {
  readJsonBody,
  isSafeMediaUrl,
  isSafeCssFilter,
  getBidirectionalBlockedIds,
  handlePrismaRouteError,
} from "@/lib/security";
import {
  buildUserRankingProfile,
  mmrRerank,
  parseRankCursor,
  rankPaginate,
  scoreFeedCandidate,
} from "@/lib/ranking";
import type { RankingDebugMeta } from "@/lib/ranking";
import type { PostDTO } from "@/types/instagram";

const createPostSchema = z.object({
  type: z.enum(["POST", "CAROUSEL", "REEL"]).optional(),
  caption: z.string().max(2200).optional().default(""),
  location: z.string().max(120).optional().default(""),
  aspectRatio: z.string().max(20).optional().default("1:1"),
  audioName: z.string().max(120).optional(),
  hideLikeCount: z.boolean().optional().default(false),
  disableComments: z.boolean().optional().default(false),
  status: z.enum(["PUBLISHED", "DRAFT", "SCHEDULED"]).optional().default("PUBLISHED"),
  scheduledAt: z.string().datetime().nullable().optional(),
  taggedUsers: z
    .array(
      z.object({
        username: z.string().min(1).max(60),
        x: z.number().min(0).max(100).optional(),
        y: z.number().min(0).max(100).optional(),
      })
    )
    .max(20)
    .optional()
    .default([]),
  collaboratorUsernames: z.array(z.string().min(1).max(60)).max(5).optional().default([]),
  media: z
    .array(
      z.object({
        mediaUrl: z
          .string()
          .min(1)
          .max(500)
          .refine((u) => isSafeMediaUrl(u), "Invalid media URL"),
        thumbnailUrl: z
          .string()
          .max(500)
          .nullable()
          .optional()
          .refine((u) => !u || isSafeMediaUrl(u), "Invalid thumbnail URL"),
        mediaType: z.enum(["IMAGE", "VIDEO"]).default("IMAGE"),
        filterCss: z
          .string()
          .max(200)
          .nullable()
          .optional()
          .refine((css) => isSafeCssFilter(css), "Invalid filter CSS"),
        altText: z.string().max(300).nullable().optional(),
        width: z.number().int().min(1).max(10000).optional().default(1080),
        height: z.number().int().min(1).max(10000).optional().default(1080),
        durationSec: z.number().min(0).max(3600).nullable().optional(),
      })
    )
    .min(1, "At least one media file is required")
    .max(10),
});

export async function GET(req: Request) {
  try {
    await promoteDueScheduledPosts();
    const { searchParams } = new URL(req.url);
    const mode = searchParams.get("mode") || "feed"; // "feed" | "for_you" | "following" | "all"
    const cursor = searchParams.get("cursor");
    const wantDebug =
      process.env.NODE_ENV === "development" && searchParams.get("debug") === "1";
    const parsedLimit = Number(searchParams.get("limit"));
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.min(30, Math.max(1, Math.floor(parsedLimit)))
      : 12;

    const currentUserId = await getCurrentUserId();
    const blockedIds = await getBidirectionalBlockedIds(currentUserId);
    const blockedArr = Array.from(blockedIds);

    let followedIds: string[] = [];
    if (currentUserId) {
      const follows = await prisma.follow.findMany({
        where: { followerId: currentUserId },
        select: { followingId: true },
      });
      followedIds = follows.map((f) => f.followingId).filter((id) => !blockedIds.has(id));
    }

    const visibilityClause: Prisma.PostWhereInput = currentUserId
      ? {
          OR: [
            { authorId: currentUserId },
            { authorId: { in: followedIds } },
            { author: { isPrivate: false } },
          ],
        }
      : { author: { isPrivate: false } };

    const andClauses: Prisma.PostWhereInput[] = [publishedPostWhere(), visibilityClause];
    if (blockedArr.length > 0) {
      andClauses.push({ authorId: { notIn: blockedArr } });
    }

    const isRankedMode = mode === "for_you" || mode === "all" || mode === "feed";

    if ((mode === "following" || mode === "feed") && currentUserId) {
      if (mode === "following" || followedIds.length > 0) {
        andClauses.push({ authorId: { in: [currentUserId, ...followedIds] } });
      }
    }

    const where: Prisma.PostWhereInput = { AND: andClauses };

    if (!isRankedMode) {
      // Strictly chronological mode ("following")
      let rows: Array<{ id: string }>;
      try {
        rows = await prisma.post.findMany({
          where,
          take: limit + 1,
          ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
          orderBy: { createdAt: "desc" },
          select: { id: true },
        });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") {
          return NextResponse.json({ posts: [], nextCursor: null });
        }
        throw e;
      }

      const hasMore = rows.length > limit;
      const pageRows = hasMore ? rows.slice(0, limit) : rows;
      const posts = await serializePosts(
        pageRows.map((r) => r.id),
        currentUserId
      );

      return NextResponse.json({
        posts,
        nextCursor: hasMore ? pageRows[pageRows.length - 1]?.id : null,
      });
    }

    // Ranked multi-stage pipeline: bounded recall -> affinity/scoring -> MMR rerank -> stable cursor paginate
    const parsedCursor = parseRankCursor(cursor);
    const hourBucket = Math.floor(Date.now() / 3_600_000);
    const seed = parsedCursor.seed ?? `f:${currentUserId || "anon"}:${hourBucket}`;

    const [profile, candidates] = await Promise.all([
      buildUserRankingProfile(currentUserId),
      prisma.post.findMany({
        where,
        take: 300,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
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
    ]);

    const nowMs = Date.now();
    const filtered = candidates.filter((c) => !profile.negativePostIds.has(c.id));

    const scored = filtered.map((c) => {
      const tags = c.hashtags.map((h) => h.hashtag.name.toLowerCase());
      const meta = scoreFeedCandidate(
        {
          id: c.id,
          authorId: c.authorId,
          type: c.type,
          createdAt: c.createdAt,
          isVerified: c.author.isVerified,
          counts: {
            likes: c._count.likes,
            comments: c._count.comments,
            bookmarks: c._count.bookmarks,
            shares: c._count.sharedIn,
          },
          hashtags: tags,
        },
        profile,
        { now: nowMs, seed }
      );
      return {
        item: { id: c.id, authorId: c.authorId, tags },
        meta,
      };
    });

    const reranked = mmrRerank(scored, {
      lambda: 0.72,
      authorRepeatPenalty: 0.45,
      maxPerAuthorWindow: 1,
      windowSize: 3,
      getAuthorId: (x) => x.authorId,
      getTags: (x) => new Set(x.tags),
    });

    const paginated = rankPaginate(reranked, cursor, limit, seed);
    const pageIds = paginated.page.map((entry) => entry.item.id);
    const serializedPosts = await serializePosts(pageIds, currentUserId);

    const posts: PostDTO[] = wantDebug
      ? serializedPosts.map((p, idx) => {
          const meta: RankingDebugMeta | undefined = paginated.page[idx]?.meta;
          return meta ? { ...p, rankingMeta: meta } : p;
        })
      : serializedPosts;

    return NextResponse.json({
      posts,
      nextCursor: paginated.nextCursor,
    });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to load posts");
  }
}

export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await readJsonBody(req);
    const parsed = createPostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid post data" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const inferredType: PostType =
      data.type ??
      (data.media.length > 1
        ? PostType.CAROUSEL
        : data.media[0].mediaType === "VIDEO"
        ? PostType.REEL
        : PostType.POST);

    let resolvedStatus: "PUBLISHED" | "DRAFT" | "SCHEDULED" = data.status ?? "PUBLISHED";
    let resolvedScheduledAt: Date | null = null;
    if (resolvedStatus === "SCHEDULED") {
      if (!data.scheduledAt) {
        return NextResponse.json(
          { error: "scheduledAt is required for scheduled posts" },
          { status: 400 }
        );
      }
      const dt = new Date(data.scheduledAt);
      const nowMs = Date.now();
      if (!Number.isFinite(dt.getTime()) || dt.getTime() <= nowMs) {
        return NextResponse.json(
          { error: "Scheduled time must be in the future" },
          { status: 400 }
        );
      }
      if (dt.getTime() - nowMs > 75 * 24 * 60 * 60 * 1000) {
        return NextResponse.json(
          { error: "Cannot schedule more than 75 days in advance" },
          { status: 400 }
        );
      }
      resolvedScheduledAt = dt;
    }

    const post = await prisma.post.create({
      data: ({
        authorId: userId,
        type: inferredType,
        status: resolvedStatus,
        scheduledAt: resolvedScheduledAt,
        caption: data.caption?.trim() || null,
        location: data.location?.trim() || null,
        aspectRatio: data.aspectRatio,
        audioName: data.audioName?.trim() || null,
        hideLikeCount: data.hideLikeCount,
        disableComments: data.disableComments,
        media: {
          create: data.media.map((m, idx) => ({
            mediaUrl: m.mediaUrl,
            thumbnailUrl: m.thumbnailUrl ?? null,
            mediaType: m.mediaType as MediaType,
            filterCss: m.filterCss ?? null,
            altText: m.altText ?? null,
            width: m.width,
            height: m.height,
            durationSec: m.durationSec ?? null,
            orderIndex: idx,
          })),
        },
      }) as never,
      select: { id: true },
    });

    const hashtags = extractHashtags(data.caption).slice(0, 30);
    for (const name of hashtags) {
      const tag = await prisma.hashtag.upsert({
        where: { name },
        update: {},
        create: { name },
      });
      await prisma.postHashtag.upsert({
        where: { postId_hashtagId: { postId: post.id, hashtagId: tag.id } },
        update: {},
        create: { postId: post.id, hashtagId: tag.id },
      });
    }

    // Parse @mentions from caption + persist PostTag (TAG & COLLABORATOR) + emit MENTION notifications
    const mentionMatches = (data.caption || "").match(/@([a-zA-Z0-9._]+)/g) || [];
    const mentionUsernames = Array.from(
      new Set(mentionMatches.map((m) => m.slice(1).trim()).filter(Boolean))
    ).slice(0, 20);
    const taggedEntries = (data.taggedUsers || []).map((t) => ({
      username: t.username.replace(/^@/, "").trim(),
      x: typeof t.x === "number" ? t.x : 50,
      y: typeof t.y === "number" ? t.y : 50,
    }));
    const collabNames = Array.from(
      new Set(
        (data.collaboratorUsernames || [])
          .map((u) => u.replace(/^@/, "").trim())
          .filter(Boolean)
      )
    );

    const allTargetUsernames = Array.from(
      new Set([
        ...mentionUsernames,
        ...taggedEntries.map((t) => t.username),
        ...collabNames,
      ])
    ).filter(Boolean);

    if (allTargetUsernames.length > 0) {
      const blockedSet = await getBidirectionalBlockedIds(userId);
      const targetUsers = await prisma.user.findMany({
        where: { username: { in: allTargetUsernames } },
        select: { id: true, username: true },
      });
      const byLower = new Map(
        targetUsers
          .filter((u) => u.id !== userId && !blockedSet.has(u.id))
          .map((u) => [u.username.toLowerCase(), u])
      );

      const postTagDelegate = (prisma as unknown as {
        postTag?: {
          upsert: (args: Record<string, unknown>) => Promise<unknown>;
        };
      }).postTag;

      const notifiedUserIds = new Set<string>();

      if (postTagDelegate) {
        for (const entry of taggedEntries) {
          const target = byLower.get(entry.username.toLowerCase());
          if (!target) continue;
          try {
            await postTagDelegate.upsert({
              where: {
                postId_userId_role: {
                  postId: post.id,
                  userId: target.id,
                  role: "TAG",
                },
              },
              update: { x: entry.x, y: entry.y },
              create: {
                postId: post.id,
                userId: target.id,
                role: "TAG",
                status: "PENDING",
                x: entry.x,
                y: entry.y,
              },
            });
            notifiedUserIds.add(target.id);
          } catch {
            // gracefully ignore if table not ready
          }
        }

        for (const uname of collabNames) {
          const target = byLower.get(uname.toLowerCase());
          if (!target) continue;
          try {
            await postTagDelegate.upsert({
              where: {
                postId_userId_role: {
                  postId: post.id,
                  userId: target.id,
                  role: "COLLABORATOR",
                },
              },
              update: {},
              create: {
                postId: post.id,
                userId: target.id,
                role: "COLLABORATOR",
                status: "PENDING",
              },
            });
            notifiedUserIds.add(target.id);
          } catch {
            // gracefully ignore if table not ready
          }
        }
      }

      for (const uname of mentionUsernames) {
        const target = byLower.get(uname.toLowerCase());
        if (target) notifiedUserIds.add(target.id);
      }

      if (resolvedStatus === "PUBLISHED") {
        for (const recipientId of notifiedUserIds) {
          try {
            const delivery = await evaluateNotificationDelivery(recipientId, "MENTION");
            if (!delivery.createRecord) continue;
            await prisma.notification.create({
              data: {
                recipientId,
                actorId: userId,
                type: NotificationType.MENTION,
                postId: post.id,
              },
            });
            if (delivery.emitRealtime) {
              emitRealtimeEvent({
                type: "notification",
                recipientId,
                payload: { postId: post.id },
              });
            }
          } catch {
            // ignore duplicate/transient errors
          }
        }
      }
    }

    const [serialized] = await serializePosts([post.id], userId);
    return NextResponse.json({ post: serialized }, { status: 201 });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to create post");
  }
}
