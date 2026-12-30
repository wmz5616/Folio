export type CallRecordStatus =
  | "completed"
  | "cancelled"
  | "rejected"
  | "missed"
  | "failed";

export interface CallRecordPayload {
  mode: "audio" | "video";
  status: CallRecordStatus;
  durationSec: number;
}

const CALL_PREFIX = "__CALL__:";

export function encodeCallRecord(payload: CallRecordPayload): string {
  return `${CALL_PREFIX}${JSON.stringify({
    mode: payload.mode === "video" ? "video" : "audio",
    status: payload.status,
    durationSec: Math.max(0, Math.round(payload.durationSec || 0)),
  })}`;
}

export function parseCallRecord(content?: string | null): CallRecordPayload | null {
  if (!content || !content.startsWith(CALL_PREFIX)) return null;
  try {
    const raw = JSON.parse(content.slice(CALL_PREFIX.length)) as Partial<CallRecordPayload>;
    const mode = raw.mode === "video" ? "video" : "audio";
    const validStatuses: CallRecordStatus[] = [
      "completed",
      "cancelled",
      "rejected",
      "missed",
      "failed",
    ];
    const status: CallRecordStatus = validStatuses.includes(raw.status as CallRecordStatus)
      ? (raw.status as CallRecordStatus)
      : "cancelled";
    const durationSec =
      typeof raw.durationSec === "number" && Number.isFinite(raw.durationSec)
        ? Math.max(0, Math.round(raw.durationSec))
        : 0;
    return { mode, status, durationSec };
  } catch {
    return null;
  }
}

export function formatCallDuration(durationSec: number): string {
  const total = Math.max(0, Math.round(durationSec));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function getCallRecordDisplay(
  record: CallRecordPayload,
  isMine: boolean,
  locale: string
): { title: string; subtitle: string; isAlert: boolean } {
  const isZhTW = locale === "zh-TW";
  const isZh = locale.startsWith("zh");
  const isJa = locale === "ja";
  const isKo = locale === "ko";

  const modeLabel =
    record.mode === "video"
      ? isZhTW
        ? "視訊通話"
        : isZh
        ? "视频通话"
        : isJa
        ? "ビデオ通話"
        : isKo
        ? "영상 통화"
        : "Video call"
      : isZhTW
      ? "語音通話"
      : isZh
      ? "语音通话"
      : isJa
      ? "音声通話"
      : isKo
      ? "음성 통화"
      : "Audio call";

  if (record.status === "completed") {
    const dur = formatCallDuration(record.durationSec);
    return {
      title: modeLabel,
      subtitle: isZhTW
        ? `通話時長 ${dur}`
        : isZh
        ? `通话时长 ${dur}`
        : isJa
        ? `通話時間 ${dur}`
        : isKo
        ? `통화 시간 ${dur}`
        : `Duration ${dur}`,
      isAlert: false,
    };
  }

  if (record.status === "cancelled") {
    return {
      title: modeLabel,
      subtitle: isMine
        ? isZhTW
          ? "已取消"
          : isZh
          ? "已取消"
          : isJa
          ? "キャンセル済み"
          : isKo
          ? "취소됨"
          : "Cancelled"
        : isZhTW
        ? "對方已取消"
        : isZh
        ? "对方已取消"
        : isJa
        ? "相手がキャンセル"
        : isKo
        ? "상대방이 취소함"
        : "Caller cancelled",
      isAlert: !isMine,
    };
  }

  if (record.status === "rejected") {
    return {
      title: modeLabel,
      subtitle: isMine
        ? isZhTW
          ? "對方已拒接"
          : isZh
          ? "对方已拒接"
          : isJa
          ? "応答拒否"
          : isKo
          ? "상대방이 거절함"
          : "Declined"
        : isZhTW
        ? "已拒接"
        : isZh
        ? "已拒接"
        : isJa
        ? "拒否しました"
        : isKo
        ? "거절함"
        : "Declined",
      isAlert: true,
    };
  }

  if (record.status === "missed") {
    return {
      title: modeLabel,
      subtitle: isMine
        ? isZhTW
          ? "對方未接聽"
          : isZh
          ? "对方未接听"
          : isJa
          ? "応答なし"
          : isKo
          ? "응답 없음"
          : "No answer"
        : isZhTW
        ? "未接來電"
        : isZh
        ? "未接听"
        : isJa
        ? "不在着信"
        : isKo
        ? "부재중 통화"
        : "Missed call",
      isAlert: true,
    };
  }

  return {
    title: modeLabel,
    subtitle: isZhTW
      ? "連線中斷"
      : isZh
      ? "连接失败"
      : isJa
      ? "接続に失敗しました"
      : isKo
      ? "연결 실패"
      : "Connection failed",
    isAlert: true,
  };
}

export function formatCallRecordPreview(
  content: string | null | undefined,
  isMine: boolean,
  locale: string
): string | null {
  const rec = parseCallRecord(content);
  if (!rec) return null;
  const { title, subtitle } = getCallRecordDisplay(rec, isMine, locale);
  return `[${title}] ${subtitle}`;
}
