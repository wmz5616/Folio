import { NextResponse } from "next/server";
import { UTApi } from "uploadthing/server";
import { getCurrentUserId } from "@/lib/auth";

const MAX_BYTES = 32 * 1024 * 1024;
const ALLOWED_MIME_PREFIXES = ["image/", "video/"];

export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!process.env.UPLOADTHING_TOKEN) {
      return NextResponse.json(
        { error: "UPLOADTHING_TOKEN is not configured" },
        { status: 500 }
      );
    }

    const formData = await req.formData();
    const rawFiles = formData.getAll("file").filter((v): v is File => v instanceof File);
    if (rawFiles.length === 0) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (rawFiles.length > 10) {
      return NextResponse.json({ error: "At most 10 files per upload" }, { status: 400 });
    }

    for (const f of rawFiles) {
      if (f.size <= 0 || f.size > MAX_BYTES) {
        return NextResponse.json(
          { error: "File size must be between 1B and 32MB" },
          { status: 400 }
        );
      }
      if (!ALLOWED_MIME_PREFIXES.some((p) => f.type.startsWith(p))) {
        return NextResponse.json(
          { error: `Unsupported file type: ${f.type || "unknown"}` },
          { status: 400 }
        );
      }
    }

    const utapi = new UTApi();
    const uploaded = await utapi.uploadFiles(rawFiles);

    const files = uploaded
      .map((item, idx) => {
        if (item.error || !item.data) return null;
        const mime = item.data.type || rawFiles[idx]?.type || "image/jpeg";
        return {
          url: item.data.ufsUrl || item.data.url,
          mediaType: mime.startsWith("video/") ? ("VIDEO" as const) : ("IMAGE" as const),
          mimeType: mime,
          size: item.data.size,
        };
      })
      .filter((v): v is NonNullable<typeof v> => v !== null);

    if (files.length === 0) {
      return NextResponse.json({ error: "Upload failed" }, { status: 500 });
    }

    return NextResponse.json({ file: files[0], files });
  } catch (err) {
    console.error("POST /api/mobile/upload error:", err);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
