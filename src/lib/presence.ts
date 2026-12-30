import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { UserSettingsData } from "@/types/instagram";

const ONLINE_WINDOW_MS = 5 * 60_000;
const DB_PERSIST_THROTTLE_MS = 60_000;

declare global {
  // eslint-disable-next-line no-var
  var __folioPresenceMap: Map<string, number> | undefined;
  // eslint-disable-next-line no-var
  var __folioPresencePersistedMap: Map<string, number> | undefined;
}

function getPresenceMap(): Map<string, number> {
  if (!globalThis.__folioPresenceMap) {
    globalThis.__folioPresenceMap = new Map<string, number>();
  }
  return globalThis.__folioPresenceMap;
}

function getPersistedMap(): Map<string, number> {
  if (!globalThis.__folioPresencePersistedMap) {
    globalThis.__folioPresencePersistedMap = new Map<string, number>();
  }
  return globalThis.__folioPresencePersistedMap;
}

/**
 * Records a user's real-time activity timestamp in memory and persists
 * to `users.settingsJson.lastActiveAt` at most once per minute.
 */
export async function touchUserPresence(
  userId: string,
  existingSettings?: UserSettingsData | null
): Promise<string> {
  const nowMs = Date.now();
  const iso = new Date(nowMs).toISOString();
  getPresenceMap().set(userId, nowMs);

  const persistedMap = getPersistedMap();
  const lastPersisted = persistedMap.get(userId) ?? 0;
  if (nowMs - lastPersisted < DB_PERSIST_THROTTLE_MS) {
    return iso;
  }
  persistedMap.set(userId, nowMs);

  // Persist asynchronously in background so presence endpoint responds in <5ms
  void (async () => {
    try {
      let settings = existingSettings;
      if (!settings) {
        const row = await prisma.user.findUnique({
          where: { id: userId },
          select: { settingsJson: true },
        });
        settings = (row?.settingsJson || {}) as UserSettingsData;
      }
      await prisma.user.update({
        where: { id: userId },
        data: {
          settingsJson: {
            ...settings,
            lastActiveAt: iso,
          } as Prisma.InputJsonValue,
        },
      });
    } catch {
      // Non-critical heartbeat failure
    }
  })();

  return iso;
}

/**
 * Computes whether a user is currently online and their last active ISO timestamp,
 * respecting the `showActivityStatus` privacy setting (enabled by default).
 */
export function getUserPresence(
  userId: string,
  settingsJson?: unknown,
  fallbackUpdatedAt?: Date | string | null
): { isOnline: boolean; lastActiveAt: string | null } {
  const settings = (settingsJson || {}) as UserSettingsData;
  if (settings.showActivityStatus === false) {
    return { isOnline: false, lastActiveAt: null };
  }

  const memMs = getPresenceMap().get(userId) ?? 0;
  const dbMs =
    typeof settings.lastActiveAt === "string"
      ? new Date(settings.lastActiveAt).getTime()
      : 0;
  const fallbackMs = fallbackUpdatedAt ? new Date(fallbackUpdatedAt).getTime() : 0;

  const latestMs = Math.max(
    Number.isFinite(memMs) ? memMs : 0,
    Number.isFinite(dbMs) ? dbMs : 0,
    Number.isFinite(fallbackMs) ? fallbackMs : 0
  );

  if (!latestMs) {
    return { isOnline: false, lastActiveAt: null };
  }

  const isOnline = Date.now() - latestMs < ONLINE_WINDOW_MS;
  return {
    isOnline,
    lastActiveAt: new Date(latestMs).toISOString(),
  };
}
