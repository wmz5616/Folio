import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { optimizeImageBuffer, type OptimizeFolder } from "@/lib/image-optimize";

export const runtime = "nodejs";

const VALID_FOLDERS = new Set<OptimizeFolder>([
  "avatars",
  "posts",
  "stories",
  "reels",
  "messages",
]);

const MAX_BYTES = 32 * 1024 * 1024; // 32MB

export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const rawFolder = String(formData.get("folder") || "posts") as OptimizeFolder;
    const folder: OptimizeFolder = VALID_FOLDERS.has(rawFolder) ? rawFolder : "posts";

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing file" }, { status: 400 });
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      return NextResponse.json({ error: "Invalid file size" }, { status: 400 });
    }
    if (!file.type.startsWith("image/") || file.type === "image/gif") {
      return NextResponse.json({ error: "Not an optimizable image" }, { status: 400 });
    }

    const inputBuffer = Buffer.from(await file.arrayBuffer());
    const result = await optimizeImageBuffer(inputBuffer, file.type, folder);

    const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
    const optimizedName = `${baseName}${result.extension}`;

    return new NextResponse(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        "Content-Type": result.mimeType,
        "Content-Length": String(result.optimizedSize),
        "X-Original-Size": String(result.originalSize),
        "X-Optimized-Size": String(result.optimizedSize),
        "X-Was-Optimized": result.wasOptimized ? "1" : "0",
        "X-Optimized-Filename": encodeURIComponent(optimizedName),
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Image optimization failed" }, { status: 500 });
  }
}
