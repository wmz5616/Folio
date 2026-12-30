import { NextResponse } from "next/server";
import { z } from "zod";
import { MediaType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import {
  getBidirectionalBlockedIds,
  handlePrismaRouteError,
  isSafeBgGradient,
  isSafeMediaUrl,
  readJsonBody,
} from "@/lib/security";
import { buildUserRankingProfile, scoreStoryGroup } from "@/lib/ranking";
import type {
  StoryGroupDTO,
  StoryInteractionsSummary,
  StoryOverlayData,
  StoryQuestionAnswer,
  UserSettingsData,
} from "@/types/instagram";

const storyOverlaySchema = z
  .object({
    texts: z
      .array(
        z.object({
          id: z.string().max(80),
          text: z.string().max(300),
          x: z.number().min(0).max(1),
          y: z.number().min(0).max(1),
          color: z.string().max(32),
          style: z.enum(["modern", "serif", "mono", "neon"]),
          hasBg: z.boolean(),
        })
      )
      .max(20)
      .default([]),
    stickers: z
      .array(
        z.object({
          id: z.string().max(80),
          kind: z.enum(["emoji", "poll", "question", "location", "time", "mention", "music"]),
          x: z.number().min(0).max(1),
          y: z.number().min(0).max(1),
          primary: z.string().max(160),
          secondary: z.string().max(120).optional(),
          tertiary: z.string().max(120).optional(),
        })
      )
      .max(20)
      .default([]),
    strokes: z
      .array(
        z.object({
          points: z.array(z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) })).max(500),
          color: z.string().max(32),
          size: z.number().min(1).max(40),
          neon: z.boolean(),
        })
      )
      .max(40)
      .default([]),
    filterCss: z.string().max(240).optional(),
  })
  .optional();

const createStorySchema = z.object({
  mediaUrl: z.string().min(1).max(500),
  mediaType: z.enum(["IMAGE", "VIDEO"]).default("IMAGE"),
  caption: z.string().max(300).optional(),
  bgGradient: z.string().max(240).optional(),
  overlays: storyOverlaySchema,
});

interface RawStoryInteractions {
  polls?: Record<string, { votes?: Record<string, "A" | "B"> }>;
  questions?: Record<string, { answers?: StoryQuestionAnswer[] }>;
}

function summarizeStoryInteractions(
  raw: unknown,
  currentUserId: string | null,
  isAuthor: boolean
): StoryInteractionsSummary | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const parsed = raw as RawStoryInteractions;
  const polls: StoryInteractionsSummary["polls"] = {};
  const questions: StoryInteractionsSummary["questions"] = {};

  if (parsed.polls && typeof parsed.polls === "object") {
    for (const [stickerId, entry] of Object.entries(parsed.polls)) {
      const votes = entry?.votes && typeof entry.votes === "object" ? entry.votes : {};
      let countA = 0;
      let countB = 0;
      for (const v of Object.values(votes)) {
        if (v === "A") countA += 1;
        else if (v === "B") countB += 1;
      }
      const myVote = currentUserId && (votes[currentUserId] === "A" || votes[currentUserId] === "B")
        ? votes[currentUserId]
        : null;
      polls[stickerId] = { countA, countB, myVote };
    }
  }

  if (parsed.questions && typeof parsed.questions === "object") {
    for (const [stickerId, entry] of Object.entries(parsed.questions)) {
      const answers = Array.isArray(entry?.answers) ? entry.answers : [];
      const myEntry = currentUserId
        ? answers.find((a) => a.userId === currentUserId)
        : undefined;
      questions[stickerId] = {
        answerCount: answers.length,
        myAnswer: myEntry?.text ?? null,
        ...(isAuthor ? { answers } : {}),
      };
    }
  }

  return { polls, questions };
}

