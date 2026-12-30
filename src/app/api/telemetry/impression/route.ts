import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { handlePrismaRouteError, readJsonBody } from "@/lib/security";

const impressionEventSchema = z.object({
  postId: z.string().min(1).max(64),
  source: z.enum(["feed", "reels", "explore"]),
  dwellMs: z.number().finite().min(0).max(3_600_000).optional(),
  watchRatio: z.number().finite().min(0).max(1).optional(),
  completed: z.boolean().optional(),
});

const batchSchema = z.object({
  events: z.array(impressionEventSchema).max(20),
});

interface MergedEvent {
  postId: string;
  source: "feed" | "reels" | "explore";
  dwellMs: number;
  watchRatio: number;
  completed: boolean;
}

export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return new NextResponse(null, { status: 204 });
    }

    const body = await readJsonBody(req);
    const parsed = batchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid telemetry payload" },
        { status: 400 }
      );
    }

    if (parsed.data.events.length === 0) {
      return NextResponse.json({ ok: true, recorded: 0 });
    }

    // Merge duplicate (postId, source) events within the same batch
    const mergedMap = new Map<string, MergedEvent>();
    for (const ev of parsed.data.events) {
      const key = `${ev.postId}:${ev.source}`;
      const dwellMs = Math.round(ev.dwellMs ?? 0);
      const watchRatio = Math.max(0, Math.min(1, ev.watchRatio ?? 0));
      const completed = Boolean(ev.completed);
      const prev = mergedMap.get(key);
      if (prev) {
        prev.dwellMs = Math.max(prev.dwellMs, dwellMs);
        prev.watchRatio = Math.max(prev.watchRatio, watchRatio);
        prev.completed = prev.completed || completed;
      } else {
        mergedMap.set(key, {
          postId: ev.postId,
          source: ev.source,
          dwellMs,
          watchRatio,
          completed,
        });
      }
    }

    // Filter to existing post IDs so unknown IDs never trigger FK 500s
    const uniquePostIds = Array.from(new Set(Array.from(mergedMap.values()).map((e) => e.postId)));
    const existingPosts = await prisma.post.findMany({
      where: { id: { in: uniquePostIds } },
      select: { id: true },
    });
    const validPostIds = new Set(existingPosts.map((p) => p.id));

    const validEvents = Array.from(mergedMap.values()).filter((e) => validPostIds.has(e.postId));
    if (validEvents.length === 0) {
      return NextResponse.json({ ok: true, recorded: 0 });
    }

    const impressionDelegate = prisma.postImpression;
    const existingRows = await impressionDelegate.findMany({
      where: {
        userId,
        OR: validEvents.map((e) => ({ postId: e.postId, source: e.source })),
      },
      select: {
        id: true,
        postId: true,
        source: true,
        dwellMs: true,
        watchRatio: true,
        completed: true,
      },
    });

    const existingMap = new Map(existingRows.map((r) => [`${r.postId}:${r.source}`, r]));

    const results = await Promise.allSettled(
      validEvents.map(async (ev) => {
        const key = `${ev.postId}:${ev.source}`;
        const prev = existingMap.get(key);
        if (prev) {
          await impressionDelegate.update({
            where: { id: prev.id },
            data: {
              dwellMs: Math.max(prev.dwellMs, ev.dwellMs),
              watchRatio: Math.max(prev.watchRatio, ev.watchRatio),
              completed: prev.completed || ev.completed,
              seenCount: { increment: 1 },
            },
          });
          return true;
        }
        try {
          await impressionDelegate.create({
            data: {
              userId,
              postId: ev.postId,
              source: ev.source,
              dwellMs: ev.dwellMs,
              watchRatio: ev.watchRatio,
              completed: ev.completed,
              seenCount: 1,
            },
          });
          return true;
        } catch (err) {
          // Concurrent insert race: fallback to safe update
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
            const raceRow = await impressionDelegate.findUnique({
              where: {
                userId_postId_source: {
                  userId,
                  postId: ev.postId,
                  source: ev.source,
                },
              },
              select: { id: true, dwellMs: true, watchRatio: true, completed: true },
            });
            if (raceRow) {
              await impressionDelegate.update({
                where: { id: raceRow.id },
                data: {
                  dwellMs: Math.max(raceRow.dwellMs, ev.dwellMs),
                  watchRatio: Math.max(raceRow.watchRatio, ev.watchRatio),
                  completed: raceRow.completed || ev.completed,
                  seenCount: { increment: 1 },
                },
              });
              return true;
            }
          }
          throw err;
        }
      })
    );

    const recorded = results.filter((r) => r.status === "fulfilled").length;
    return NextResponse.json({ ok: true, recorded });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      (err.code === "P2021" || err.code === "P2022")
    ) {
      return NextResponse.json({ ok: true, recorded: 0 });
    }
    return handlePrismaRouteError(err, "Failed to record impressions");
  }
}
