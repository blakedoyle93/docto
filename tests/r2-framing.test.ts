// Round 2, batches E+F (review-EF-critic.md build list): one test per item.
import { describe, it, expect, vi } from "vitest";
vi.setConfig({ testTimeout: 60_000 });
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { importDoc } from "../src/import-fs.js";
import { parseDoc } from "../src/parse.js";
import { foldPlan } from "../src/order.js";
import { renderDoc } from "../src/render.js";

const here = dirname(fileURLToPath(import.meta.url));
const NOW = new Date("2026-12-11T10:00:00Z");

describe("item 1: Notion blocks map to real records", () => {
  const out = join(mkdtempSync(join(tmpdir(), "docto-r2f-")), "seats.md");
  const res = importDoc({ from: join(here, "fixtures", "notion-export"), out, now: NOW });
  it("properties to the meta row, to-do to an action, callout to a toned note, toggle to a fold, failures to a Not brought in line, one import line", () => {
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const { doc, errors } = parseDoc(res.source, out);
    expect(errors).toEqual([]);
    const bodies = doc.records.map((r) => r.body.trim());
    expect(bodies.some((b) => b.startsWith("Created:"))).toBe(false);
    expect(doc.created).toBe("2026-12-01");
    expect(doc.status).toBe("researching");
    expect(doc.records.filter((r) => r.action?.state === "open").map((r) => r.body.trim())).toEqual(["Confirm the release job interval"]);
    expect(doc.records.filter((r) => r.type === "note" && r.tone === "info")).toHaveLength(1);
    // The toggle: one collapsed record, its line the label (the closed row), its text inside.
    const t = doc.records.filter((r) => r.label === "Why we think it is the timer");
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ visibility: "collapsed", body: "The release job reads `expires_at` in local time.\n\nIt should read UTC." });
    const plan = foldPlan(doc.records.filter((r) => r.section === t[0]!.section && r.visibility !== "hidden").map((r) => (r.id === t[0]!.id ? { ...r, status: "approved" as const } : r)));
    expect(plan.folded.has(t[0]!.id)).toBe(true);
    expect(bodies.filter((b) => b === "Missing" || b === "Remote diagram" || b.startsWith("Embedded:"))).toEqual([]);
    expect(bodies).toContain(`Not brought in: image "Remote diagram" (on the web; nothing is fetched). Paste it here to add it.`);
    expect(bodies).toContain(`Not brought in: image "Missing" (the file is not in the export). Paste it here to add it.`);
    const report = res.report;
    for (const w of ["became the doc's created day", "became the doc's status, researching", "became a collapsed record", "became a note with tone=info", "became an action", "action-no-owner", "Not brought in"]) expect(report).toContain(w);
    expect(report).not.toContain("Owners 99998888777766665555444433332222.csv: image \"nowhere.png\"");
    const html = renderDoc(doc);
    // R4-1 status slot: the import line is its own part, then the sources count beside it.
    expect(html).toMatch(/<span class="sl-p">Imported from Notion, 11 Dec 2026,<\/span> <span class="sl-p">\d+ statements without a source/);
  });
});

import { readFileSync } from "node:fs";
import { KIT_CSS, statusLineText } from "../src/po-kit-view.js";
const fixture = (f: string) => parseDoc(readFileSync(join(here, "fixtures", f), "utf8"), f).doc;
const textOf = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const recHtml = (html: string, id: string) => { const i = html.indexOf(`id="rec-${id}"`); return html.slice(i, html.indexOf("</details>", i)); };

