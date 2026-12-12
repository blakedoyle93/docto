import { describe, it, expect } from "vitest";
import { vi } from "vitest";

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { formatError } from "../src/records.js";
import { decisionModel, decisionTitle } from "../src/decisions.js";
import { renderDoc, renderLens } from "../src/render.js";
import { lintDoc } from "../src/lint.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const doc = (fm: string, body: string) => {
  const p = parseDoc(`---\ntitle: T\n${fm}sections:\n  - id: s\n    title: Sec\n---\n${body}`, "a.md");
  if (p.errors.length) throw new Error(p.errors.map(formatError).join("\n"));
  return p.doc;
};
const BODY = `
:::claim{id=c1 section=s audience=po,eng}
Ten minutes is enough.
:::

:::decision{id=d-a section=s audience=eng date=2026-12-03 decided_by="Mara Okafor" source=meeting}
Hold for ten minutes with the flag hold_renew_on.
:::

:::evidence{id=e-a section=s for=d-a src="options table"}
Smallest change.
:::

:::decision{id=d-b section=s date=2026-12-05 decided_by="Priya Rao" source=slack url="https://acme.slack.com/archives/C1/p2?x=1&y=2" supersedes=d-a}
Hold for fifteen, see [the claim](#c1) <img src=x onerror=alert(1)>.
:::

:::decision{id=d-c section=s date=2026-12-06 source=verbal state=rejected}
Capture later.
:::

:::decision[No date yet]{id=d-d section=s}
Undated.
:::
`;
const SHARED = "shared: 2026-12-04\nstatus: decided\n";
const section = (html: string, id: string) => {
  const m = new RegExp(`<section class="[^"]*" id="${id}"[\\s\\S]*?</section>`).exec(html);
  return m ? m[0] : "";
};

describe("decisionTitle", () => {
  it("reads as plain words: links become their text, identifiers keep their underscores", () => {
    const d = doc("", BODY);
    expect(decisionTitle(d.records.find((r) => r.id === "d-a")!)).toBe("Hold for ten minutes with the flag hold_renew_on.");
    expect(decisionTitle(d.records.find((r) => r.id === "d-b")!)).toBe("Hold for fifteen, see the claim <img src=x onerror=alert(1)>.");
    expect(decisionTitle(d.records.find((r) => r.id === "d-d")!)).toBe("No date yet");
  });
});

