import type { NotificationDTO } from "@/types/instagram";

export type NotifFilter =
  | "all"
  | "following"
  | "likes"
  | "comments"
  | "follows"
  | "tags"
  | "verified";

export type NotifTimeBucket =
  | "today"
  | "yesterday"
  | "thisWeek"
  | "thisMonth"
  | "earlier";

export interface AggregatedNotification {
  key: string;
  primary: NotificationDTO;
  actors: NotificationDTO["actor"][];
  count: number;
  isRead: boolean;
  latestCreatedAt: string;
}

export interface NotificationSection {
  bucket: NotifTimeBucket;
  items: AggregatedNotification[];
}

const BUCKET_ORDER: NotifTimeBucket[] = [
  "today",
  "yesterday",
  "thisWeek",
  "thisMonth",
  "earlier",
];

export function getTimeBucket(isoDate: string, nowDate: Date = new Date()): NotifTimeBucket {
  const ts = new Date(isoDate).getTime();
  const startOfToday = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  ).getTime();
  const dayMs = 24 * 3600 * 1000;

  if (ts >= startOfToday) return "today";
  if (ts >= startOfToday - dayMs) return "yesterday";
  if (ts >= startOfToday - 7 * dayMs) return "thisWeek";
  if (ts >= startOfToday - 30 * dayMs) return "thisMonth";
  return "earlier";
}

export function filterNotifications(
  items: NotificationDTO[],
  filter: NotifFilter
): NotificationDTO[] {
  if (filter === "all") return items;
  return items.filter((n) => {
    switch (filter) {
      case "following":
        return Boolean(n.actor.isFollowing);
      case "likes":
        return (
          n.type === "LIKE" ||
          n.type === "COMMENT_LIKE" ||
          n.type === "STORY_LIKE"
        );
      case "comments":
        return n.type === "COMMENT" || n.type === "REPLY";
      case "follows":
        return n.type === "FOLLOW";
      case "tags":
        return n.type === "MENTION";
      case "verified":
        return Boolean(n.actor.isVerified);
      default:
        return true;
    }
  });
}

function getAggregationKey(n: NotificationDTO): string | null {
  if (n.type === "LIKE" && n.post?.id) {
    return `LIKE:${n.post.id}`;
  }
  if (n.type === "COMMENT_LIKE" && n.comment?.id) {
    return `COMMENT_LIKE:${n.comment.id}`;
  }
  if (n.type === "STORY_LIKE") {
    return `STORY_LIKE:${n.post?.id || "story"}`;
  }
  return null;
}

export function groupAndAggregateNotifications(
  items: NotificationDTO[],
  nowDate: Date = new Date()
): NotificationSection[] {
  const buckets = new Map<NotifTimeBucket, NotificationDTO[]>();
  for (const b of BUCKET_ORDER) buckets.set(b, []);

  for (const item of items) {
    const bucket = getTimeBucket(item.createdAt, nowDate);
    buckets.get(bucket)!.push(item);
  }

  const sections: NotificationSection[] = [];
  for (const bucket of BUCKET_ORDER) {
    const rows = buckets.get(bucket)!;
    if (rows.length === 0) continue;

    const entries: AggregatedNotification[] = [];
    const groupMap = new Map<string, AggregatedNotification>();

    for (const n of rows) {
      const aggKey = getAggregationKey(n);
      if (!aggKey) {
        entries.push({
          key: n.id,
          primary: n,
          actors: [n.actor],
          count: 1,
          isRead: n.isRead,
          latestCreatedAt: n.createdAt,
        });
        continue;
      }

      const existing = groupMap.get(aggKey);
      if (!existing) {
        const entry: AggregatedNotification = {
          key: `${bucket}:${aggKey}`,
          primary: n,
          actors: [n.actor],
          count: 1,
          isRead: n.isRead,
          latestCreatedAt: n.createdAt,
        };
        groupMap.set(aggKey, entry);
        entries.push(entry);
      } else {
        if (!n.isRead) existing.isRead = false;
        if (!existing.actors.some((a) => a.id === n.actor.id)) {
          existing.actors.push(n.actor);
          existing.count = existing.actors.length;
        }
      }
    }

    if (entries.length > 0) {
      sections.push({ bucket, items: entries });
    }
  }

  return sections;
}
