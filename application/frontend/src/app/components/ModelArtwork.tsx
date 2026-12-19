"use client";

import { artworkIndex, materialIndex } from "../lib/visual";

const ORB_PALETTES = [
  { core: "#5ce46c", mid: "#209c44", deep: "#0a481c", highlight: "#d8ffe0" }, // Magic
  { core: "#38c8e8", mid: "#1c7cb0", deep: "#0a3458", highlight: "#d8f8ff" }, // Support
  { core: "#f0e442", mid: "#b09c14", deep: "#584804", highlight: "#fffcd0" }, // Command
  { core: "#b87cff", mid: "#7034b8", deep: "#301060", highlight: "#f0dcff" }, // Independent
  { core: "#e83838", mid: "#9c1824", deep: "#48060c", highlight: "#ffd8d8" }, // Summon
  { core: "#6088f4", mid: "#2444dc", deep: "#101c68", highlight: "#dce4ff" }, // Ice/HP
  { core: "#5cecb0", mid: "#20cc7c", deep: "#0a5434", highlight: "#d8fff0" }, // Mako/MP
  { core: "#f49838", mid: "#b05810", deep: "#582404", highlight: "#ffe8cc" }, // Fire
];

/**
 * Deterministic FF7 Materia-orb catalog artwork.
 * Uses stable workspace/model ID hashes with crisp pixel-art SVGs.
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
  const index = artworkIndex(workspace, model, ORB_PALETTES.length);
  const material = materialIndex(workspace, model, 4);
  const palette = ORB_PALETTES[index];
  const classes = mini
    ? `mini-art ${className}`.trim()
    : `artwork ${className}`.trim();

  return (
    <svg
      className={classes}
      viewBox="0 0 64 40"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      {/* Subtle dark FF7 grid backdrop */}
      <rect width="64" height="40" fill="#101228" />
      <rect x="0" y="19" width="64" height="2" fill="#1c2044" />
      <rect x="31" y="0" width="2" height="40" fill="#1c2044" />

      {/* Linked/Single Materia slot ring */}
      <rect x="20" y="8" width="24" height="24" fill="#181a38" />
      <rect x="18" y="12" width="2" height="16" fill="#7e808a" />
      <rect x="44" y="12" width="2" height="16" fill="#7e808a" />
      <rect x="24" y="6" width="16" height="2" fill="#eceef2" />
      <rect x="24" y="32" width="16" height="2" fill="#44466c" />
      <rect x="20" y="8" width="4" height="4" fill="#989aa8" />
      <rect x="40" y="8" width="4" height="4" fill="#989aa8" />
      <rect x="20" y="28" width="4" height="4" fill="#44466c" />
      <rect x="40" y="28" width="4" height="4" fill="#44466c" />

      {/* Materia Orb */}
      <rect x="24" y="10" width="16" height="20" fill={palette.deep} />
      <rect x="22" y="12" width="20" height="16" fill={palette.deep} />
      <rect x="24" y="11" width="14" height="16" fill={palette.mid} />
      <rect x="23" y="13" width="16" height="12" fill={palette.mid} />
      <rect x="25" y="12" width="11" height="11" fill={palette.core} />
      <rect x="26" y="13" width="4" height="4" fill={palette.highlight} />
      <rect x="27" y="14" width="2" height="2" fill="#ffffff" />

      {/* Material variation pips (1-4 stars/levels) */}
      {Array.from({ length: material + 1 }, (_, pip) => (
        <rect
          key={pip}
          x={50}
          y={10 + pip * 6}
          width={4}
          height={4}
          fill={palette.core}
        />
      ))}
    </svg>
  );
}
