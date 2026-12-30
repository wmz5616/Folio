const LN2 = Math.LN2;

/**
 * Exponential time decay: returns 1.0 at ageHours=0 and 0.5 at ageHours=halfLifeHours.
 */
export function exponentialDecay(ageHours: number, halfLifeHours: number): number {
  const safeHalfLife = Math.max(0.001, halfLifeHours);
  const safeAge = Math.max(0, Number.isFinite(ageHours) ? ageHours : 0);
  return Math.exp((-LN2 * safeAge) / safeHalfLife);
}

/**
 * Weighted logarithmic engagement quality score.
 * Bookmarks (5) > Shares (4) > Comments (3) > Likes (1), damped with log1p.
 */
export function engagementQualityScore(counts: {
  likes: number;
  comments: number;
  shares: number;
  bookmarks: number;
}): number {
  const l = Math.max(0, counts.likes || 0);
  const c = Math.max(0, counts.comments || 0);
  const s = Math.max(0, counts.shares || 0);
  const b = Math.max(0, counts.bookmarks || 0);
  const weighted = l * 1 + c * 3 + s * 4 + b * 5;
  return Math.log1p(weighted);
}

/**
 * Empirical Bayes smoothed rate to prevent small-sample flukes (e.g., 1/1 beating 90/100).
 */
export function empiricalBayesRate(
  successes: number,
  trials: number,
  priorMean = 0.05,
  priorStrength = 20
): number {
  const s = Math.max(0, successes || 0);
  const t = Math.max(0, trials || 0);
  const m = Math.max(0, Math.min(1, priorMean));
  const k = Math.max(0.001, priorStrength);
  return (s + m * k) / (t + k);
}

/**
 * Cosine similarity between two sparse Map vectors. Returns 0..1 for non-negative weights.
 */
export function cosineSimilarity(
  vecA: Map<string, number>,
  vecB: Map<string, number>
): number {
  if (vecA.size === 0 || vecB.size === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (const val of vecA.values()) {
    normA += val * val;
  }
  for (const val of vecB.values()) {
    normB += val * val;
  }

  if (normA === 0 || normB === 0) return 0;

  const [smaller, larger] = vecA.size <= vecB.size ? [vecA, vecB] : [vecB, vecA];
  for (const [key, val] of smaller.entries()) {
    const other = larger.get(key);
    if (other !== undefined) {
      dot += val * other;
    }
  }

  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Jaccard similarity between two string sets: |A ∩ B| / |A ∪ B|.
 */
export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  if (a.size === 0 || b.size === 0) return 0;

  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  let intersection = 0;
  for (const item of smaller) {
    if (larger.has(item)) intersection += 1;
  }

  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Upper Confidence Bound (UCB) exploration bonus favoring low-impression items.
 */
export function ucbExplorationBonus(
  impressions: number,
  totalImpressions: number,
  c = 0.5
): number {
  const n = Math.max(0, impressions || 0);
  const total = Math.max(1, totalImpressions || 0);
  return c * Math.sqrt(Math.log(total + 1) / (n + 1));
}

/**
 * Iterative two-row Levenshtein edit distance (O(min(m, n)) space).
 */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let s1 = a;
  let s2 = b;
  if (s1.length > s2.length) {
    s1 = b;
    s2 = a;
  }

  const m = s1.length;
  const n = s2.length;
  let prev = new Array<number>(m + 1);
  let curr = new Array<number>(m + 1);

  for (let i = 0; i <= m; i++) prev[i] = i;

  for (let j = 1; j <= n; j++) {
    curr[0] = j;
    const ch2 = s2.charCodeAt(j - 1);
    for (let i = 1; i <= m; i++) {
      const cost = s1.charCodeAt(i - 1) === ch2 ? 0 : 1;
      const del = prev[i] + 1;
      const ins = curr[i - 1] + 1;
      const sub = prev[i - 1] + cost;
      curr[i] = Math.min(del, ins, sub);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[m];
}

/**
 * Fuzzy search match score in [0, 1].
 * Precedence: exact > prefix > word/substring > Levenshtein tolerance > unrelated (0).
 */
export function fuzzyMatchScore(query: string, target: string): number {
  const q = query.trim().toLowerCase();
  const t = target.trim().toLowerCase();
  if (!q || !t) return 0;

  if (q === t) return 1.0;

  if (t.startsWith(q)) {
    const coverage = q.length / t.length;
    return 0.85 + 0.14 * coverage;
  }

  const words = t.split(/[\s._-]+/).filter(Boolean);
  for (const w of words) {
    if (w === q) return 0.82;
    if (w.startsWith(q)) {
      return 0.72 + 0.08 * (q.length / w.length);
    }
  }

  const idx = t.indexOf(q);
  if (idx >= 0) {
    const posBonus = 1 - Math.min(1, idx / t.length);
    const coverage = q.length / t.length;
    return 0.55 + 0.1 * coverage + 0.05 * posBonus;
  }

  // Levenshtein typo tolerance against full target and individual words
  const maxAllowedDist = q.length <= 3 ? 1 : q.length <= 6 ? 2 : 3;
  let bestDist = levenshteinDistance(q, t);
  let bestLen = Math.max(q.length, t.length);

  for (const w of words) {
    const d = levenshteinDistance(q, w);
    if (d < bestDist) {
      bestDist = d;
      bestLen = Math.max(q.length, w.length);
    }
  }

  if (bestDist <= maxAllowedDist && bestLen > 0) {
    const sim = 1 - bestDist / bestLen;
    return Math.max(0.1, Math.min(0.5, 0.5 * sim));
  }

  return 0;
}

/**
 * Deterministic hash-based jitter in [-amplitude, +amplitude] for stable pagination.
 */
export function seededJitter(seed: string, id: string, amplitude = 0.08): number {
  const input = `${seed}:${id}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // Convert unsigned 32-bit hash to [-1, 1]
  const normalized = ((hash >>> 0) / 4294967295) * 2 - 1;
  return normalized * amplitude;
}

/**
 * Adamic-Adar index for link prediction / user suggestions.
 * Weights rare mutual friends higher than high-degree celebrities.
 */
export function adamicAdarScore(
  sharedNeighborsWithDegree: Array<{ degree: number }>
): number {
  let score = 0;
  for (const neighbor of sharedNeighborsWithDegree) {
    const deg = Math.max(2, neighbor.degree || 0);
    score += 1 / Math.log(deg);
  }
  return score;
}
