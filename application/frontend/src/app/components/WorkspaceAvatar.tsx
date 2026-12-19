"use client";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { stableHash } from "../lib/visual";

const AVATAR_TONES = [
  "bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-900",
  "bg-slate-800 text-slate-50 dark:bg-slate-200 dark:text-slate-900",
  "bg-stone-800 text-stone-50 dark:bg-stone-200 dark:text-stone-900",
  "bg-neutral-800 text-neutral-50 dark:bg-neutral-200 dark:text-neutral-900",
];

/** Deterministic shadcn Avatar for the connected workspace. */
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
  const tone = AVATAR_TONES[stableHash(`avatar:${workspaceId}`) % AVATAR_TONES.length];

  return (
    <Avatar size="sm" className={className}>
      <AvatarFallback className={`text-xs font-semibold ${tone}`}>
        {initials}
      </AvatarFallback>
    </Avatar>
  );
}