export async function GET() {
  try {
    const currentUserId = await getCurrentUserId();
    const now = new Date();

    const blockedSet = await getBidirectionalBlockedIds(currentUserId);
    const blockedIds = Array.from(blockedSet);

    let authorWhere: Record<string, unknown> = {
      author: { isPrivate: false },
    };
    if (currentUserId) {
      const follows = await prisma.follow.findMany({
        where: { followerId: currentUserId },
        select: { followingId: true },
      });
      const allowedFollowIds = [currentUserId, ...follows.map((f) => f.followingId)].filter(
        (id) => !blockedSet.has(id)
      );
      if (follows.length > 0) {
        authorWhere = { authorId: { in: allowedFollowIds } };
      } else {
        authorWhere = {
          ...(blockedIds.length > 0 ? { authorId: { notIn: blockedIds } } : {}),
          OR: [{ author: { isPrivate: false } }, { authorId: currentUserId }],
        };
      }
    }

    const stories = await prisma.story.findMany({
      where: {
        expiresAt: { gt: now },
        ...authorWhere,
      },
      orderBy: { createdAt: "asc" },
      include: {
        author: {
          select: {
            id: true,
            username: true,
            fullName: true,
            avatarUrl: true,
            isVerified: true,
            settingsJson: true,
          },
        },
        _count: { select: { views: true } },
        views: currentUserId
          ? {
              where: { viewerId: currentUserId },
              select: { id: true, liked: true },
            }
          : false,
      },
    });

    const groupMap = new Map<string, StoryGroupDTO>();
    for (const s of stories) {
      if (currentUserId && s.authorId !== currentUserId) {
        const authorSettings = (s.author.settingsJson || {}) as UserSettingsData;
        if (
          Array.isArray(authorSettings.hiddenStoryUserIds) &&
          authorSettings.hiddenStoryUserIds.includes(currentUserId)
        ) {
          continue;
        }
      }

      const viewerRecord = Array.isArray(s.views) ? s.views[0] : undefined;
      const isViewed = Boolean(viewerRecord);
      const isLiked = Boolean(viewerRecord?.liked);

      let group = groupMap.get(s.authorId);
      if (!group) {
        group = {
          user: {
            id: s.author.id,
            username: s.author.username,
            fullName: s.author.fullName,
            avatarUrl: s.author.avatarUrl,
            isVerified: s.author.isVerified,
          },
          hasUnread: false,
          stories: [],
        };
        groupMap.set(s.authorId, group);
      }

      if (!isViewed) group.hasUnread = true;
      const isAuthor = Boolean(currentUserId && s.authorId === currentUserId);
      group.stories.push({
        id: s.id,
        mediaUrl: s.mediaUrl,
        mediaType: s.mediaType,
        caption: s.caption,
        bgGradient: s.bgGradient,
        overlays: (s.overlaysJson as StoryOverlayData | null) ?? null,
        interactions: summarizeStoryInteractions(s.interactionsJson, currentUserId, isAuthor),
        createdAt: s.createdAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        isViewed,
        isLiked,
        viewCount: s._count.views,
      });
    }

    const profile = await buildUserRankingProfile(currentUserId);
    const nowMs = now.getTime();
    const scoreByUser = new Map<string, number>();
    for (const g of groupMap.values()) {
      const latest = g.stories[g.stories.length - 1]?.createdAt;
      const meta = scoreStoryGroup(
        {
          userId: g.user.id,
          hasUnread: g.hasUnread,
          isCloseFriend: profile.closeFriendIds.has(g.user.id),
          latestCreatedAt: latest,
          storyCount: g.stories.length,
        },
        profile,
        { now: nowMs }
      );
      scoreByUser.set(g.user.id, meta.score);
    }

    const groups = Array.from(groupMap.values()).sort((a, b) => {
      if (currentUserId && a.user.id === currentUserId) return -1;
      if (currentUserId && b.user.id === currentUserId) return 1;
      const diff = (scoreByUser.get(b.user.id) ?? 0) - (scoreByUser.get(a.user.id) ?? 0);
      if (diff !== 0) return diff;
      if (a.hasUnread !== b.hasUnread) return a.hasUnread ? -1 : 1;
      return 0;
    });

    return NextResponse.json({ groups });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to load stories");
  }
}

export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await readJsonBody(req);
    const parsed = createStorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid story payload" }, { status: 400 });
    }

    if (!isSafeMediaUrl(parsed.data.mediaUrl, false)) {
      return NextResponse.json({ error: "Invalid story media URL" }, { status: 400 });
    }
    if (parsed.data.bgGradient && !isSafeBgGradient(parsed.data.bgGradient)) {
      return NextResponse.json({ error: "Invalid background gradient" }, { status: 400 });
    }

    const expiresAt = new Date(Date.now() + 24 * 3600 * 1000);
    const story = await prisma.story.create({
      data: {
        authorId: userId,
        mediaUrl: parsed.data.mediaUrl.trim(),
        mediaType: parsed.data.mediaType as MediaType,
        caption: parsed.data.caption?.trim() || null,
        bgGradient: parsed.data.bgGradient?.trim() || null,
        overlaysJson: parsed.data.overlays
          ? (parsed.data.overlays as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        expiresAt,
      },
    });

    return NextResponse.json({ story }, { status: 201 });
  } catch (err) {
    return handlePrismaRouteError(err, "Failed to create story");
  }
}
