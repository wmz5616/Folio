"use client";

import React, { useEffect, useState } from "react";

function isChunkLoadError(error: Error & { digest?: string }): boolean {
  const msg = `${error?.name || ""} ${error?.message || ""}`;
  return (
    msg.includes("ChunkLoadError") ||
    msg.includes("Loading chunk") ||
    msg.includes("Failed to fetch dynamically imported module") ||
    msg.includes("Importing a module script failed")
  );
}

async function clearCachesAndReload() {
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // ignore cache API errors
  }
  window.location.reload();
}

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    if (isChunkLoadError(error)) {
      const key = "ig_chunk_auto_reloaded";
      const last = Number(sessionStorage.getItem(key) || "0");
      if (Date.now() - last > 15000) {
        sessionStorage.setItem(key, String(Date.now()));
        setReloading(true);
        void clearCachesAndReload();
      }
    }
  }, [error]);

  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center px-6 py-12 bg-[var(--ig-primary-bg,#ffffff)] text-[var(--ig-primary-text,#0c1014)] text-center">
      <div className="max-w-sm w-full space-y-4">
        <h2 className="text-lg font-semibold">
          {reloading ? "正在更新页面..." : "页面加载遇到了一点问题"}
        </h2>
        <p className="text-sm text-[var(--ig-secondary-text,#737373)] leading-relaxed">
          {reloading
            ? "检测到新版本发布，正在自动刷新缓存。"
            : "可能是网络波动或版本刚更新导致的临时异常，点击下方按钮即可恢复。"}
        </p>
        {!reloading && error?.message && (
          <div className="text-xs text-left font-mono bg-[var(--ig-secondary-bg,#f3f4f6)] text-[var(--ig-secondary-text,#555)] rounded-lg p-3 break-all max-h-32 overflow-y-auto">
            {error.name ? `${error.name}: ` : ""}
            {error.message}
          </div>
        )}
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => {
              setReloading(true);
              void clearCachesAndReload();
            }}
            className="px-5 py-2.5 rounded-lg bg-[#0095f6] text-white text-sm font-semibold active:scale-95 transition-transform"
          >
            重新加载
          </button>
          <button
            type="button"
            onClick={() => reset()}
            className="px-4 py-2.5 rounded-lg border border-[var(--ig-border,#dbdbdb)] text-sm font-medium active:scale-95 transition-transform"
          >
            重试
          </button>
        </div>
      </div>
    </div>
  );
}
