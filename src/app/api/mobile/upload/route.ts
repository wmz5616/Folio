import { NextResponse } from "next/server";
import { UTApi } from "uploadthing/server";
import { getCurrentUserId } from "@/lib/auth";
import { isAllowedMobileUploadMime, verifyMagicBytes } from "@/lib/storage";

const MAX_BYTES = 32 * 1024 * 1024;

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

    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return NextResponse.json({ error: "Invalid multipart form data" }, { status: 400 });
    }

    const rawFiles = formData.getAll("file").filter((v): v is File => v instanceof File);
    if (rawFiles.length === 0) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (rawFiles.length > 10) {
      return NextResponse.json({ error: "At most 10 files per upload" }, { status: 400 });
    }

    const validatedFiles: File[] = [];
    for (const f of rawFiles) {
      if (f.size <= 0 || f.size > MAX_BYTES) {
        return NextResponse.json(
          { error: "File size must be between 1B and 32MB" },
          { status: 400 }
        );
      }
      const mime = (f.type || "").trim().toLowerCase();
      if (!isAllowedMobileUploadMime(mime)) {
        return NextResponse.json(
          { error: `Unsupported file type: ${f.type || "unknown"}` },
          { status: 400 }
        );
      }
      const buf = Buffer.from(await f.arrayBuffer());
      if (!verifyMagicBytes(buf, mime)) {
        return NextResponse.json(
          { error: "File content does not match declared media type" },
          { status: 400 }
        );
      }
      validatedFiles.push(new File([buf], f.name || "upload", { type: mime }));
    }

    const utapi = new UTApi();
    const uploaded = await utapi.uploadFiles(validatedFiles);

    const files = uploaded
      .map((item, idx) => {
        if (item.error || !item.data) return null;
        const mime = item.data.type || validatedFiles[idx]?.type || "image/jpeg";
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
