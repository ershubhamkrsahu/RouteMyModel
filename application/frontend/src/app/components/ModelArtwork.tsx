"use client";

import { useId } from "react";

function hash(seed: string) {
  let value = 0;
  for (let i = 0; i < seed.length; i += 1) {
    value = (value * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return value;
}

/** Four fixed SVG artworks. The seed only selects a variant; nothing is random. */
export default function ModelArtwork({
  seed,
  mini = false,
  className = "",
}: {
  seed: string;
  mini?: boolean;
  className?: string;
}) {
  const variant = hash(seed) % 4;
  const id = useId().replace(/:/g, "");
  const accent = "var(--accent)";
  const line = "var(--edge)";
  const shade = "var(--preview-deep)";
  const classes = mini ? `mini-art ${className}`.trim() : `artwork ${className}`.trim();

  return (
    <svg
      className={classes}
      viewBox="0 0 320 200"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`bg-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--preview)" />
          <stop offset="100%" stopColor="var(--preview-deep)" />
        </linearGradient>
      </defs>
      <rect width="320" height="200" fill={`url(#bg-${id})`} />
      {variant === 0 && (
        <g fill="none" stroke={line} strokeWidth="1.4" opacity="0.75">
          <ellipse cx="160" cy="100" rx="116" ry="38" />
          <ellipse cx="160" cy="100" rx="86" ry="28" transform="rotate(-24 160 100)" />
          <ellipse cx="160" cy="100" rx="54" ry="17" transform="rotate(24 160 100)" />
          <circle cx="160" cy="100" r="9" fill={accent} stroke="none" />
          <circle cx="252" cy="80" r="5" fill={accent} stroke="none" />
          <circle cx="72" cy="122" r="4" fill={line} stroke="none" />
        </g>
      )}
      {variant === 1 && (
        <g>
          <rect x="58" y="34" width="204" height="34" rx="10" fill={shade} opacity="0.7" />
          <rect x="72" y="74" width="176" height="34" rx="10" fill={line} opacity="0.55" />
          <rect x="86" y="114" width="148" height="34" rx="10" fill={accent} opacity="0.9" />
          <path d="M104 51h124M118 91h96M132 131h68" stroke="var(--panel)" strokeWidth="2" opacity="0.55" />
        </g>
      )}
      {variant === 2 && (
        <g fill="none" stroke={line} strokeWidth="1.6">
          <path d="M-10 138C40 78 80 168 130 108s80-52 100 4 70 24 100-24" opacity="0.7" />
          <path d="M-10 158C40 98 80 188 130 128s80-52 100 4 70 24 100-24" opacity="0.45" />
          <path d="M-10 118C40 58 80 148 130 88s80-52 100 4 70 24 100-24" opacity="0.45" />
          <circle cx="130" cy="108" r="7" fill={accent} stroke="none" />
          <circle cx="230" cy="112" r="5" fill={accent} stroke="none" />
        </g>
      )}
      {variant === 3 && (
        <g>
          {[0, 1, 2, 3, 4].map((row) =>
            [0, 1, 2, 3, 4, 5, 6].map((col) => {
              const on = (row * 7 + col + variant) % 5 === 0;
              return (
                <circle
                  key={`${row}-${col}`}
                  cx={42 + col * 39}
                  cy={38 + row * 31}
                  r={on ? 7 : 4}
                  fill={on ? accent : line}
                  opacity={on ? 0.95 : 0.42}
                />
              );
            }),
          )}
          <rect x="128" y="69" width="78" height="62" rx="12" fill={accent} opacity="0.16" />
        </g>
      )}
    </svg>
  );
}
