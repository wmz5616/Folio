export type ImpressionSource = "feed" | "reels" | "explore";

export interface ImpressionEvent {
  postId: string;
  source: ImpressionSource;
  dwellMs?: number;
  watchRatio?: number;
  completed?: boolean;
}

interface QueuedImpression {
  postId: string;
  source: ImpressionSource;
  dwellMs: number;
  watchRatio: number;
  completed: boolean;
}

const ENDPOINT = "/api/telemetry/impression";
const FLUSH_INTERVAL_MS = 3000;
const MAX_BATCH_SIZE = 20;

const queue = new Map<string, QueuedImpression>();
let flushTimer: ReturnType<typeof setInterval> | null = null;
let listenersAttached = false;

function clampDwellMs(value?: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.min(3_600_000, Math.round(value));
}

function clampWatchRatio(value?: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.min(1, value);
}

function sendBatch(events: QueuedImpression[], useBeacon: boolean): void {
  if (events.length === 0 || typeof window === "undefined") return;

  const body = JSON.stringify({ events });

  if (useBeacon && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    try {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon(ENDPOINT, blob)) {
        return;
      }
    } catch {
      // Fall through to fetch with keepalive
    }
  }

  try {
    void fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {
      // Telemetry is best-effort
    });
  } catch {
    // Telemetry is best-effort
  }
}

function flushInternal(useBeacon: boolean): void {
  if (queue.size === 0) return;

  const drained = Array.from(queue.values());
  queue.clear();

  for (let i = 0; i < drained.length; i += MAX_BATCH_SIZE) {
    const chunk = drained.slice(i, i + MAX_BATCH_SIZE);
    sendBatch(chunk, useBeacon);
  }
}

function ensureLifecycleListeners(): void {
  if (typeof window === "undefined") return;

  if (!listenersAttached) {
    listenersAttached = true;

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        flushInternal(true);
      }
    });

    window.addEventListener("pagehide", () => {
      flushInternal(true);
    });
  }

  if (flushTimer === null) {
    flushTimer = setInterval(() => {
      if (queue.size > 0) {
        flushInternal(false);
      }
    }, FLUSH_INTERVAL_MS);
  }
}

export function recordImpression(event: ImpressionEvent): void {
  if (typeof window === "undefined") return;
  if (!event.postId) return;

  ensureLifecycleListeners();

  const key = `${event.postId}:${event.source}`;
  const dwellMs = clampDwellMs(event.dwellMs);
  const watchRatio = clampWatchRatio(event.watchRatio);
  const completed = Boolean(event.completed);

  const existing = queue.get(key);
  if (existing) {
    existing.dwellMs = Math.max(existing.dwellMs, dwellMs);
    existing.watchRatio = Math.max(existing.watchRatio, watchRatio);
    existing.completed = existing.completed || completed;
  } else {
    queue.set(key, {
      postId: event.postId,
      source: event.source,
      dwellMs,
      watchRatio,
      completed,
    });
  }
}

export function flushImpressions(): void {
  flushInternal(true);
}
