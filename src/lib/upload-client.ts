"use client";

import { genUploader } from "uploadthing/client";
import type { OurFileRouter } from "@/app/api/uploadthing/core";

export type UploadFolder = keyof OurFileRouter;

export interface UploadedMediaFile {
  url: string;
  mediaType: "IMAGE" | "VIDEO";
  mimeType: string;
  size: number;
}

const { uploadFiles } = genUploader<OurFileRouter>();

async function optimizeImageBeforeUpload(
  file: File,
  folder: UploadFolder
): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") {
    return file;
  }
  try {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("folder", folder);

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15_000);
    const res = await fetch("/api/media/optimize", {
      method: "POST",
      body: fd,
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer));

    if (!res.ok) return file;
    const wasOptimized = res.headers.get("X-Was-Optimized") === "1";
    if (!wasOptimized) return file;

    const blob = await res.blob();
    if (!blob || blob.size <= 0) return file;

    const mime = res.headers.get("Content-Type") || blob.type || file.type;
    const encodedName = res.headers.get("X-Optimized-Filename");
    const nextName = encodedName ? decodeURIComponent(encodedName) : file.name;
    return new File([blob], nextName, { type: mime, lastModified: Date.now() });
  } catch {
    return file;
  }
}

export async function uploadMedia(
  folder: UploadFolder,
  files: File | File[]
): Promise<{ file: UploadedMediaFile; files: UploadedMediaFile[] }> {
  const list = Array.isArray(files) ? files : [files];
  if (list.length === 0) {
    throw new Error("No file selected");
  }

  const preparedFiles = await Promise.all(
    list.map((f) => optimizeImageBeforeUpload(f, folder))
  );

  const res = await uploadFiles(folder, { files: preparedFiles });
  const mapped: UploadedMediaFile[] = res.map((item, idx) => {
    const rawFile = preparedFiles[idx];
    const mime = item.type || rawFile?.type || "image/jpeg";
    return {
      url: item.ufsUrl || item.url,
      mediaType: mime.startsWith("video/") ? "VIDEO" : "IMAGE",
      mimeType: mime,
      size: item.size ?? rawFile?.size ?? 0,
    };
  });

  if (mapped.length === 0) {
    throw new Error("Upload failed");
  }

  return { file: mapped[0], files: mapped };
}
