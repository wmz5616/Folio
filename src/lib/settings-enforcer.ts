import { prisma } from "@/lib/prisma";
import type { UserSettingsData } from "@/types/instagram";

export type NotificationChannel =
  | "LIKE"
  | "COMMENT"
  | "FOLLOW"
  | "MESSAGE"
  | "MENTION";

/**
 * Evaluates a recipient's real push/sleep-mode preferences from settingsJson.
 * Returns { createRecord, emitRealtime } so disabled switches actually silence
 * notifications and Sleep Mode mutes live push alerts.
 */
export async function evaluateNotificationDelivery(
  recipientId: string,
  channel: NotificationChannel
): Promise<{ createRecord: boolean; emitRealtime: boolean }> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: recipientId },
      select: { settingsJson: true },
    });
    const settings = ((user?.settingsJson as UserSettingsData | null) ||
      {}) as UserSettingsData;

    const sleepMuted = settings.sleepModeEnabled === true;

    let channelEnabled = true;
    switch (channel) {
      case "LIKE":
        channelEnabled = settings.pushLikes !== false;
        break;
      case "COMMENT":
        channelEnabled = settings.pushComments !== false;
        break;
      case "FOLLOW":
        channelEnabled = settings.pushFollows !== false;
        break;
      case "MESSAGE":
        channelEnabled = settings.pushMessages !== false;
        break;
      case "MENTION":
        channelEnabled = settings.pushLiveAndReels !== false;
        break;
    }

    if (!channelEnabled) {
      return { createRecord: false, emitRealtime: false };
    }
    return {
      createRecord: true,
      emitRealtime: !sleepMuted,
    };
  } catch {
    return { createRecord: true, emitRealtime: true };
  }
}

const SENSITIVE_KEYWORDS_RE =
  /(#nsfw|#18\+|#sensitive|#gore|#violent|#blood|#explicit|\bnsfw\b|\b18\+\b)/i;

export async function getUserSensitiveLevel(
  userId: string | null
): Promise<"more" | "standard" | "less"> {
  if (!userId) return "standard";
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { settingsJson: true },
    });
    const settings = ((user?.settingsJson as UserSettingsData | null) ||
      {}) as UserSettingsData;
    if (
      settings.sensitiveContentLevel === "less" ||
      settings.sensitiveContentLevel === "more"
    ) {
      return settings.sensitiveContentLevel;
    }
    return "standard";
  } catch {
    return "standard";
  }
}

export function isSensitiveText(text?: string | null): boolean {
  if (!text) return false;
  return SENSITIVE_KEYWORDS_RE.test(text);
}
