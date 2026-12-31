import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { readJsonBody } from "@/lib/security";

export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await readJsonBody(req)) as {
      mediaUrl?: string;
      locale?: string;
    };
    const mediaUrl = typeof body.mediaUrl === "string" ? body.mediaUrl.trim() : "";
    if (!mediaUrl) {
      return NextResponse.json({ error: "Missing mediaUrl" }, { status: 400 });
    }

    // Optional cloud Whisper transcription if OPENAI_API_KEY or GROQ_API_KEY is configured
    const groqKey = process.env.GROQ_API_KEY?.trim();
    const openaiKey = process.env.OPENAI_API_KEY?.trim();
    const apiKey = groqKey || openaiKey;

    if (!apiKey) {
      return NextResponse.json({
        ok: false,
        transcript: "",
        reason: "no_stt_provider",
      });
    }

    const endpoint = groqKey
      ? "https://api.groq.com/openai/v1/audio/transcriptions"
      : "https://api.openai.com/v1/audio/transcriptions";
    const model = groqKey ? "whisper-large-v3-turbo" : "whisper-1";

    const audioRes = await fetch(mediaUrl);
    if (!audioRes.ok) {
      return NextResponse.json({
        ok: false,
        transcript: "",
        reason: "audio_fetch_failed",
      });
    }
    const audioBuf = await audioRes.arrayBuffer();
    const contentType = audioRes.headers.get("content-type") || "audio/webm";
    const ext = contentType.includes("mp4") || contentType.includes("m4a")
      ? "m4a"
      : contentType.includes("ogg")
      ? "ogg"
      : "webm";

    const form = new FormData();
    form.append(
      "file",
      new Blob([audioBuf], { type: contentType }),
      `voice.${ext}`
    );
    form.append("model", model);
    if (body.locale?.startsWith("zh")) {
      form.append("language", "zh");
    } else if (body.locale?.startsWith("en")) {
      form.append("language", "en");
    } else if (body.locale?.startsWith("ja")) {
      form.append("language", "ja");
    } else if (body.locale?.startsWith("ko")) {
      form.append("language", "ko");
    }

    const sttRes = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    if (!sttRes.ok) {
      return NextResponse.json({
        ok: false,
        transcript: "",
        reason: "stt_failed",
      });
    }
    const data = (await sttRes.json()) as { text?: string };
    const text = (data.text || "").trim();
    return NextResponse.json({
      ok: Boolean(text),
      transcript: text,
      reason: text ? undefined : "empty",
    });
  } catch {
    return NextResponse.json({
      ok: false,
      transcript: "",
      reason: "error",
    });
  }
}
