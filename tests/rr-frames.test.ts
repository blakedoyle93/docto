// Reader Record P2: frames across the whole recording, ~3-minute windows, and per-window progress.
import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { frameTimes, walkPrompt, windows, type Frame, type Segment } from "../src/transcribe.js";
import { partStep, partText, walkParts } from "../src/runner.js";
import { agentScript } from "../src/agent-client.js";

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

describe("windows: about 3 minutes each, cut on a segment boundary", () => {
  const frames = (secs: number[]): Frame[] => secs.map((s) => ({ sec: s, path: `/r/frames/f-${s}.jpg` }));

  it("a recording under 4 minutes is one window with everything in it", () => {
    const segs = speech(230, 6);
    const w = windows(segs, frames([0, 100, 200]), 230_000);
    expect(w).toHaveLength(1);
    expect(w[0]!.segments).toHaveLength(segs.length);
    expect(w[0]!.frames).toHaveLength(3);
    expect(w[0]!.startMs).toBe(0);
  });

  it("15 minutes of speech is 5 windows, each starting on a segment start, about 3 minutes long", () => {
    const segs = speech(900, 7);
    const w = windows(segs, frames(frameTimes(segs, 900_000)), 900_000);
    expect(w).toHaveLength(5);
    const starts = new Set(segs.map((s) => s.startMs));
    for (const x of w) {
      expect(starts.has(x.startMs)).toBe(true);
      expect(x.endMs - x.startMs).toBeGreaterThanOrEqual(150_000);
      expect(x.endMs - x.startMs).toBeLessThanOrEqual(240_000);
      expect(x.frames.length).toBeGreaterThan(0);
      expect(x.segments.every((s) => s.startMs >= x.startMs && s.startMs < x.endMs)).toBe(true);
      expect(x.frames.every((f) => f.sec * 1000 >= x.startMs && f.sec * 1000 < x.endMs)).toBe(true);
    }
    expect(w.flatMap((x) => x.segments)).toEqual(segs);
    expect(w[w.length - 1]!.endMs).toBe(900_000);
    for (let i = 1; i < w.length; i++) expect(w[i]!.startMs).toBe(w[i - 1]!.endMs);
  });

  it("a short tail joins the window before it", () => {
    const w = windows(speech(400, 10), [], 400_000);
    expect(w.map((x) => [x.startMs, x.endMs])).toEqual([[0, 180_000], [180_000, 400_000]]);
  });

  it("no speech: windows on the clock", () => {
    const w = windows([], frames([0, 200, 400, 600]), 600_000);
    expect(w.map((x) => x.startMs)).toEqual([0, 180_000, 360_000]);
    expect(w.flatMap((x) => x.frames.map((f) => f.sec))).toEqual([0, 200, 400, 600]);
  });
});

