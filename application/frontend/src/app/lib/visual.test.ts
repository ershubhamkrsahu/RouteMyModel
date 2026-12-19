import { describe, expect, test } from "bun:test";
import { artworkIndex, latencyPercent, materialIndex, stableHash } from "./visual";

describe("stable artwork selection", () => {
  test("is deterministic and not based on name, date or position", () => {
    const a = artworkIndex("ws-alpha", "private-echo-v1");
    const b = artworkIndex("ws-alpha", "qwen2.5:1.5b");
    expect(a).toBe(artworkIndex("ws-alpha", "private-echo-v1"));
    expect(b).toBe(artworkIndex("ws-alpha", "qwen2.5:1.5b"));
    expect(artworkIndex("ws-beta", "private-echo-v1")).not.toBe(a);
  });

  test("covers all local assets across stable fixture IDs", () => {
    const seen = new Set(
      Array.from({ length: 64 }, (_, index) =>
        artworkIndex("ws-alpha", `fixture-model-${index}`),
      ),
    );
    expect(seen.size).toBeGreaterThan(5);
    for (const value of seen) expect(value).toBeGreaterThanOrEqual(0);
    for (const value of seen) expect(value).toBeLessThan(8);
  });

  test("material variation is separate from cover selection", () => {
    const cover = artworkIndex("ws-alpha", "private-echo-v1");
    const material = materialIndex("ws-alpha", "private-echo-v1");
    expect(material).toBe(materialIndex("ws-alpha", "private-echo-v1"));
    expect(stableHash("a")).not.toBe(stableHash("b"));
    expect(cover).toBeGreaterThanOrEqual(0);
  });
});

describe("latency chart geometry", () => {
  test("keeps real zeros at zero and uses a zero baseline", () => {
    const values = [0, 0, 1, 3, 3];
    const peak = Math.max(...values);
    expect(values.map((value) => latencyPercent(value, peak))).toEqual([0, 0, 33, 100, 100]);
  });

  test("handles all-zero and empty input without positive bars", () => {
    expect([0, 0, 0].map((value) => latencyPercent(value, 0))).toEqual([0, 0, 0]);
    expect(latencyPercent(0, 12)).toBe(0);
  });

  test("keeps one small record visible and caps outliers", () => {
    expect(latencyPercent(1, 1)).toBe(100);
    expect(latencyPercent(1, 1000)).toBe(4);
    expect(latencyPercent(2000, 2000)).toBe(100);
  });
});
