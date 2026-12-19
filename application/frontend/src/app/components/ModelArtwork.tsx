"use client";

import { useState } from "react";
import { artworkIndex, materialIndex } from "../lib/visual";

/**
 * Deterministic catalog artwork. The cover comes from a local SVG file that is
 * selected by immutable workspace/model IDs; no image request leaves the app.
 * If a local file cannot be decoded, a same-size inline SVG is rendered once.
 */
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
  const material = materialIndex(workspace, model, 4);
  const src = `/art/model-${String(index + 1).padStart(2, "0")}.svg`;
  const [failedSrc, setFailedSrc] = useState("");

  const classes = mini
    ? `mini-art ${className}`.trim()
    : `artwork ${className}`.trim();

  if (failedSrc === src) return <FallbackArtwork className={classes} />;

  return (
    <img
      className={`${classes} material-${material + 1}`}
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      width={320}
      height={200}
      decoding="async"
      onError={() => setFailedSrc(src)}
    />
  );
}

function FallbackArtwork({ className }: { className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 320 200"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <g transform="translate(0 6)">
        <path d="M72 126l88-26 88 26-88 27z" fill="#ff5800" />
        <path d="M72 126v18l88 27v-18z" fill="#d84700" />
        <path d="M248 126v18l-88 27v-18z" fill="#9f3300" />
      </g>
      <g transform="translate(0 -22)">
        <path d="M72 126l88-26 88 26-88 27z" fill="#ff7a2f" />
        <path d="M72 126v18l88 27v-18z" fill="#d84700" />
        <path d="M248 126v18l-88 27v-18z" fill="#9f3300" />
      </g>
      <g transform="translate(0 -50)">
        <path d="M72 126l88-26 88 26-88 27z" fill="#ffa36b" />
        <path d="M72 126v18l88 27v-18z" fill="#e85610" />
        <path d="M248 126v18l-88 27v-18z" fill="#b03c00" />
      </g>
    </svg>
  );
}
