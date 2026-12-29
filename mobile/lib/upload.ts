import { API_BASE_URL, getStoredToken } from "@/lib/api";

export interface NativeUploadResult {
  url: string;
  mediaType: "IMAGE" | "VIDEO";
  mimeType: string;
  size: number;
}

export async function uploadMediaNative(
  uri: string,
  mimeType = "image/jpeg",
  fileName?: string
): Promise<NativeUploadResult> {
  const token = await getStoredToken();
  const ext = mimeType.startsWith("video/") ? "mp4" : "jpg";
  const name = fileName || `upload-${Date.now()}.${ext}`;

  const form = new FormData();
  form.append("file", {
    uri,
    name,
    type: mimeType,
  } as unknown as Blob);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 45000);
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api/mobile/upload`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.file?.url) {
    throw new Error(data?.error || "Upload failed");
  }
  return data.file as NativeUploadResult;
}
