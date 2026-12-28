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
    // ignore
  }
  window.location.reload();
}

export default function GlobalError({
  error,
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
    <html lang="zh-CN">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          backgroundColor: "#ffffff",
          color: "#0c1014",
          textAlign: "center",
        }}
      >
        <div style={{ maxWidth: 360, width: "100%" }}>
          <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 10 }}>
            {reloading ? "正在更新页面..." : "页面加载遇到了一点问题"}
          </h2>
          <p style={{ fontSize: 14, color: "#737373", lineHeight: 1.5, marginBottom: 16 }}>
            {reloading
              ? "检测到新版本发布，正在自动刷新缓存。"
              : "可能是版本刚更新或网络波动导致的临时异常，点击下方按钮即可恢复。"}
          </p>
          {!reloading && error?.message && (
            <div
              style={{
                fontSize: 12,
                textAlign: "left",
                fontFamily: "monospace",
                backgroundColor: "#f3f4f6",
                color: "#555",
                borderRadius: 8,
                padding: 12,
                wordBreak: "break-all",
                maxHeight: 120,
                overflowY: "auto",
                marginBottom: 16,
              }}
            >
              {error.name ? `${error.name}: ` : ""}
              {error.message}
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setReloading(true);
              void clearCachesAndReload();
            }}
            style={{
              padding: "10px 24px",
              borderRadius: 8,
              border: "none",
              backgroundColor: "#0095f6",
              color: "#ffffff",
              fontSize: 14,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            重新加载
          </button>
        </div>
      </body>
    </html>
  );
}
