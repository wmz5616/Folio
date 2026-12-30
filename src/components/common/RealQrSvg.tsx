"use client";

import React, { useMemo } from "react";
import QRCode from "qrcode";

interface RealQrSvgProps {
  value: string;
  fgColor?: string;
  bgColor?: string;
  className?: string;
  ariaLabel?: string;
}

/**
 * Genuine ISO/IEC 18004 scannable QR Code SVG renderer using `qrcode`.
 * Includes a 2-module quiet zone so iOS Camera / Android Camera / WeChat scan instantly.
 */
export function RealQrSvg({
  value,
  fgColor = "#0c1014",
  bgColor = "#ffffff",
  className = "w-[200px] h-[200px]",
  ariaLabel = "QR Code",
}: RealQrSvgProps) {
  const { size, cells } = useMemo(() => {
    const safeVal = value.trim() || "https://supernanyuan.com";
    const qr = QRCode.create(safeVal, { errorCorrectionLevel: "M" });
    const n = qr.modules.size;
    const data = qr.modules.data;
    const rects: Array<{ r: number; c: number }> = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (data[r * n + c]) {
          rects.push({ r, c });
        }
      }
    }
    return { size: n, cells: rects };
  }, [value]);

  const quiet = 2;
  const viewSize = size + quiet * 2;

  return (
    <svg
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      className={className}
      shapeRendering="crispEdges"
      role="img"
      aria-label={ariaLabel}
    >
      <rect width={viewSize} height={viewSize} fill={bgColor} />
      {cells.map(({ r, c }) => (
        <rect
          key={`${r}-${c}`}
          x={c + quiet}
          y={r + quiet}
          width={1}
          height={1}
          fill={fgColor}
        />
      ))}
    </svg>
  );
}