describe("walkPrompt marks the windows", () => {
  const dirWith = (lines: object[]): string => {
    const d = mkdtempSync(join(tmpdir(), "rr-frames-"));
    writeFileSync(join(d, "events.jsonl"), lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
    return d;
  };

  it("a short recording's prompt is unchanged: no parts, frames at the end", () => {
    const dir = dirWith([{ t: 0, kind: "start", viewport: { w: 1440, h: 900 } }, { t: 1000, kind: "move", x: 1, y: 1, recordId: "r1" }]);
    const p = walkPrompt({ doc: "d.md", id: "wt-1", durationMs: 60_000, dir, segments: speech(60, 10), frames: [{ sec: 0, path: "/x/f-0.jpg" }], canReadFrames: true });
    expect(p).not.toMatch(/Part \d/);
    expect(p).toContain("0:00 words at 0 [pointer over r1]");
    expect(p.trimEnd().split("\n").slice(-2)).toEqual(["Frames of the page at those moments (Read each image file to see it):", "0:00 /x/f-0.jpg"]);
  });

  it("a 15 minute recording's prompt has parts in order, each with its pointer slice and its frames", () => {
    const dir = dirWith([{ t: 0, kind: "start", viewport: { w: 1440, h: 900 } }, { t: 200_000, kind: "move", x: 1, y: 1, recordId: "late-rec" }, { t: 700_000, kind: "select", quote: "the hold rule", recordId: "r9" }]);
    const segs = speech(900, 7);
    const fr = frameTimes(segs, 900_000).map((s) => ({ sec: s, path: `/x/f-${s}.jpg` }));
    const p = walkPrompt({ doc: "d.md", id: "wt-1", durationMs: 900_000, dir, segments: segs, frames: fr, canReadFrames: true });
    const heads = p.split("\n").filter((l) => /^Part \d of 5 /.test(l));
    expect(heads).toHaveLength(5);
    expect(heads[0]).toMatch(/^Part 1 of 5 \(0:00 to 3:\d\d\)$/);
    expect(heads[1]).toMatch(/pointer over late-rec/);
    expect(heads[3]).toMatch(/selected "the hold rule" in r9/);
    expect(p).toMatch(/in 5 parts/);
    const lastPart = p.slice(p.indexOf("Part 5 of 5"));
    expect(lastPart).toMatch(/Frames in part 5/);
    expect(lastPart).toMatch(/\/x\/f-8\d\d\.jpg/);
  });

  it("frames are left out of every part when they cannot be read", () => {
    const dir = dirWith([]);
    const segs = speech(900, 7);
    const p = walkPrompt({ doc: "d.md", id: "wt-1", durationMs: 900_000, dir, segments: segs, frames: [{ sec: 10, path: "/x/f-10.jpg" }], canReadFrames: false });
    expect(p).not.toMatch(/f-10\.jpg/);
  });
});

describe("progress: Listening, then Reading part k of n", () => {
  const segs = speech(900, 7);
  const fr = frameTimes(segs, 900_000).map((s) => ({ sec: s, path: `/x/frames/f-${s}.jpg` }));
  const parts = windows(segs, fr, 900_000);

  it("a frame Read moves the part on, never back; other Reads leave it", () => {
    const p = walkParts(parts);
    expect(p).not.toBeNull();
    expect(partText(p!)).toBe("part 1 of 5");
    const inPart = (k: number): Frame => parts[k - 1]!.frames[0]!;
    expect(partStep(p!, "Read", { file_path: inPart(3).path })).toBe(true);
    expect(partText(p!)).toBe("part 3 of 5");
    expect(partStep(p!, "Read", { file_path: inPart(2).path })).toBe(false);
    expect(partStep(p!, "Read", { file_path: "/x/notes.md" })).toBe(false);
    expect(partStep(p!, "Grep", { file_path: inPart(5).path })).toBe(false);
    expect(partText(p!)).toBe("part 3 of 5");
  });

  it("one part, or no frames to read, gives no part words", () => {
    expect(walkParts(windows(speech(60, 6), fr.slice(0, 3), 60_000))).toBeNull();
    expect(walkParts(windows(segs, [], 900_000))).toBeNull();
  });

  /** The page's pill, run from agentScript with the few globals it touches at load stubbed. */
  const pill = (lines: { stage: string; text: string }[]): string => {
    const stub: Record<string, unknown> = new Proxy({}, { get: () => () => null });
    const run = new Function("document", "window", "localStorage", "lsGet", "location", `${agentScript()}\nreturn {ag, agView};`);
    const { ag, agView } = run(stub, stub, stub, () => null, stub) as { ag: Record<string, unknown> & { lines: Map<string, unknown[]> }; agView: () => { text: string } | null };
    const now = Date.now();
    ag.lines.set("wt-20261211-abc", lines.map((l) => ({ ...l, at: new Date(now).toISOString(), arr: now, failed: false })));
    Object.assign(ag, { to: "wt-20261211-abc", stage: lines[lines.length - 1]!.stage, at: now, seen: now });
    return agView()?.text ?? "";
  };

  it("the pill says Listening while transcribing, then Reading part 2 of 4", () => {
    expect(pill([{ stage: "transcribing", text: "words" }])).toMatch(/^Listening/);
    expect(pill([{ stage: "transcribing", text: "words" }, { stage: "reading", text: "part 2 of 4" }])).toMatch(/^Reading part 2 of 4/);
  });

  it("a one-part recording's pill is unchanged", () => {
    expect(pill([{ stage: "transcribing", text: "words" }, { stage: "reading", text: "" }])).toMatch(/^Writing up what I noticed/);
    expect(pill([{ stage: "transcribing", text: "words" }, { stage: "reading", text: "the video" }])).toMatch(/^Writing up what I noticed/);
  });
});
