import {
  cosineSimilarity,
  empiricalBayesRate,
  engagementQualityScore,
  exponentialDecay,
  seededJitter,
  ucbExplorationBonus,
} from "./math";
import type {
  FeedCandidate,
  RankingDebugMeta,
  ReelCandidate,
  StoryGroupLike,
  TrendingTagCandidate,
  UserRankingProfile,
} from "./types";

function ageHoursFrom(createdAt: Date | string, nowMs: number): number {
  const ts = createdAt instanceof Date ? createdAt.getTime() : new Date(createdAt).getTime();
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, (nowMs - ts) / 3_600_000);
}

function buildTagVector(hashtags: string[]): Map<string, number> {
  const vec = new Map<string, number>();
  for (const raw of hashtags) {
    const tag = raw.trim().toLowerCase().replace(/^#/, "");
    if (!tag) continue;
    vec.set(tag, (vec.get(tag) ?? 0) + 1);
  }
  return vec;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function computeNegativePenalty(
  postId: string,
  authorId: string,
  profile: UserRankingProfile,
  reasons: string[]
): number {
  let penalty = 0;
  if (profile.negativePostIds.has(postId)) {
    penalty += 20;
    reasons.push("not_interested_post");
  }
  if (profile.negativeAuthorIds.has(authorId)) {
    penalty += 8;
    reasons.push("see_less_author");
  }
  return penalty;
}

function computeSeenFatigue(
  postId: string,
  profile: UserRankingProfile,
  reasons: string[]
): number {
  const seen = profile.seenPostMap.get(postId);
  if (!seen) return 0;
  const fatigue = Math.min(2.4, 0.7 * seen.seenCount + (seen.completed ? 0.5 : 0));
  if (fatigue > 0) reasons.push("seen_fatigue");
  return fatigue;
}

/**
 * Scores a home Feed candidate (half-life 24h, affinity + interest cosine + quality + fatigue).
 */
export function scoreFeedCandidate(
  candidate: FeedCandidate,
  profile: UserRankingProfile,
  opts?: { now?: number; seed?: string }
): RankingDebugMeta {
  const nowMs = opts?.now ?? Date.now();
  const reasons: string[] = [];

  const ageHours = ageHoursFrom(candidate.createdAt, nowMs);
  const recency = exponentialDecay(ageHours, 24);
  const recencyScore = recency * 3.0;
  if (recency > 0.7) reasons.push("fresh");

  let affinityScore = 0;
  if (profile.closeFriendIds.has(candidate.authorId)) {
    affinityScore += 2.0;
    reasons.push("close_friend");
  }
  if (profile.mutualIds.has(candidate.authorId)) {
    affinityScore += 1.0;
    reasons.push("mutual_follow");
  } else if (profile.followingIds.has(candidate.authorId)) {
    affinityScore += 0.6;
    reasons.push("following");
  }

  const authorAff = profile.authorAffinity.get(candidate.authorId) ?? 0;
  if (authorAff > 0) {
    affinityScore += authorAff * 2.4;
    if (authorAff >= 0.4) reasons.push("high_affinity");
  }

  const interestSim = cosineSimilarity(profile.tagWeights, buildTagVector(candidate.hashtags));
  const interestScore = interestSim * 2.2;
  if (interestSim >= 0.25) reasons.push("interest_match");

  const engRaw = engagementQualityScore(candidate.counts);
  const engagementScore = engRaw * 0.65;
  if (engRaw >= 3.2) reasons.push("high_engagement");

  const verifiedBonus = candidate.isVerified ? 0.15 : 0;
  const seenPenalty = computeSeenFatigue(candidate.id, profile, reasons);
  const negativePenalty = computeNegativePenalty(candidate.id, candidate.authorId, profile, reasons);
  const jitter = opts?.seed ? seededJitter(opts.seed, candidate.id, 0.08) : 0;

  const total =
    recencyScore +
    affinityScore +
    interestScore +
    engagementScore +
    verifiedBonus -
    seenPenalty -
    negativePenalty +
    jitter;

  return {
    score: round3(total),
    reasons,
    breakdown: {
      recency: round3(recencyScore),
      affinity: round3(affinityScore),
      interest: round3(interestScore),
      engagement: round3(engagementScore),
      verified: round3(verifiedBonus),
      seenPenalty: round3(-seenPenalty),
      negativePenalty: round3(-negativePenalty),
      jitter: round3(jitter),
    },
  };
}

/**
 * Scores an Explore candidate (Bayesian engagement rate + interest cosine + UCB exploration + 36h decay).
 */
export function scoreExploreCandidate(
  candidate: FeedCandidate,
  profile: UserRankingProfile,
  opts?: { now?: number; seed?: string; totalPoolImpressions?: number }
): RankingDebugMeta {
  const nowMs = opts?.now ?? Date.now();
  const reasons: string[] = [];

  const ageHours = ageHoursFrom(candidate.createdAt, nowMs);
  const recency = exponentialDecay(ageHours, 36);
  const recencyScore = recency * 2.2;
  if (recency > 0.7) reasons.push("fresh");

  const engRaw = engagementQualityScore(candidate.counts);
  const engagementScore = engRaw * 0.85;

  const weightedEngagements =
    candidate.counts.likes * 1 +
    candidate.counts.comments * 3 +
    candidate.counts.shares * 4 +
    candidate.counts.bookmarks * 5;
  const impressions = Math.max(
    candidate.impressions ?? 0,
    weightedEngagements + 10
  );
  const bayesRate = empiricalBayesRate(weightedEngagements, impressions, 0.15, 25);
  const bayesScore = bayesRate * 3.0;
  if (bayesRate >= 0.35) reasons.push("high_quality_rate");

  const interestSim = cosineSimilarity(profile.tagWeights, buildTagVector(candidate.hashtags));
  const interestScore = interestSim * 3.2;
  if (interestSim >= 0.2) reasons.push("interest_match");

  const totalImp = Math.max(opts?.totalPoolImpressions ?? 0, profile.totalImpressions, 50);
  const ucb = ucbExplorationBonus(candidate.impressions ?? 0, totalImp, 0.55);
  if (ucb >= 0.5) reasons.push("exploration");

  // Slight discovery preference for authors not already followed
  const isFollowing = profile.followingIds.has(candidate.authorId);
  const discoveryBonus = isFollowing ? -0.15 : 0.35;
  const authorAff = profile.authorAffinity.get(candidate.authorId) ?? 0;
  const affinityScore = authorAff * 0.9;
  const verifiedBonus = candidate.isVerified ? 0.15 : 0;

  const seenPenalty = computeSeenFatigue(candidate.id, profile, reasons);
  const negativePenalty = computeNegativePenalty(candidate.id, candidate.authorId, profile, reasons);
  const jitter = opts?.seed ? seededJitter(opts.seed, candidate.id, 0.08) : 0;

  const total =
    recencyScore +
    engagementScore +
    bayesScore +
    interestScore +
    ucb +
    discoveryBonus +
    affinityScore +
    verifiedBonus -
    seenPenalty -
    negativePenalty +
    jitter;

  return {
    score: round3(total),
    reasons,
    breakdown: {
      recency: round3(recencyScore),
      engagement: round3(engagementScore),
      bayesRate: round3(bayesScore),
      interest: round3(interestScore),
      exploration: round3(ucb),
      discovery: round3(discoveryBonus),
      affinity: round3(affinityScore),
      verified: round3(verifiedBonus),
      seenPenalty: round3(-seenPenalty),
      negativePenalty: round3(-negativePenalty),
      jitter: round3(jitter),
    },
  };
}

/**
 * Scores a Reels candidate (48h decay, watchRatio/completion, engagement quality, UCB exploration).
 */
export function scoreReelCandidate(
  candidate: ReelCandidate,
  profile: UserRankingProfile,
  opts?: { now?: number; seed?: string; totalPoolImpressions?: number }
): RankingDebugMeta {
  const nowMs = opts?.now ?? Date.now();
  const reasons: string[] = [];

  const ageHours = ageHoursFrom(candidate.createdAt, nowMs);
  const recency = exponentialDecay(ageHours, 48);
  const recencyScore = recency * 2.2;
  if (recency > 0.7) reasons.push("fresh");

  const engRaw = engagementQualityScore(candidate.counts);
  const engagementScore = engRaw * 0.9;
  if (engRaw >= 3.2) reasons.push("high_engagement");

  const ownSeen = profile.seenPostMap.get(candidate.id);
  const watchRatio = candidate.avgWatchRatio ?? ownSeen?.watchRatio ?? 0;
  const completionRate = candidate.completionRate ?? (ownSeen?.completed ? 1 : 0);
  const watchScore = Math.min(1, Math.max(0, watchRatio)) * 2.0 + Math.min(1, Math.max(0, completionRate)) * 1.5;
  if (watchScore >= 1.5) reasons.push("strong_watch_time");

  const interestSim = cosineSimilarity(profile.tagWeights, buildTagVector(candidate.hashtags));
  const interestScore = interestSim * 2.6;
  if (interestSim >= 0.2) reasons.push("interest_match");

  const authorAff = profile.authorAffinity.get(candidate.authorId) ?? 0;
  const affinityScore =
    authorAff * 1.8 +
    (profile.closeFriendIds.has(candidate.authorId) ? 0.9 : 0) +
    (profile.followingIds.has(candidate.authorId) ? 0.4 : 0);
  if (authorAff >= 0.4) reasons.push("high_affinity");

  const totalImp = Math.max(opts?.totalPoolImpressions ?? 0, profile.totalImpressions, 50);
  const ucb = ucbExplorationBonus(candidate.impressions ?? 0, totalImp, 0.65);
  if (ucb >= 0.55) reasons.push("exploration");

  const verifiedBonus = candidate.isVerified ? 0.15 : 0;
  const seenPenalty = computeSeenFatigue(candidate.id, profile, reasons);
  const negativePenalty = computeNegativePenalty(candidate.id, candidate.authorId, profile, reasons);
  const jitter = opts?.seed ? seededJitter(opts.seed, candidate.id, 0.08) : 0;

  const total =
    recencyScore +
    engagementScore +
    watchScore +
    interestScore +
    affinityScore +
    ucb +
    verifiedBonus -
    seenPenalty -
    negativePenalty +
    jitter;

  return {
    score: round3(total),
    reasons,
    breakdown: {
      recency: round3(recencyScore),
      engagement: round3(engagementScore),
      watchQuality: round3(watchScore),
      interest: round3(interestScore),
      affinity: round3(affinityScore),
      exploration: round3(ucb),
      verified: round3(verifiedBonus),
      seenPenalty: round3(-seenPenalty),
      negativePenalty: round3(-negativePenalty),
      jitter: round3(jitter),
    },
  };
}

/**
 * Scores a Story tray group (unread boost, close friend boost, affinity, freshness).
 */
export function scoreStoryGroup(
  group: StoryGroupLike,
  profile: UserRankingProfile,
  opts?: { now?: number }
): RankingDebugMeta {
  const nowMs = opts?.now ?? Date.now();
  const reasons: string[] = [];

  const unreadScore = group.hasUnread ? 10.0 : 0;
  if (group.hasUnread) reasons.push("unread");

  const isCloseFriend = group.isCloseFriend ?? profile.closeFriendIds.has(group.userId);
  const closeFriendScore = isCloseFriend ? 4.0 : 0;
  if (isCloseFriend) reasons.push("close_friend");

  const mutualScore = profile.mutualIds.has(group.userId) ? 1.5 : 0;
  if (mutualScore > 0) reasons.push("mutual_follow");

  const authorAff = profile.authorAffinity.get(group.userId) ?? 0;
  const affinityScore = authorAff * 3.0;
  if (authorAff >= 0.4) reasons.push("high_affinity");

  const recency = group.latestCreatedAt
    ? exponentialDecay(ageHoursFrom(group.latestCreatedAt, nowMs), 6)
    : 0.5;
  const recencyScore = recency * 1.5;

  const negativePenalty = profile.negativeAuthorIds.has(group.userId) ? 6.0 : 0;
  if (negativePenalty > 0) reasons.push("see_less_author");

  const total =
    unreadScore +
    closeFriendScore +
    mutualScore +
    affinityScore +
    recencyScore -
    negativePenalty;

  return {
    score: round3(total),
    reasons,
    breakdown: {
      unread: round3(unreadScore),
      closeFriend: round3(closeFriendScore),
      mutual: round3(mutualScore),
      affinity: round3(affinityScore),
      recency: round3(recencyScore),
      negativePenalty: round3(-negativePenalty),
    },
  };
}

/**
 * Scores a trending hashtag by recency velocity (12h half-life) + volume + optional engagement.
 */
export function scoreTrendingHashtag(
  tag: TrendingTagCandidate,
  opts?: { now?: number }
): RankingDebugMeta {
  const nowMs = opts?.now ?? Date.now();
  const reasons: string[] = [];

  let velocityScore = 0;
  if (tag.recentPostDates && tag.recentPostDates.length > 0) {
    let decaySum = 0;
    for (const d of tag.recentPostDates) {
      decaySum += exponentialDecay(ageHoursFrom(d, nowMs), 12);
    }
    velocityScore = decaySum * 2.0;
    if (decaySum >= 1.5) reasons.push("trending_velocity");
  } else if (tag.recentPostCount !== undefined && tag.recentPostCount > 0) {
    velocityScore = Math.log1p(tag.recentPostCount) * 2.2;
    reasons.push("recent_activity");
  }

  const volumeScore = Math.log1p(Math.max(0, tag.postCount || 0)) * 1.0;
  const engScore = tag.engagementScore ? Math.log1p(Math.max(0, tag.engagementScore)) * 0.4 : 0;

  const total = velocityScore + volumeScore + engScore;
  if (total > 0 && reasons.length === 0) reasons.push("popular");

  return {
    score: round3(total),
    reasons,
    breakdown: {
      velocity: round3(velocityScore),
      volume: round3(volumeScore),
      engagement: round3(engScore),
    },
  };
}
