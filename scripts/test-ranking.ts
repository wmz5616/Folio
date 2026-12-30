import assert from "node:assert/strict";
import {
  adamicAdarScore,
  cosineSimilarity,
  empiricalBayesRate,
  engagementQualityScore,
  exponentialDecay,
  fuzzyMatchScore,
  jaccardSimilarity,
  levenshteinDistance,
  mmrRerank,
  parseRankCursor,
  rankPaginate,
  scoreExploreCandidate,
  scoreFeedCandidate,
  scoreReelCandidate,
  scoreStoryGroup,
  scoreTrendingHashtag,
  seededJitter,
  ucbExplorationBonus,
  type ScoredItem,
  type UserRankingProfile,
} from "../src/lib/ranking";

function makeProfile(overrides: Partial<UserRankingProfile> = {}): UserRankingProfile {
  return {
    userId: "u_me",
    followingIds: new Set(),
    mutualIds: new Set(),
    closeFriendIds: new Set(),
    blockedIds: new Set(),
    authorAffinity: new Map(),
    tagWeights: new Map(),
    seenPostMap: new Map(),
    negativePostIds: new Set(),
    negativeAuthorIds: new Set(),
    totalImpressions: 100,
    createdAt: Date.now(),
    ...overrides,
  };
}

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

// 1. exponentialDecay
test("exponentialDecay monotonicity and half-life accuracy", () => {
  assert.equal(exponentialDecay(0, 24), 1);
  assert.ok(Math.abs(exponentialDecay(24, 24) - 0.5) < 1e-9);
  assert.ok(Math.abs(exponentialDecay(48, 24) - 0.25) < 1e-9);
  assert.ok(exponentialDecay(1, 24) > exponentialDecay(12, 24));
  assert.ok(exponentialDecay(12, 24) > exponentialDecay(72, 24));
});

// 2. engagementQualityScore
test("engagementQualityScore weights bookmark > share > comment > like with log damping", () => {
  const sLike = engagementQualityScore({ likes: 10, comments: 0, shares: 0, bookmarks: 0 });
  const sComment = engagementQualityScore({ likes: 0, comments: 10, shares: 0, bookmarks: 0 });
  const sShare = engagementQualityScore({ likes: 0, comments: 0, shares: 10, bookmarks: 0 });
  const sBookmark = engagementQualityScore({ likes: 0, comments: 0, shares: 0, bookmarks: 10 });
  assert.ok(sBookmark > sShare);
  assert.ok(sShare > sComment);
  assert.ok(sComment > sLike);
  // Log damping: 100x likes is much less than 100x score
  const s10 = engagementQualityScore({ likes: 10, comments: 0, shares: 0, bookmarks: 0 });
  const s1000 = engagementQualityScore({ likes: 1000, comments: 0, shares: 0, bookmarks: 0 });
  assert.ok(s1000 < s10 * 5);
});

// 3. empiricalBayesRate
test("empiricalBayesRate prevents 1/1 from beating 90/100", () => {
  const tiny = empiricalBayesRate(1, 1, 0.15, 25);
  const strong = empiricalBayesRate(90, 100, 0.15, 25);
  assert.ok(strong > tiny, `expected ${strong} > ${tiny}`);
  assert.ok(empiricalBayesRate(0, 0, 0.15, 25) === 0.15);
});

// 4. cosineSimilarity & jaccardSimilarity
test("cosineSimilarity and jaccardSimilarity boundary checks", () => {
  const a = new Map([["fashion", 1], ["travel", 2]]);
  const b = new Map([["fashion", 2], ["travel", 4]]);
  const c = new Map([["food", 3]]);
  assert.ok(Math.abs(cosineSimilarity(a, b) - 1) < 1e-9);
  assert.equal(cosineSimilarity(a, c), 0);
  assert.equal(cosineSimilarity(new Map(), a), 0);

  assert.equal(jaccardSimilarity(new Set(["a", "b"]), new Set(["a", "b"])), 1);
  assert.equal(jaccardSimilarity(new Set(["a"]), new Set(["b"])), 0);
  assert.equal(jaccardSimilarity(new Set(), new Set()), 0);
  assert.ok(Math.abs(jaccardSimilarity(new Set(["a", "b"]), new Set(["b", "c"])) - 1 / 3) < 1e-9);
});

