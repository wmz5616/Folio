import React from "react";

export default function MainTemplate({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="ig-page-enter">{children}</div>;
}
