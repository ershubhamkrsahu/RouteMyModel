"use client";

import { Avatar, AvatarFallback } from "@bruceblay/materia-ui";
import { stableHash } from "../lib/visual";

const ORB_COLORS = [
  "#5ce46c", // Magic
  "#38c8e8", // Support
  "#f0e442", // Command
  "#b87cff", // Independent
  "#e83838", // Summon
];

/** Deterministic FF7-themed workspace avatar using Materia UI's Avatar frame. */
export default function WorkspaceAvatar({
  workspaceId,
  workspaceName,
  className = "",
}: {
  workspaceId: string;
  workspaceName: string;
  className?: string;
}) {
  const initials = (workspaceName || "WS").slice(0, 2).toUpperCase();
  const accent = ORB_COLORS[stableHash(`avatar:${workspaceId}`) % ORB_COLORS.length];

  return (
    <Avatar size="sm" className={className}>
      <AvatarFallback>
        <span style={{ color: accent }}>{initials}</span>
      </AvatarFallback>
    </Avatar>
  );
}