// 5. ucbExplorationBonus
test("ucbExplorationBonus favors low-impression items", () => {
  const low = ucbExplorationBonus(1, 1000, 0.5);
  const high = ucbExplorationBonus(500, 1000, 0.5);
  assert.ok(low > high, `expected ${low} > ${high}`);
});

// 6. levenshteinDistance & fuzzyMatchScore
test("levenshteinDistance and fuzzyMatchScore ordering", () => {
  assert.equal(levenshteinDistance("jennie", "jennie"), 0);
  assert.equal(levenshteinDistance("jennie", "jenny"), 2);
  assert.equal(levenshteinDistance("", "abc"), 3);

  const exact = fuzzyMatchScore("jennie", "jennie");
  const prefix = fuzzyMatchScore("jennie", "jennierubyjane");
  const substr = fuzzyMatchScore("ruby", "jennierubyjane");
  const typo = fuzzyMatchScore("jennni", "jennie");
  const unrelated = fuzzyMatchScore("xyz", "jennierubyjane");
  assert.ok(exact > prefix, `${exact} > ${prefix}`);
  assert.ok(prefix > substr, `${prefix} > ${substr}`);
  assert.ok(substr > typo, `${substr} > ${typo}`);
  assert.ok(typo > unrelated, `${typo} > ${unrelated}`);
});

// 7. adamicAdarScore
test("adamicAdarScore weights rare mutual friend higher than celebrity", () => {
  const rare = adamicAdarScore([{ degree: 10 }]);
  const celeb = adamicAdarScore([{ degree: 100000 }]);
  assert.ok(rare > celeb, `expected ${rare} > ${celeb}`);
  assert.equal(adamicAdarScore([]), 0);
});

// 8. seededJitter
test("seededJitter is deterministic for same seed+id", () => {
  const j1 = seededJitter("s1", "p1", 0.1);
  const j2 = seededJitter("s1", "p1", 0.1);
  const j3 = seededJitter("s2", "p1", 0.1);
  assert.equal(j1, j2);
  assert.ok(Math.abs(j1) <= 0.1);
  assert.notEqual(j1, j3);
});

// 9. mmrRerank
test("mmrRerank breaks up consecutive same-author flooding", () => {
  const items: ScoredItem<{ id: string; authorId: string; tags: string[] }>[] = [
    { item: { id: "a1", authorId: "A", tags: ["kpop"] }, meta: { score: 10, reasons: [] } },
    { item: { id: "a2", authorId: "A", tags: ["kpop"] }, meta: { score: 9.9, reasons: [] } },
    { item: { id: "a3", authorId: "A", tags: ["kpop"] }, meta: { score: 9.8, reasons: [] } },
    { item: { id: "b1", authorId: "B", tags: ["travel"] }, meta: { score: 9.5, reasons: [] } },
    { item: { id: "c1", authorId: "C", tags: ["food"] }, meta: { score: 9.2, reasons: [] } },
  ];
  const reranked = mmrRerank(items, {
    lambda: 0.72,
    authorRepeatPenalty: 0.45,
    maxPerAuthorWindow: 1,
    windowSize: 3,
    getAuthorId: (x) => x.authorId,
    getTags: (x) => new Set(x.tags),
  });
  assert.equal(reranked[0].item.id, "a1");
  assert.notEqual(reranked[1].item.authorId, "A");
  assert.notEqual(reranked[2].item.authorId, "A");
});

// 10. rankPaginate
test("rankPaginate yields disjoint full coverage and handles legacy cursor", () => {
  const list = Array.from({ length: 11 }, (_, i) => ({ id: `post_${i}` }));
  const p1 = rankPaginate(list, null, 4, "seedA");
  const p2 = rankPaginate(list, p1.nextCursor, 4, "seedA");
  const p3 = rankPaginate(list, p2.nextCursor, 4, "seedA");
  assert.equal(p1.page.length, 4);
  assert.equal(p2.page.length, 4);
  assert.equal(p3.page.length, 3);
  assert.equal(p3.nextCursor, null);
  assert.equal(p3.hasMore, false);

  const allIds = [...p1.page, ...p2.page, ...p3.page].map((x) => x.id);
  assert.deepEqual(allIds, list.map((x) => x.id));
  assert.equal(parseRankCursor(p1.nextCursor).seed, "seedA");
  assert.equal(parseRankCursor(p1.nextCursor).offset, 4);

  // Legacy CUID cursor resumes after matching item
  const legacy = rankPaginate(list, "post_2", 3, "seedB");
  assert.deepEqual(legacy.page.map((x) => x.id), ["post_3", "post_4", "post_5"]);
});

