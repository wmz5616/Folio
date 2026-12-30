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
  const [navDir, setNavDir] = useState<"forward" | "back" | "tab">("tab");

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
    setNavDir(dir);
    document.documentElement.dataset.navDir = dir;
    prevPathRef.current = pathname;
  }, [pathname]);

  const animClass =
    navDir === "forward"
      ? "ig-route-forward"
      : navDir === "back"
      ? "ig-route-back"
      : "ig-route-tab";

  return (
    <div key={pathname} className={animClass}>
      {children}
    </div>
  );
}
