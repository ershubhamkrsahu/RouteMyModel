"use client";

import { artworkIndex, materialIndex } from "../lib/visual";

const PALETTES = [
  { bg: "from-zinc-100 to-zinc-200 dark:from-zinc-900 dark:to-zinc-800", stroke: "stroke-zinc-400 dark:stroke-zinc-600", fill: "fill-zinc-900/10 dark:fill-zinc-100/10" },
  { bg: "from-slate-100 to-slate-200 dark:from-slate-900 dark:to-slate-800", stroke: "stroke-slate-400 dark:stroke-slate-600", fill: "fill-slate-900/10 dark:fill-slate-100/10" },
  { bg: "from-stone-100 to-stone-200 dark:from-stone-900 dark:to-stone-800", stroke: "stroke-stone-400 dark:stroke-stone-600", fill: "fill-stone-900/10 dark:fill-stone-100/10" },
  { bg: "from-neutral-100 to-neutral-200 dark:from-neutral-900 dark:to-neutral-800", stroke: "stroke-neutral-400 dark:stroke-neutral-600", fill: "fill-neutral-900/10 dark:fill-neutral-100/10" },
];

/** Deterministic minimalist geometric artwork for model cards. */
export default function ModelArtwork({
  workspaceId,
  modelId,
  seed,
  mini = false,
  className = "",
}: {
  workspaceId?: string;
  modelId?: string;
  seed?: string;
  mini?: boolean;
  className?: string;
}) {
  const workspace = workspaceId ?? "local";
  const model = modelId ?? seed ?? "fallback";
  const index = artworkIndex(workspace, model, 8);
  const material = materialIndex(workspace, model, PALETTES.length);
  const palette = PALETTES[material];

  return (
    <div
      aria-hidden="true"
      className={`flex items-center justify-center bg-gradient-to-br ${palette.bg} ${
        mini ? "size-9 rounded-md border" : "w-full h-full"
      } ${className}`.trim()}
    >
      <svg
        viewBox="0 0 120 80"
        className={`${mini ? "size-6" : "w-28 h-20"} ${palette.stroke} ${palette.fill}`}
        fill="none"
        strokeWidth="1.5"
      >
        {index % 4 === 0 && (
          <>
            <rect x="28" y="16" width="64" height="48" rx="8" />
            <circle cx="60" cy="40" r="14" />
          </>
        )}
        {index % 4 === 1 && (
          <>
            <circle cx="48" cy="40" r="18" />
            <circle cx="72" cy="40" r="18" />
          </>
        )}
        {index % 4 === 2 && (
          <>
            <polygon points="60,12 92,30 60,48 28,30" />
            <polyline points="28,42 60,60 92,42" />
            <polyline points="28,52 60,70 92,52" />
          </>
        )}
        {index % 4 === 3 && (
          <>
            <rect x="24" y="20" width="32" height="40" rx="6" />
            <rect x="64" y="20" width="32" height="40" rx="6" />
            <line x1="56" y1="40" x2="64" y2="40" />
          </>
        )}
      </svg>
    </div>
  );
}