describe("item 2: a PO kit record is its sentence, then one meta line", () => {
  it("sentence first, one 14px line with type, state, owner and due; Blocked bold ink with a hatch, no amber; 1 open requirement", () => {
    const doc = fixture("r2-pokit.md");
    const html = renderDoc(doc);
    const x1 = recHtml(html, "x1");
    expect(x1.indexOf('class="body"')).toBeLessThan(x1.indexOf('class="kit '));
    expect(textOf(x1.slice(x1.indexOf('<p class="kit '), x1.indexOf("</p>", x1.indexOf('<p class="kit '))))).toBe("Action · Blocked · Sam, support · due 14 Dec 2026");
    expect(textOf(recHtml(html, "q1")).endsWith("Requirement · Must · Open")).toBe(true);
    expect(textOf(recHtml(html, "s1")).endsWith("Assumption · Unchecked")).toBe(true);
    expect(html).not.toMatch(/kit-k|>Owner<|>Priority</);
    expect(KIT_CSS).toMatch(/\.kit-s-blocked \.kit-w,\.kit-s-broken \.kit-w\{color:var\(--ink\);font-weight:700\}/);
    expect(KIT_CSS).toMatch(/\.kit-s-blocked>i,\.kit-s-broken>i\{width:12px;height:12px/);
    expect(KIT_CSS).not.toMatch(/--warn|--amber/);
    expect(statusLineText(doc)).toContain("1 open requirement");
  });
});

describe("item 3: No source sits under the sentence at 14px", () => {
  it("every claim starts on its sentence; the flag follows the body in the source line, which is 14px graphite", () => {
    const out = join(mkdtempSync(join(tmpdir(), "docto-r2f-")), "seats.md");
    const res = importDoc({ from: join(here, "fixtures", "notion-export"), out, now: NOW });
    if (!res.ok) throw new Error(res.errors.join("; "));
    const html = renderDoc(parseDoc(res.source, out).doc);
    const recs = html.split('<details class="rec').slice(1).filter((r) => r.includes('class="nosrc"'));
    expect(recs.length).toBeGreaterThan(5);
    for (const r of recs) expect(r.indexOf('class="body"')).toBeLessThan(r.indexOf('class="nosrc"'));
    expect(html).toMatch(/\.src-line\{[^}]*color:var\(--graphite\);font:500 var\(--t2\)/);
    expect(html).toMatch(/--t2:14px/);
  });
});

import { GUIDE_CSS, guideScript } from "../src/guide-client.js";
describe("item 4: guided steps are calm", () => {
  it("meter words behind a closed disclosure, no kicker, no uppercase, tab tint + 3px rule, no solid tab, empty preview one sentence", () => {
    const js = guideScript();
    const gdCss = GUIDE_CSS.split("\n").filter((l) => l.startsWith(".gd"));
    expect(gdCss.filter((l) => /text-transform:uppercase|letter-spacing:\.0[4-9]/.test(l))).toEqual([]);
    expect(GUIDE_CSS).toContain('.gd-tabs button[aria-pressed="true"]{background:var(--brand-tint);box-shadow:inset 0 -3px 0 var(--brand);color:var(--ink)}');
    expect(js).not.toContain("gd-kick");
    expect(js).toMatch(/auEl\("details",\{\},auEl\("summary",\{\},auEl\("b",\{text:m\.done\+" of "\+m\.total\+" steps have a record"\}\)\)/);
    expect(js).toContain("Nothing to preview yet. Preview changes shows it here.");
    expect(GUIDE_CSS).toContain(".gd-prev{padding:0;border:0;background:none}");
  });
});

import { IMPACT_CSS } from "../src/intake-view.js";
describe("item 5: impact tiles", () => {
  it("ring at 2 of 5 reads 'Confidence 2 of 5' (calm rule, R3-E), unit on the baseline with no total, one tile per row under 700px, notes stay in their tile", () => {
    const doc = fixture("r2-problem.md");
    for (const html of [renderDoc(doc), renderDoc(doc, undefined, { simple: true, standalone: true } as never)]) {
      expect(html).toContain("Confidence 2 of 5");
      expect(html).not.toMatch(/ring-n[^>]*>\d\/5</);
      expect(html).toContain('<span class="tile-u tile-u-in">GBP</span>');
      expect(html).toContain('<span class="tile-u">orders in 8 weeks</span>');
    }
    expect(IMPACT_CSS).toContain("@media (max-width:699px){.tiles{grid-template-columns:minmax(0,1fr);");
    expect(IMPACT_CSS).not.toContain("repeat(2,minmax(0,1fr))");
    expect(IMPACT_CSS).toContain(".tiles>.rec .rail{min-width:0;max-width:100%}");
  });
});

import { FIGURE_CSS } from "../src/intake-view.js";
describe("item 6: figure in dark, pins on a phone, the year", () => {
  it("dims in dark and shows full on hover/focus; a 16px pin with a 44px hit area under 700px; 'captured 9 Dec 2026'; stale state unchanged", () => {
    expect(FIGURE_CSS).toContain('[data-theme="dark"] .fig-img img{filter:brightness(.85)}');
    expect(FIGURE_CSS).toContain(".fig-img:hover img,.fig-img:focus-within img{filter:none}");
    expect(FIGURE_CSS).toContain("@media (max-width:699px){.hs{width:16px;height:16px;border-width:1.5px;font-size:10px}.hs::before,.hs-dn::before{inset:-14px}}");
    expect(FIGURE_CSS).toContain(".fig-src.fig-old{color:var(--warn)}");
    const html = renderDoc(parseDoc(readFileSync(join(here, "..", "examples", "refs-demo", "checkout.md"), "utf8"), "checkout.md").doc);
    expect(html).toContain("Figma frame, captured 9 Dec 2026");
  });
});

import { INTAKE_CSS, OPTIONS_CSS } from "../src/intake-view.js";
describe("item 7: labels in sentence case; open questions are a ring", () => {
  it("no uppercase or tracking on the follow-up label, option heads, option chip, phone cell labels; a 10px ring, not a 16px box", () => {
    const rules = [...INTAKE_CSS.split("\n"), ...OPTIONS_CSS.split("\n")].filter((l) => /pq-ask-h|\.opts thead th|\.opt-chip\{|td\[data-h\]::before/.test(l));
    expect(rules).toHaveLength(4);
    for (const l of rules) expect(l).not.toMatch(/uppercase|letter-spacing/);
    expect(INTAKE_CSS).toContain(".pq-box{width:10px;height:10px;");
    expect(INTAKE_CSS).toMatch(/\.pq-box\{[^}]*border-radius:50%/);
    expect(renderDoc(fixture("r2-problem.md"))).toContain('Follow-up questions <span class="pq-n">· 3 open</span>');
  });
});

import { wordCut } from "../src/graph-view.js";
describe("item 8: answer rail notes say the relation and cut on a word", () => {
  it("'Answers:' on the answer, 'Answered by:' on what it cites, titles cut at a word with the whole title on hover", () => {
    const html = renderDoc(fixture("r2-pokit.md"));
    const notes = [...html.matchAll(/<div class="rel">(.*?)<\/div>/g)].map((m) => textOf(m[1]!));
    expect(notes).toContain("Answered by: Yes: keep the seat held until the bank…");
    expect(notes).toContain("Answers: Buyers lose their seat when the bank takes…");
    expect(html).toContain('title="Yes: keep the seat held until the bank answers or 20 minutes pass."');
    for (const n of notes) expect(n).toMatch(/(^|\s)\S+…$|[^…]$/);
    expect(wordCut("Yes: keep the seat held until the bank answers", 20)).toBe("Yes: keep the seat…");
    expect(wordCut("short", 20)).toBe("short");
  });
});
