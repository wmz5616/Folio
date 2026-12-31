export interface VoiceMessagePayload {
  durationSec: number;
  transcript: string;
}

const VOICE_PREFIX = "__VOICE__:";

export function isVoiceContent(content?: string | null): boolean {
  return typeof content === "string" && content.startsWith(VOICE_PREFIX);
}

export function encodeVoicePayload(
  durationSec: number,
  transcript?: string
): string {
  const safeDur = Math.max(1, Math.round(durationSec || 1));
  const cleanText = (transcript || "").trim();
  if (!cleanText) {
    return `${VOICE_PREFIX}${safeDur}`;
  }
  return `${VOICE_PREFIX}${JSON.stringify({
    d: safeDur,
    t: cleanText.slice(0, 1200),
  })}`;
}

export function parseVoicePayload(
  content?: string | null
): VoiceMessagePayload | null {
  if (!isVoiceContent(content)) return null;
  const raw = content!.slice(VOICE_PREFIX.length).trim();
  if (raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw) as { d?: unknown; t?: unknown };
      return {
        durationSec: Math.max(1, Math.round(Number(parsed.d) || 1)),
        transcript: typeof parsed.t === "string" ? parsed.t.trim() : "",
      };
    } catch {
      return { durationSec: 1, transcript: "" };
    }
  }
  return {
    durationSec: Math.max(1, Math.round(Number(raw) || 1)),
    transcript: "",
  };
}

export function formatVoicePreview(
  content?: string | null,
  locale = "zh-CN"
): string | null {
  const parsed = parseVoicePayload(content);
  if (!parsed) return null;
  const dur = parsed.durationSec;
  const mins = Math.floor(dur / 60);
  const secs = dur % 60;
  const durLabel = mins > 0 ? `${mins}:${secs < 10 ? "0" : ""}${secs}` : `${secs}"`;
  if (locale === "zh-TW") return `[語音] ${durLabel}`;
  if (locale.startsWith("zh")) return `[语音] ${durLabel}`;
  if (locale === "ja") return `音声メッセージ ${durLabel}`;
  if (locale === "ko") return `음성 메시지 ${durLabel}`;
  return `Voice message ${durLabel}`;
}
