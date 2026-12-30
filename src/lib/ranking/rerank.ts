import { jaccardSimilarity } from "./math";
import type { MmrOptions, PaginateResult, ScoredItem } from "./types";

/**
 * Maximal Marginal Relevance (MMR) reranker with sliding-window author diversity control.
 * Prevents author flooding and consecutive near-duplicate hashtag clusters.
 */
export function mmrRerank<T>(
  items: ScoredItem<T>[],
  opts: MmrOptions<T>
): ScoredItem<T>[] {
  if (items.length <= 1) return items.slice();

  const lambda = opts.lambda ?? 0.72;
  const authorRepeatPenalty = opts.authorRepeatPenalty ?? 0.45;
  const maxPerAuthorWindow = opts.maxPerAuthorWindow ?? 1;
  const windowSize = Math.max(1, opts.windowSize ?? 3);

  // Precompute metadata and sort copy descending by relevance score
  const remaining = items
    .map((entry) => ({
      entry,
      authorId: opts.getAuthorId(entry.item),
      tags: opts.getTags(entry.item),
    }))
    .sort((a, b) => b.entry.meta.score - a.entry.meta.score);

  const maxScore = remaining[0].entry.meta.score;
  const minScore = remaining[remaining.length - 1].entry.meta.score;
  const scale = Math.max(1, maxScore - minScore);

  const selected: Array<{
    entry: ScoredItem<T>;
    authorId: string;
    tags: Set<string>;
  }> = [];

  // Always pick the top-scoring item first
  selected.push(remaining.shift()!);

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestMmr = -Infinity;

    const windowStart = Math.max(0, selected.length - windowSize);
    const simLookbackStart = Math.max(0, selected.length - 8);

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      const rel = cand.entry.meta.score;

      let maxTagSim = 0;
      for (let j = simLookbackStart; j < selected.length; j++) {
        const sim = jaccardSimilarity(cand.tags, selected[j].tags);
        if (sim > maxTagSim) maxTagSim = sim;
      }

      let authorCountInWindow = 0;
      for (let j = windowStart; j < selected.length; j++) {
        if (selected[j].authorId === cand.authorId) {
          authorCountInWindow += 1;
        }
      }

      const repeatPenalty =
        authorCountInWindow >= maxPerAuthorWindow
          ? authorRepeatPenalty * (authorCountInWindow - maxPerAuthorWindow + 1)
          : 0;

      // Extra slight penalty if same author appeared right before
      const immediateRepeatPenalty =
        selected[selected.length - 1].authorId === cand.authorId ? authorRepeatPenalty * 0.6 : 0;

      const mmrScore =
        lambda * rel -
        (1 - lambda) * maxTagSim * scale -
        (repeatPenalty + immediateRepeatPenalty) * scale;

      if (mmrScore > bestMmr) {
        bestMmr = mmrScore;
        bestIdx = i;
      }
    }

    selected.push(remaining.splice(bestIdx, 1)[0]);
  }

  return selected.map((s) => s.entry);
}

/**
 * Parses ranking pagination cursor of form `r:<offset>:<seed>`.
 * Non-`r:` legacy cursors return `{ offset: 0, seed: null }`.
 */
export function parseRankCursor(cursor: string | null): {
  offset: number;
  seed: string | null;
} {
  if (!cursor || !cursor.startsWith("r:")) {
    return { offset: 0, seed: null };
  }
  const rest = cursor.slice(2);
  const colonIdx = rest.indexOf(":");
  const offsetRaw = colonIdx === -1 ? rest : rest.slice(0, colonIdx);
  const seedRaw = colonIdx === -1 ? "" : rest.slice(colonIdx + 1);
  const offset = Number.parseInt(offsetRaw, 10);
  if (!Number.isFinite(offset) || offset < 0) {
    return { offset: 0, seed: null };
  }
  return {
    offset,
    seed: seedRaw.length > 0 ? seedRaw : null,
  };
}

/**
 * Deterministic offset+seed pagination over ranked lists.
 * Gracefully handles legacy CUID cursors by jumping after matching item id or falling back to 0.
 */
export function rankPaginate<T>(
  items: T[],
  cursor: string | null,
  limit: number,
  seed: string
): PaginateResult<T> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit || 12)));
  const parsed = parseRankCursor(cursor);

  let offset = parsed.offset;
  const effectiveSeed = parsed.seed ?? seed;

  if (cursor && !cursor.startsWith("r:")) {
    const matchIndex = items.findIndex(
      (item) =>
        item !== null &&
        typeof item === "object" &&
        "id" in item &&
        (item as { id?: unknown }).id === cursor
    );
    offset = matchIndex >= 0 ? matchIndex + 1 : 0;
  }

  if (offset > items.length) {
    offset = items.length;
  }

  const page = items.slice(offset, offset + safeLimit);
  const nextOffset = offset + page.length;
  const hasMore = nextOffset < items.length;
  const nextCursor = hasMore ? `r:${nextOffset}:${effectiveSeed}` : null;

  return {
    page,
    nextCursor,
    hasMore,
    offset,
  };
}
