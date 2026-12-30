import type { Prisma } from "@prisma/client";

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
