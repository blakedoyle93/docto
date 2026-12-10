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
    expect(html).toMatch(/Imported from Notion, 11 Dec 2026 ·<\/span> <span class="sl-p">\d+ statements without a source/);
  });
});
