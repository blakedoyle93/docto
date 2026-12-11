// Reader Record P2: frames across the whole recording, ~3-minute windows, and per-window progress.
import { describe, expect, it } from "vitest";
import { frameTimes, type Segment } from "../src/transcribe.js";

/** Continuous speech: one segment every `every` seconds for `durS` seconds. */
const speech = (durS: number, every: number): Segment[] => {
  const out: Segment[] = [];
  for (let s = 0; s < durS; s += every) out.push({ startMs: s * 1000, endMs: Math.min(durS, s + every) * 1000, text: `words at ${s}` });
  return out;
};

describe("frameTimes samples the whole recording", () => {
  it("15 min of continuous speech gets frames through the last minutes, at most 30, at least 5 s apart", () => {
    const t = frameTimes(speech(900, 6), 900_000);
    expect(t.length).toBeLessThanOrEqual(30);
    expect(t.length).toBeGreaterThanOrEqual(25);
    expect(Math.max(...t)).toBeGreaterThanOrEqual(840);
    for (let i = 1; i < t.length; i++) expect((t[i] as number) - (t[i - 1] as number)).toBeGreaterThanOrEqual(5);
    expect(t.every((s) => s >= 0 && s < 900)).toBe(true);
  });

  it("prefers segment starts: every frame in continuous speech sits on a segment start", () => {
    const segs = speech(900, 7);
    const starts = new Set(segs.map((s) => s.startMs / 1000));
    expect(frameTimes(segs, 900_000).every((s) => starts.has(s))).toBe(true);
  });

  it("each sixth of a long recording has a frame (evenly spread)", () => {
    const t = frameTimes(speech(900, 6), 900_000);
    for (let k = 0; k < 6; k++) expect(t.some((s) => s >= k * 150 && s < (k + 1) * 150)).toBe(true);
  });

  it("a long silence in a long recording still gets pictures", () => {
    const segs = [...speech(120, 4), ...speech(120, 4).map((s) => ({ ...s, startMs: s.startMs + 780_000, endMs: s.endMs + 780_000 }))];
    const t = frameTimes(segs, 900_000);
    expect(t.some((s) => s > 300 && s < 600)).toBe(true);
    expect(t.length).toBeLessThanOrEqual(30);
  });

  it("a short recording keeps its old frames: each segment start, 5 s apart", () => {
    const segs: Segment[] = [0, 2, 6, 9, 15, 30].map((s) => ({ startMs: s * 1000, endMs: (s + 2) * 1000, text: "x" }));
    expect(frameTimes(segs, 40_000)).toEqual([0, 6, 15, 30]);
  });

  it("no speech: an even grid, unchanged", () => {
    expect(frameTimes([], 20_000)).toEqual([0, 5, 10, 15]);
    expect(frameTimes([], 900_000)).toHaveLength(30);
  });
});