// 11. scoreFeedCandidate + Explore + Reels + Stories + Trending
test("scorers respect affinity, SEE_LESS_AUTHOR, watch time, and trending velocity", () => {
  const now = Date.now();
  const profile = makeProfile({
    closeFriendIds: new Set(["friend"]),
    authorAffinity: new Map([["friend", 0.9]]),
    negativeAuthorIds: new Set(["muted"]),
    tagWeights: new Map([["winter", 1.0]]),
  });

  const friendScore = scoreFeedCandidate(
    {
      id: "p_friend",
      authorId: "friend",
      createdAt: new Date(now - 3600_000),
      counts: { likes: 5, comments: 2, shares: 1, bookmarks: 1 },
      hashtags: ["winter"],
    },
    profile,
    { now }
  );
  const mutedScore = scoreFeedCandidate(
    {
      id: "p_muted",
      authorId: "muted",
      createdAt: new Date(now - 3600_000),
      counts: { likes: 5, comments: 2, shares: 1, bookmarks: 1 },
      hashtags: ["winter"],
    },
    profile,
    { now }
  );
  assert.ok(friendScore.score > mutedScore.score + 8);
  assert.ok(friendScore.reasons.includes("close_friend"));
  assert.ok(mutedScore.reasons.includes("see_less_author"));

  const exploreScore = scoreExploreCandidate(
    {
      id: "e1",
      authorId: "stranger",
      createdAt: new Date(now - 2 * 3600_000),
      counts: { likes: 20, comments: 5, shares: 3, bookmarks: 4 },
      hashtags: ["winter"],
      impressions: 20,
    },
    profile,
    { now, totalPoolImpressions: 500 }
  );
  assert.ok(exploreScore.score > 0);
  assert.ok(exploreScore.reasons.includes("interest_match"));

  const highWatch = scoreReelCandidate(
    {
      id: "r1",
      authorId: "stranger",
      createdAt: new Date(now - 3600_000),
      counts: { likes: 5, comments: 1, shares: 0, bookmarks: 0 },
      hashtags: [],
      impressions: 10,
      avgWatchRatio: 0.95,
      completionRate: 0.9,
    },
    profile,
    { now, totalPoolImpressions: 100 }
  );
  const lowWatch = scoreReelCandidate(
    {
      id: "r2",
      authorId: "stranger",
      createdAt: new Date(now - 3600_000),
      counts: { likes: 5, comments: 1, shares: 0, bookmarks: 0 },
      hashtags: [],
      impressions: 10,
      avgWatchRatio: 0.1,
      completionRate: 0.0,
    },
    profile,
    { now, totalPoolImpressions: 100 }
  );
  assert.ok(highWatch.score > lowWatch.score);

  const unreadFriend = scoreStoryGroup({ userId: "friend", hasUnread: true }, profile, { now });
  const readStranger = scoreStoryGroup({ userId: "stranger", hasUnread: false }, profile, { now });
  assert.ok(unreadFriend.score > readStranger.score);

  const freshTrend = scoreTrendingHashtag(
    {
      name: "christmas",
      postCount: 5,
      recentPostDates: [new Date(now - 3600_000), new Date(now - 2 * 3600_000)],
      engagementScore: 50,
    },
    { now }
  );
  const staleTrend = scoreTrendingHashtag(
    {
      name: "old",
      postCount: 5,
      recentPostDates: [new Date(now - 10 * 24 * 3600_000)],
      engagementScore: 50,
    },
    { now }
  );
  assert.ok(freshTrend.score > staleTrend.score);
});

console.log(`\nALL ${passed} RANKING TEST SUITES PASSED`);
