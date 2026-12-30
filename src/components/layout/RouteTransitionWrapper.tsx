"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

function getRouteDepth(path: string): number {
  if (path === "/" || path === "/explore" || path === "/reels") return 0;
  if (
    path.startsWith("/accounts") ||
    path.startsWith("/settings") ||
    path.startsWith("/p/") ||
    path.startsWith("/direct/t/")
  ) {
    return 2;
  }
  return 1;
}

export function RouteTransitionWrapper({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const prevPathRef = useRef(pathname);
  const [animClass, setAnimClass] = useState<string>("");

  useEffect(() => {
    const prev = prevPathRef.current;
    if (prev === pathname) return;
    const prevDepth = getRouteDepth(prev);
    const nextDepth = getRouteDepth(pathname);
    const dir: "forward" | "back" | "tab" =
      nextDepth > prevDepth
        ? "forward"
        : nextDepth < prevDepth
        ? "back"
        : "tab";
    document.documentElement.dataset.navDir = dir;
    prevPathRef.current = pathname;

    setAnimClass(
      dir === "forward"
        ? "ig-route-forward"
        : dir === "back"
        ? "ig-route-back"
        : "ig-route-tab"
    );
    // Guarantee class clears after transition so NO persistent containing block ever traps position:fixed children
    const timer = setTimeout(() => setAnimClass(""), 260);
    return () => clearTimeout(timer);
  }, [pathname]);

  return (
    <div
      className={animClass || undefined}
      onAnimationEnd={() => setAnimClass("")}
    >
      {children}
    </div>
  );
}
