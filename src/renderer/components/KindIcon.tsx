import React from "react";
import { MessagesSquare, Music } from "lucide-react";
import type { ContentKind } from "@shared/types";

/** One icon per package type, shared by the sidebar, dashboard and cards. */
export function KindIcon({ kind, size = 18 }: { kind: ContentKind; size?: number }): React.ReactElement {
  const IconComponent = kind === "reetalk" ? MessagesSquare : Music;
  return <IconComponent size={size} strokeWidth={2} aria-hidden="true" />;
}
