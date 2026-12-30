export interface RankingDebugMeta {
  score: number;
  reasons: string[];
  breakdown?: Record<string, number>;
}

export interface ImpressionSummary {
  dwellMs: number;
  watchRatio: number;
  completed: boolean;
  seenCount: number;
  lastSeenAt: Date;
}

export interface UserRankingProfile {
  userId: string | null;
  followingIds: Set<string>;
  mutualIds: Set<string>;
  closeFriendIds: Set<string>;
  blockedIds: Set<string>;
  /** Author affinity weight accumulated from likes, comments, DMs/shares, and story views (0..1 normalized). */
  authorAffinity: Map<string, number>;
  /** Hashtag interest weights accumulated from 30-day likes, bookmarks, comments, and search history (0..1 normalized). */
  tagWeights: Map<string, number>;
  /** Map of postId -> aggregated impression stats for fatigue/seen penalty. */
  seenPostMap: Map<string, ImpressionSummary>;
  /** Posts explicitly marked NOT_INTERESTED by the user. */
  negativePostIds: Set<string>;
  /** Authors explicitly marked SEE_LESS_AUTHOR by the user. */
  negativeAuthorIds: Set<string>;
  /** Total impression count across all seen posts for UCB calculations. */
  totalImpressions: number;
  createdAt: number;
}

export interface EngagementCounts {
  likes: number;
  comments: number;
  shares: number;
  bookmarks: number;
}

export interface FeedCandidate {
  id: string;
  authorId: string;
  type?: string;
  createdAt: Date | string;
  counts: EngagementCounts;
  hashtags: string[];
  isVerified?: boolean;
  impressions?: number;
  avgWatchRatio?: number;
  completionRate?: number;
}

export interface ReelCandidate {
  id: string;
  authorId: string;
  createdAt: Date | string;
  counts: EngagementCounts;
  hashtags: string[];
  isVerified?: boolean;
  durationSec?: number | null;
  impressions?: number;
  avgWatchRatio?: number;
  completionRate?: number;
}

export interface StoryGroupLike {
  userId: string;
  hasUnread: boolean;
  isCloseFriend?: boolean;
  latestCreatedAt?: Date | string;
  storyCount?: number;
}

export interface TrendingTagCandidate {
  id?: string;
  name: string;
  postCount: number;
  recentPostCount?: number;
  recentPostDates?: Array<Date | string>;
  engagementScore?: number;
}

export interface ScoredItem<T> {
  item: T;
  meta: RankingDebugMeta;
}

export interface MmrOptions<T> {
  lambda?: number;
  authorRepeatPenalty?: number;
  maxPerAuthorWindow?: number;
  windowSize?: number;
  getAuthorId: (x: T) => string;
  getTags: (x: T) => Set<string>;
}

export interface PaginateResult<T> {
  page: T[];
  nextCursor: string | null;
  hasMore: boolean;
  offset: number;
}