describe("the strip under the title", () => {
  it("counts decisions since the doc was shared and says how many change it", () => {
    const html = renderDoc(doc(SHARED, BODY));
    expect(html).toMatch(/<a class="dstrip" id="dstrip" href="#trail" data-goto="trail" title="[^"]*">/);
    expect(html).toMatch(/<span class="ds-t">2 decisions since, <b>1 of them changes this doc<\/b><\/span>/);
    expect(html).toContain("2 decisions since this doc. Latest 6 Dec. 1 of them changes what the doc says.");
    expect(html).toMatch(/class="doc-status ds-decided"/);
    expect(html).toContain("Shared 4 Dec 2026");
  });
  it("is singular for one, and absent when nothing was decided since", () => {
    expect(renderDoc(doc("shared: 2026-12-06\n", BODY))).toMatch(/<span class="ds-t">1 decision since<\/span>/);
    const none = renderDoc(doc("shared: 2026-12-31\n", BODY));
    expect(none).not.toContain('class="dstrip"');
    // r1 item 2: nothing dated after the doc, so a reader gets no trail.
    expect(none).not.toContain('id="trail"');
  });
  it("without shared: or created: there is a trail but no 'since this doc' wording, strip or Changed chip", () => {
    const html = renderDoc(doc("", BODY));
    expect(html).toMatch(/<h2 id="trail-h">Decision trail<\/h2>/);
    // The page's own markup: from <body to its first script (the head's theme script comes before it).
    const body = html.slice(html.indexOf("<body"), html.indexOf("<script", html.indexOf("<body")));
    expect(body.length).toBeGreaterThan(1000);
    expect(body).not.toMatch(/since this doc|class="dstrip"|id="dstrip"|class="chg"|tr-base/i);
    // The Why view is still in the page (its address is #view=why); the bar's button left with the one-view cleanup (f72620a).
    expect(body).toContain('id="why"');
    expect(body).not.toContain('id="why-btn"');
    expect(section(html, "trail").match(/<li class="tr /g)).toHaveLength(3);
    expect(html).toMatch(/data-state="superseded"/);
  });
  it("a decision dated on the shared day counts, sits below the Doc shared marker and marks what it replaces", () => {
    const d = doc("shared: 2026-12-05\n", BODY);
    const html = renderDoc(d);
    expect(html).toMatch(/<span class="ds-t">2 decisions since/);
    const trail = section(html, "trail");
    const order = [...trail.matchAll(/<li class="tr[^"]*"(?: id="trail:([\w-]+)")?/g)].map((m) => m[1] ?? "BASE");
    expect(order).toEqual(["d-a", "BASE", "d-b", "d-c"]);
    expect(trail).toMatch(/<li class="tr tr-since" id="trail:d-b"/);
    expect(/id="rec-d-a"[\s\S]*?<\/summary>/.exec(renderLens(d, "eng"))![0]).toContain('<span class="sup-w">Superseded 5 Dec</span>');
    // On the created day a decision belongs to the doc: above the marker, not counted.
    const c = section(renderDoc(doc("created: 2026-12-05\n", BODY)), "trail");
    expect([...c.matchAll(/<li class="tr[^"]*"(?: id="trail:([\w-]+)")?/g)].map((m) => m[1] ?? "BASE")).toEqual(["d-a", "d-b", "BASE", "d-c"]);
  });
  it("a doc with no decisions has no strip, trail, why view or why button", () => {
    const html = renderDoc(doc("", `\n:::claim{id=c1 section=s}\nx\n:::\n`));
    for (const s of ['id="trail"', 'id="why"', 'id="why-btn"', 'id="dstrip"']) expect(html, s).not.toContain(s);
  });
});

describe("the dated trail", () => {
  const html = renderDoc(doc(SHARED, BODY));
  const trail = section(html, "trail");
  it("is rendered once, after the doc, oldest first with a marker where the doc was shared", () => {
    expect(html.match(/id="trail"/g)).toHaveLength(1);
    expect(html.indexOf('id="trail"')).toBeGreaterThan(html.indexOf("</main>"));
    expect(html).not.toContain('<template id="lens-');
    const order = [...trail.matchAll(/<li class="tr[^"]*"(?: id="trail:([\w-]+)")?/g)].map((m) => m[1] ?? "BASE");
    expect(order).toEqual(["d-a", "BASE", "d-b", "d-c"]);
    expect(trail).toContain("Doc shared");
    expect(trail).toMatch(/<h2 id="trail-h">Decisions since this doc<\/h2>/);
  });
  it("shows date, who, source chip and state on each row", () => {
    const row = /<li class="tr tr-since" id="trail:d-b"[\s\S]*?<\/li>/.exec(trail)![0];
    expect(row).toContain('<time datetime="2026-12-05"><span class="tr-d">5 Dec</span>');
    expect(row).toMatch(/<span class="tr-who">Priya Rao<\/span>/);
    // r1 item 6: the link in words ("Slack thread"), the full URL in href and title, no raw URL as text.
    expect(row).toMatch(/<a class="src-chip src-slack" href="https:\/\/acme\.slack\.com\/archives\/C1\/p2\?x=1&amp;y=2" title="https:\/\/acme\.slack\.com\/archives\/C1\/p2\?x=1&amp;y=2" target="_blank" rel="noopener noreferrer"><svg[\s\S]*?<span class="src-k">Slack thread<\/span><\/a>/);
    // r1 item 1: a state word only when Superseded or Rejected.
    expect(row).not.toContain('dstate-made');
    // What it replaces is said once, on the replaced row (its arrow points here); this row only carries the marks.
    expect(row).toMatch(/data-state="made" data-replaces data-changes>/);
    expect(row).not.toContain("tr-was");
    expect(row).toContain('<span class="tr-chg">Changes this doc</span>');
    expect(trail).toMatch(/<span class="src-chip src-meeting"><svg[\s\S]*?<span class="src-k">Meeting<\/span><\/span>/);
    expect(trail).toContain('<span class="dstate dstate-rejected">Rejected</span>');
    expect(trail).not.toContain("1 evidence");
  });
  it("strikes a superseded decision through with an arrow to its replacement", () => {
    const row = /<li class="tr tr-before" id="trail:d-a"[\s\S]*?<\/li>/.exec(trail)![0];
    expect(row).toContain('data-state="superseded"');
    expect(row).toMatch(/<p class="tr-t tr-sup"><a class="tr-t-a tr-auto" href="#rec-d-a" data-jump="d-a"><s>Hold for ten minutes with the flag hold_renew_on\.<\/s><\/a><span class="sup-w">Superseded 5 Dec<\/span><span class="sup-to"><span class="tr-arr" aria-hidden="true">→<\/span><span class="vh">replaced by <\/span><a href="#trail:d-b" data-goto="trail:d-b">/);
    // One state word, with its date, beside the title; no second chip on the meta line.
    expect(row).not.toContain("dstate-superseded");
  });
  it("escapes text typed into a decision and lists undated ones apart", () => {
    expect(trail).not.toContain("<img");
    expect(trail).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(trail).toMatch(/<p>1 more decision has no date, so it is not on the trail\.<\/p><details class="tu"><summary>Show the 1 undated<\/summary><ul><li><a href="#rec-d-d" data-jump="d-d">No date yet<\/a><\/li><\/ul><\/details>/);
    expect(html).not.toMatch(/<img src=x/);
  });
  it("carries a decision written for one audience, and so does the one view", () => {
    expect(trail).toContain('id="trail:d-a"');
    expect(renderDoc(doc(SHARED, BODY))).toContain('id="rec-d-a"');
  });
});

describe("chips on records", () => {
  const d = doc(SHARED, BODY);
  const eng = renderLens(d, "eng");
  it("puts Changed <date> on the claim a later decision links; the decision it supersedes says Superseded <date>", () => {
    const chip = '<a class="chg" href="#trail:d-b" data-goto="trail:d-b" title="A later decision changed this. Open it on the trail.">Changed 5 Dec</a>';
    // r1 item 5: a claim's Changed link is on its source line, under the text. A replaced decision says it once, in its
    // label row: "Superseded 5 Dec" and an arrow to what replaced it, not a Changed chip as well.
    expect(/id="rec-c1"[\s\S]*?<\/summary>/.exec(eng)![0]).not.toContain('class="chg"');
    expect(/id="rec-c1"[\s\S]*?class="src-line[\s\S]*?<\/div>/.exec(eng)![0]).toContain(chip);
    const sum = /id="rec-d-a"[\s\S]*?<\/summary>/.exec(eng)![0];
    expect(sum).not.toContain('class="chg"');
    expect(sum).toMatch(/<span class="sup-w">Superseded 5 Dec<\/span><span class="sup-to"><span class="tr-arr" aria-hidden="true">→<\/span><span class="vh">replaced by <\/span><a href="#trail:d-b" data-goto="trail:d-b">/);
    expect(/id="rec-d-b"[\s\S]*?<\/summary>/.exec(eng)![0]).not.toContain('class="chg"');
    expect(/id="rec-c1"[\s\S]*?class="src-line[\s\S]*?<\/div>/.exec(renderLens(d, "po"))![0]).toContain(chip);
  });
  it("gives no chip when the deciding decision was rejected or is not since the doc", () => {
    const rej = renderLens(doc(SHARED, BODY.replace("supersedes=d-a}", "supersedes=d-a state=rejected}")), "eng");
    expect(rej).not.toContain('class="chg"');
    expect(renderLens(doc("shared: 2026-12-31\n", BODY), "eng")).not.toContain('class="chg"');
  });
  it("marks the superseded record and shows a meta row with who, when and where", () => {
    expect(eng).toMatch(/id="rec-d-a"[^>]*data-dstate="superseded"/);
    // r1 item 3: the statement first, then one meta line under it; the name alone, no verb.
    const rec = /id="rec-d-a"[\s\S]*?<\/div><\/div>/.exec(eng)![0];
    // What replaced it is in the label row (the arrow), so the meta line does not say it again.
    expect(rec).not.toContain("dec-rel");
    expect(rec).toMatch(/<span class="sup-to">[\s\S]*?<a href="#trail:d-b" data-goto="trail:d-b">/);
    expect(rec).toContain('<time datetime="2026-12-03">3 Dec 2026</time>');
    expect(rec).toContain('<span class="tr-who">Mara Okafor</span>');
    expect(eng).toMatch(/id="rec-d-b"[^>]*data-dstate="made"/);
  });
  it("nests a decision's evidence under it", () => {
    // Changed with the calm reader: the group is the "Sources for this claim" region that a chip controls.
    expect(eng).toMatch(/id="rec-d-a"[\s\S]*?<div class="evidence" id="ev-d-a" role="group" aria-label="Sources for this claim"><details class="rec record type-evidence[ q]*" id="rec-e-a"/);
  });
});

describe("Why we chose this", () => {
  const html = renderDoc(doc(SHARED, BODY));
  const why = section(html, "why");
  it("lists only decisions, newest first, undated last, hidden until asked for", () => {
    expect(why).toMatch(/^<section class="why-sec" id="why" role="main" aria-labelledby="why-h" hidden>/);
    expect([...why.matchAll(/<li class="why-i" id="why:([\w-]+)"/g)].map((m) => m[1])).toEqual(["d-c", "d-b", "d-a", "d-d"]);
    expect(why).not.toContain("Ten minutes is enough");
    // No button for it in the page: the view opens from its address, #view=why.
    expect(html.slice(html.indexOf("<body"))).not.toContain('id="why-btn"');
  });
  it("carries the reasoning, the evidence and the replacement", () => {
    const a = /<li class="why-i" id="why:d-a"[\s\S]*?<\/li><li|<li class="why-i" id="why:d-a"[\s\S]*$/.exec(why)![0];
    expect(a).toContain('data-state="superseded"');
    expect(a).toMatch(/Replaced by <a href="#why:d-b" data-goto="why:d-b">/);
    expect(a).toMatch(/<span class="why-ev-k">Evidence<\/span>Smallest change\.<p class="ev-src"><span class="ev-src-t">options table<\/span><\/p>/);
    expect(why).toMatch(/<a href="#c1">the claim<\/a>/);
    expect(why).not.toContain("<img");
  });
});

describe("quick-log form", () => {
  const d = doc(SHARED, BODY);
  it("is only in author mode, with the decisions to supersede", () => {
    const off = renderDoc(d);
    expect(off).not.toMatch(/auQuickLog|data-decisions|class="qlog"|\.qlog\{/);
    const on = renderDoc(d, { token: "t", base: "b" });
    expect(on).toMatch(/data-decisions="\[\{&quot;id&quot;:&quot;d-a&quot;,&quot;title&quot;:&quot;Hold for ten minutes/);
    expect(on).toContain(".qlog{");
  });
  it("main gets bottom padding only when a trail follows it", () => {
    expect(renderDoc(d)).toContain('<main id="doc" class="has-trail">');
    const none = renderDoc(doc("", `\n:::claim{id=c1 section=s}\nx\n:::\n`));
    expect(none).toContain('<main id="doc">');
    expect(none).not.toContain('id="trail"');
    expect(none).toContain("main.has-trail{padding-bottom:40px}");
    expect(none).not.toMatch(/[^.\w-]main\{padding-bottom/);
  });
  it("an author sees the trail section even before the first decision", () => {
    const empty = doc("", `\n:::claim{id=c1 section=s}\nx\n:::\n`);
    const on = renderDoc(empty, { token: "t", base: "b" });
    expect(on).toContain('id="trail"');
    // r1 item 2: a bare trail, no heading, that holds only the "Log a decision" fold.
    expect(on).toContain('<section class="trail-sec trail-bare" id="trail" aria-label="Log a decision"');
  });
});

describe("examples", () => {
  const strict = (f: string) => spawnSync("node", [join(root, "dist", "cli.js"), "check", join(root, "examples", f), "--strict"], { encoding: "utf8", timeout: 15000 });
  it("examples/decision-trail.md passes check --strict and shows every part of the trail", () => {
    const r = strict("decision-trail.md");
    expect(r.stdout).toMatch(/Conflicts: 1 open/);
    expect(r.status).toBe(0);
    const d = parseDoc(readFileSync(join(root, "examples", "decision-trail.md"), "utf8"), "x.md").doc;
    const m = decisionModel(d);
    expect(m.since).toHaveLength(6);
    expect(m.items.filter((t) => t.state === "superseded").map((t) => t.r.id)).toEqual(["d-option-b"]);
    expect([...m.changed.keys()].sort()).toEqual(["c-bank", "c-pilot", "d-option-b"]);
    expect(new Set(m.items.map((t) => t.r.decision?.source))).toEqual(new Set(["meeting", "ticket", "email", "slack", "verbal", "notion"]));
  });
  it("examples/doctopus-research.md has dated decisions, one superseded, and passes check --strict", () => {
    const d = parseDoc(readFileSync(join(root, "examples", "doctopus-research.md"), "utf8"), "x.md").doc;
    const m = decisionModel(d);
    expect(d.status).toBe("built");
    expect(m.undated).toEqual([]);
    expect(m.since.length).toBeGreaterThanOrEqual(3);
    expect(m.items.find((t) => t.r.id === "dec-auth")?.state).toBe("superseded");
    expect(lintDoc(d)).toEqual([]);
    expect(strict("doctopus-research.md").status).toBe(0);
  });
});
