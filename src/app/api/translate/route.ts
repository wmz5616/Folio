import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/security";

const MAX_CACHE_ENTRIES = 500;
const translationCache = new Map<
  string,
  { translatedText: string; detectedSourceLang: string | null }
>();

function normalizeTargetLang(raw?: string): string {
  const val = (raw || "en").trim();
  switch (val) {
    case "zh-CN":
    case "zh-Hans":
    case "zh":
      return "zh-CN";
    case "zh-TW":
    case "zh-Hant":
      return "zh-TW";
    case "ja":
      return "ja";
    case "ko":
      return "ko";
    default:
      return "en";
  }
}

function setCache(
  key: string,
  value: { translatedText: string; detectedSourceLang: string | null }
) {
  if (translationCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = translationCache.keys().next().value;
    if (firstKey) translationCache.delete(firstKey);
  }
  translationCache.set(key, value);
}

async function translateViaGoogleGtx(
  text: string,
  targetLang: string
): Promise<{ translatedText: string; detectedSourceLang: string | null } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
      targetLang
    )}&dt=t&q=${encodeURIComponent(text)}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown[];
    const segments = Array.isArray(data?.[0]) ? (data[0] as unknown[][]) : null;
    if (!segments) return null;
    const translated = segments
      .map((seg) => (typeof seg?.[0] === "string" ? seg[0] : ""))
      .join("")
      .trim();
    if (!translated) return null;
    const detected = typeof data?.[2] === "string" ? data[2] : null;
    return { translatedText: translated, detectedSourceLang: detected };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function translateViaMyMemory(
  text: string,
  targetLang: string
): Promise<{ translatedText: string; detectedSourceLang: string | null } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const mmLang = targetLang === "zh-CN" ? "zh-CN" : targetLang === "zh-TW" ? "zh-TW" : targetLang;
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text
    )}&langpair=autodetect|${encodeURIComponent(mmLang)}`;
    const res = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      responseData?: { translatedText?: string };
      responseStatus?: number;
    };
    const translated = data?.responseData?.translatedText?.trim();
    if (!translated || data?.responseStatus === 403) return null;
    return { translatedText: translated, detectedSourceLang: null };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: Request) {
  const body = await readJsonBody<{ text?: string; targetLang?: string }>(req);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) {
    return NextResponse.json({ error: "Text is required" }, { status: 400 });
  }
  if (text.length > 1000) {
    return NextResponse.json({ error: "Text too long" }, { status: 400 });
  }

  const targetLang = normalizeTargetLang(body?.targetLang);
  const cacheKey = `${targetLang}::${text}`;
  const cached = translationCache.get(cacheKey);
  if (cached) {
    return NextResponse.json({ ...cached, cached: true });
  }

  const result =
    (await translateViaGoogleGtx(text, targetLang)) ||
    (await translateViaMyMemory(text, targetLang));

  if (!result) {
    return NextResponse.json({ error: "Translation service unavailable" }, { status: 502 });
  }

  setCache(cacheKey, result);
  return NextResponse.json({ ...result, cached: false });
}
