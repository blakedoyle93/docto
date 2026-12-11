// Review R4 (docs/research/2026-12-11-iterative-review/review-R4.md), lane r4-reading: one test per item.
import { describe, it, expect } from "vitest";
import { readFileSync, mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderDoc } from "../src/render.js";
import { parseDoc } from "../src/parse.js";

const example = (name: string) => {
  const res = parseDoc(readFileSync(`examples/${name}.md`, "utf8"), `${name}.md`);
  if (res.errors.length) throw new Error(res.errors.map((e) => e.message).join("; "));
  return res.doc;
};
const AUTHOR = { token: "t".repeat(32), base: "b" };
const css = (html: string) => [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");

describe("R4-11: a labelled record's label row is the toggle, with the shared chevron", () => {
  for (const mode of ["reader", "author"] as const) {
    it(`no bare plus or minus glyph on a record row (${mode})`, () => {
      const s = css(mode === "author" ? renderDoc(example("doctopus-research"), AUTHOR) : renderDoc(example("doctopus-research")));
      expect(s).not.toMatch(/\.rec\[open\]>summary::after\{content:"\\2212"\}/);
      expect(s).not.toMatch(/\.rec>summary::after\{content:"\+"/);
      // The row's one cue is the shared chevron: two borders, right when shut, down when open.
      expect(s).toMatch(/\.rec>summary::after,[^{]*>\.rtitle::after\{content:"";[^}]*border-width:0 1\.5px 1\.5px 0;[^}]*transform:rotate\(-45deg\)/);
      expect(s).toContain(".rec>summary::after{order:2;margin:0 2px}");
      expect(s).toContain(".rec[open]>summary::after,.rec[open]>summary:not(:has(>.slug))>.rtitle::after{transform:rotate(45deg)}");
      // The open labelled row is a 44px target without moving the text.
      expect(s).toContain('.rec:not(.q):not([data-dstate="superseded"])[open]>summary{padding-top:20px;padding-bottom:var(--s1);margin-top:-20px;margin-bottom:0}');
      // At 1440 it is not drawn at rest (P7).
      expect(s).toContain("@media (min-width:1000px) and (hover:hover){.rec:not(:hover):not(:focus-within)>summary::after,.rec:not(:hover):not(:focus-within)>summary>.rtitle::after{visibility:hidden}}");
    });
  }
});

describe("R4-12: one row per drawing, Play on the Steps · N row", () => {
  it("Play sits at the right end of the Steps row, as a pressable control", async () => {
    const { PLAYBACK_CSS } = await import("../src/playback.js");
    expect(PLAYBACK_CSS).toContain(".pb-list>.pb-head{position:absolute;top:0;right:0;z-index:1;padding:0}");
    expect(PLAYBACK_CSS).toMatch(/\.pb-list>\.pb-head>\.pb-play::before\{content:""/);
  });
  it("Play and a step row drive one step function (go)", async () => {
    const { PLAYBACK_SCRIPT } = await import("../src/playback.js");
    expect(PLAYBACK_SCRIPT).toContain('if(t.closest(".pb-play")){toggle();return;}');
    const toggle = PLAYBACK_SCRIPT.slice(PLAYBACK_SCRIPT.indexOf("const toggle=()=>{"), PLAYBACK_SCRIPT.indexOf("draw();\n", PLAYBACK_SCRIPT.indexOf("const toggle=()=>{")));
    expect(toggle).toContain("go(i+1)");
    expect(PLAYBACK_SCRIPT).toContain("go(k===i&&e.detail>0?-1:k)");
  });
  it("Play opens a shut list when no drawing shows", async () => {
    const { PLAYBACK_SCRIPT } = await import("../src/playback.js");
    expect(PLAYBACK_SCRIPT).toMatch(/fold&&!fold\.open&&!fl\.getClientRects\(\)\.length\)fold\.open=true/);
  });
});

describe("Sequence step lists fold to Steps · N like flows and mocks", () => {
  it("the list is a Steps · N fold at every width, open by default only where it is the one view", async () => {
    const { SEQ_CSS, SEQ_SCRIPT } = await import("../src/sequence-view.js");
    const html = renderDoc(example("doctopus-research"));
    const seq = html.slice(html.indexOf('class="seqrec"'), html.indexOf("</figure>", html.indexOf('class="seqrec"')));
    expect(seq).toMatch(/<details class="pb-fold"><summary>Steps · \d+<\/summary>/);
    // Under 480px the drawing is hidden, but the Steps row stays (no hidden summary, no forced-open content).
    expect(SEQ_CSS).not.toMatch(/\.pb-fold>summary\{display:none\}/);
    expect(SEQ_CSS).not.toMatch(/data-narrow-list\] \.pb-fold::details-content/);
    expect(SEQ_SCRIPT).toContain('if(matchMedia("(max-width:479px)").matches){const f=fig.querySelector(".pb-fold");if(f)f.open=true;}');
    // Open in print and with script off (the shared fold rule).
    const { PLAYBACK_CSS } = await import("../src/playback.js");
    expect(PLAYBACK_CSS).toContain("@media print,(scripting:none){.pb-fold::details-content{content-visibility:visible!important;display:block!important;height:auto!important}");
  });
});

describe("Tracking leftovers (DESIGN.md: no tracking on labels and controls)", () => {
  it(".btn, .lib-back and .tl-date carry no letter-spacing; the date keeps tabular figures", async () => {
    const src = readFileSync("src/render.ts", "utf8") + readFileSync("src/timeline-view.ts", "utf8");
    for (const sel of [".btn", ".lib-back", ".tl-date"]) {
      const rules = [...src.matchAll(new RegExp(`(?:^|[\\n\`}])${sel.replace(".", "\\.")}\\{([^}]*)\\}`, "g"))].map((m) => m[1]);
      expect(rules.length, sel).toBeGreaterThan(0);
      for (const r of rules) expect(r, sel).not.toMatch(/letter-spacing:\.0\d/);
    }
    expect(src).toMatch(/\.tl-date\{[^}]*font-variant-numeric:tabular-nums/);
  });
});

describe("One selection row for reader and author", () => {
  it("both pages show Simpler, More detail, Comment; a reader's one-click asks need a server", async () => {
    const { askHtml } = await import("../src/ask-client.js");
    const slots = (h: string) => [...h.matchAll(/<button type="button" data-slot="([^"]+)"([^>]*)>/g)].map((m) => ({ id: m[1], srv: /data-srv="1"/.test(m[2]) }));
    const reader = slots(askHtml(false)), author = slots(askHtml(true));
    expect(reader.map((s) => s.id)).toEqual(["simpler", "more-detail", "comment"]);
    expect(author.map((s) => s.id)).toEqual(reader.map((s) => s.id));
    // A static shared page (no server) still shows Comment only: the one-click asks are server-gated for a reader.
    expect(reader.filter((s) => s.srv).map((s) => s.id)).toEqual(["simpler", "more-detail"]);
    expect(author.some((s) => s.srv)).toBe(false);
  });
});

describe("reviews import: an empty recordHash is unversioned", () => {
  it("imports without --force and is not counted as written on an earlier version", async () => {
    const { planImport } = await import("../src/reviews-import.js");
    const dir = mkdtempSync(join(tmpdir(), "r4-reading-"));
    const file = join(dir, "doctopus-research.md");
    copyFileSync("examples/doctopus-research.md", file);
    const doc = example("doctopus-research");
    const rid = doc.records.find((r) => r.type === "decision")!.id;
    const reply = (text: string, recordHash: string) => ({ kind: "comment", reader: "Sam", created: "2026-12-10T09:00:00Z", text, anchor: { recordId: rid, scope: "record", quote: "", prefix: "", suffix: "", recordHash } });
    const data = { format: "docto-reviews", version: 1, doc: "doctopus-research.md", reviews: [reply("Looks right (Slack reply: https://x.slack.com/p1)", "")] };
    const plan = planImport(doc, file, data, { from: "stdin" });
    expect(plan.ok).toBe(true);
    if (plan.ok) { expect(plan.fresh.length).toBe(1); expect(plan.stale).toBe(0); }
    // A real hash from an older version is still stale, and alone it still needs --force.
    const old = planImport(doc, file, { ...data, reviews: [reply("Old words", "deadbeef")] }, { from: "stdin" });
    expect(old.ok).toBe(false);
    // The Gather replies step files without --force.
    const skill = readFileSync("skills/doctopus/SKILL.md", "utf8");
    const gather = skill.slice(skill.indexOf("**Gather replies.**"), skill.indexOf("\n", skill.indexOf("**Gather replies.**")));
    expect(gather).toContain("docto reviews import <doc.md> --stdin");
    expect(gather).not.toContain("--force");
  });
});

describe("docs/guide/mcp.md lists every MCP tool", () => {
  it("the Tools line names each registered tool, say included", () => {
    const tools = [...readFileSync("src/mcp.ts", "utf8").matchAll(/registerTool\("([a-z_]+)"/g)].map((m) => m[1]);
    const line = readFileSync("docs/guide/mcp.md", "utf8").split("\n").find((l) => l.startsWith("Tools:"))!;
    const listed = line.slice(0, line.indexOf(".")).match(/`([a-z_]+)`/g)!.map((s) => s.slice(1, -1));
    expect(listed).toContain("say");
    expect([...listed].sort()).toEqual([...tools].sort());
  });
});
