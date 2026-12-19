/** Deterministic helpers shared by the catalog artwork and the latency chart. */

export function stableHash(seed: string): number {
  let value = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    value ^= seed.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

/** Stable, order-independent cover choice from immutable workspace/model IDs. */
export function artworkIndex(
  workspaceId: string,
  modelId: string,
  count = 8,
): number {
  if (!count) return 0;
  return stableHash(`${workspaceId}:${modelId}`) % count;
}

/** Separate stable material variation so two models on one cover still differ. */
export function materialIndex(
  workspaceId: string,
  modelId: string,
  count = 4,
): number {
  if (!count) return 0;
  return (stableHash(`material:${workspaceId}:${modelId}`) >>> 8) % count;
}

/**
 * Latency bar height as a percentage of the plot. A real zero is always zero;
 * a nonzero outlier is capped at 100 so a single outlier cannot erase others.
 */
export function latencyPercent(value: number, peak: number): number {
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(peak) || peak <= 0) {
    return 0;
  }
  return Math.max(4, Math.min(100, Math.round((value / peak) * 100)));
}
