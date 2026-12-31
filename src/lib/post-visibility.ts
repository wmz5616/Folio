import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

let lastPromoteCheckMs = 0;
let promoteInFlight: Promise<number> | null = null;

/**
 * Promotes any SCHEDULED posts whose scheduledAt <= now to PUBLISHED
 * and aligns their createdAt to scheduledAt so they appear at the top of feeds/profiles.
 * Throttled in-memory to run at most once every 5 seconds.
 */
export async function promoteDueScheduledPosts(force = false): Promise<number> {
  const nowMs = Date.now();
  if (!force && nowMs - lastPromoteCheckMs < 5_000) {
    return 0;
  }
  if (promoteInFlight) {
    return promoteInFlight;
  }
  lastPromoteCheckMs = nowMs;
  promoteInFlight = (async () => {
    try {
      const now = new Date();
      const duePosts = (await prisma.post.findMany({
        where: {
          status: "SCHEDULED",
          scheduledAt: { lte: now },
        } as never,
        select: { id: true, scheduledAt: true } as never,
        take: 50,
      })) as Array<{ id: string; scheduledAt: Date | null }>;

      if (duePosts.length === 0) return 0;

      await Promise.all(
        duePosts.map((p) =>
          prisma.post.update({
            where: { id: p.id },
            data: {
              status: "PUBLISHED",
              createdAt: p.scheduledAt ?? now,
              scheduledAt: null,
            } as never,
          })
        )
      );
      return duePosts.length;
    } catch {
      return 0;
    } finally {
      promoteInFlight = null;
    }
  })();
  return promoteInFlight;
}

/**
 * Visibility filter for public feeds (Feed / Reels / Explore / Profile).
 * A post is visible iff:
 * - status is PUBLISHED, OR
 * - status is SCHEDULED and scheduledAt <= now (auto go-live without external cron).
 */
export function publishedPostWhere(now: Date = new Date()): Prisma.PostWhereInput {
  return {
    OR: [
      { status: "PUBLISHED" },
      {
        AND: [{ status: "SCHEDULED" }, { scheduledAt: { lte: now } }],
      },
    ],
  } as unknown as Prisma.PostWhereInput;
}

export function isPostPubliclyVisible(
  post: { status?: string | null; scheduledAt?: Date | string | null },
  now: Date = new Date()
): boolean {
  const status = post.status ?? "PUBLISHED";
  if (status === "PUBLISHED") return true;
  if (status === "SCHEDULED" && post.scheduledAt) {
    const dt =
      post.scheduledAt instanceof Date
        ? post.scheduledAt
        : new Date(post.scheduledAt);
    return Number.isFinite(dt.getTime()) && dt.getTime() <= now.getTime();
  }
  return false;
}
