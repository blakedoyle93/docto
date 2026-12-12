// Wave A item 5 (E1 M5): a doc with a diagram record imported Mermaid from a CDN when it was opened, so the page was
// not self-contained and had no script policy. Diagram records are now drawn at build time with the flow and
// sequence drawings, and the page carries a Content-Security-Policy that allows only its own inline script.
import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drawDiagram } from "../src/diagram.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { lintDoc } from "../src/lint.js";
import { startServer } from "../src/server.js";
import { scanHtml } from "./html-scan.js";

const root = join(__dirname, "..");
const cli = join(root, "dist", "cli.js");
const HEAD = `---\ntitle: Diagrams\nsections:\n  - id: s\n    title: S\n---\n\n`;
const diagram = (id: string, src: string) => `:::diagram{id=${id} section=s audience=po,eng,vis depth=summary caption="Caption of ${id}"}\n\`\`\`mermaid\n${src}\n\`\`\`\n:::\n\n`;
const FLOW = "flowchart LR\n  R[Research inputs] --> S[Record store]\n  S -->|filter| L{Lens}\n  L -.-> V([Rendered doc])";
const SEQ = "sequenceDiagram\n  participant R as Reader\n  participant V as Viewer\n  participant S as Ask service\n  R->>V: highlight text\n  V->>S: POST /ask\n  S->>S: load permitted records\n  S-->>V: pending answer\n  Note over R,V: author approves";
const CLASS = "classDiagram\n  Animal <|-- Duck\n  Animal : +int age";
const MOCK = `:::mock{id=m1 section=s audience=po,eng,vis start=one caption="A mock"}\n\`\`\`screen one\n<h1>One</h1>\n<button data-go="two">Go</button>\n\`\`\`\n\`\`\`screen two\n<h1>Two</h1>\n\`\`\`\n:::\n\n`;

describe("drawDiagram: Mermaid source to a drawing, at build time", () => {
  it("a flowchart becomes a flow", () => {
    const d = drawDiagram(FLOW);
    expect(d.kind).toBe("flow");
    if (d.kind !== "flow") return;
    expect(d.flow.nodes.map((n) => n.label)).toEqual(["Research inputs", "Record store", "Lens", "Rendered doc"]);
    expect(d.flow.edges.map((e) => [e.from, e.to, e.style, e.label])).toEqual([["R", "S", "solid", undefined], ["S", "L", "solid", "filter"], ["L", "V", "dotted", undefined]]);
    // Mermaid lets a line end in a semicolon, and writes graph for flowchart.
    expect(drawDiagram("graph TD;\n  A-->B;\n  B-->C;").kind).toBe("flow");
  });

  it("a sequenceDiagram becomes a sequence: aliases are the names shown, a message to self is a note", () => {
    const d = drawDiagram(SEQ);
    expect(d.kind).toBe("sequence");
    if (d.kind !== "sequence") return;
    expect(d.seq.participants).toEqual(["R", "V", "S"]);
    expect(d.seq.labels).toEqual({ R: "Reader", V: "Viewer", S: "Ask service" });
    expect(d.seq.steps).toEqual([
      { kind: "msg", from: "R", to: "V", label: "highlight text", dashed: false, line: 5 },
      { kind: "msg", from: "V", to: "S", label: "POST /ask", dashed: false, line: 6 },
      { kind: "note", over: ["S"], text: "load permitted records", line: 7 },
      { kind: "msg", from: "S", to: "V", label: "pending answer", dashed: true, line: 8 },
      { kind: "note", over: ["R", "V"], text: "author approves", line: 9 },
    ]);
    // Participants need not be declared; activation marks and the other arrow heads are read.
    const loose = drawDiagram("sequenceDiagram\n  autonumber\n  actor U\n  U->>+API: call\n  activate API\n  API--)U: event\n  API-xDB: drop\n  Note right of DB: gone");
    expect(loose.kind === "sequence" && loose.seq.participants).toEqual(["U", "API", "DB"]);
    expect(loose.kind === "sequence" && loose.seq.steps.map((s) => (s.kind === "msg" ? `${s.from}>${s.to}${s.dashed ? " dashed" : ""}` : `note ${s.over.join(",")}`))).toEqual(["U>API", "API>U dashed", "API>DB", "note DB"]);
  });

  it("anything else is not drawn, and says why", () => {
    for (const [src, why] of [
      [CLASS, /classDiagram/],
      ["flowchart LR\n  A --o B", /unsupported edge/],
      ["flowchart LR\n  A-->B\n  style A fill:#f00", /style/],
      ["sequenceDiagram\n  A->>B: x\n  alt ok\n  B-->>A: y\n  end", /alt/],
      ["sequenceDiagram\n  participant A", /no messages/],
      ["", /empty/],
      ["pie title Pets\n  \"Dogs\" : 3", /pie/],
    ] as const) {
      const d = drawDiagram(src);
      expect(d.kind, src).toBe("source");
      expect(d.kind === "source" && d.why, src).toMatch(why);
    }
  });
});

describe("the page draws diagrams itself and loads nothing", () => {
  const doc = parseDoc(HEAD + diagram("d-flow", FLOW) + diagram("d-seq", SEQ) + diagram("d-class", CLASS) + MOCK, "d.md").doc;
  const page = renderDoc(doc, undefined, { standalone: true });

  it("no CDN, no import, no script or stylesheet with an address", () => {
    expect(page).not.toMatch(/jsdelivr|unpkg|cdnjs|mermaid\.esm|mermaid@/);
    expect(page).not.toMatch(/\bimport\s*\(/);
    const tags = scanHtml(page);
    expect(tags.filter((t) => t.tag === "script" && t.attrs.src !== undefined)).toEqual([]);
    expect(tags.filter((t) => t.tag === "link" && !/^data:image\//.test(t.attrs.href ?? ""))).toEqual([]);
    // No address in the page starts a request: every one is a fragment, a data: image of the build's own, or a link a reader must click.
    expect(tags.filter((t) => ["img", "iframe", "source", "video", "audio", "embed", "object"].includes(t.tag) && /^(https?:)?\/\//.test(t.attrs.src ?? t.attrs.data ?? ""))).toEqual([]);
  });

  it("a flowchart and a sequence diagram are static SVG in the page, with the list view and the caption", () => {
    const rec = (id: string) => { const at = page.indexOf(`id="rec-${id}"`); return page.slice(at, page.indexOf('id="rec-', at + 10)); };
    expect(rec("d-flow")).toMatch(/<figure class="flowrec diagram">.*<svg class="fl-svg"/s);
    expect(rec("d-flow")).toContain("Research inputs");
    // Re-pinned: the title row says the caption, so the figcaption under the drawing is kept for a screen reader only (said once).
    expect(rec("d-flow")).toContain('<figcaption class="vh">Caption of d-flow</figcaption>');
    expect(rec("d-flow")).toMatch(/<span class="rtitle">Caption of d-flow<\/span>/);
    expect(rec("d-seq")).toMatch(/<figure class="seqrec diagram"[^>]*>.*<svg class="fl-svg sq-svg"/s);
    expect(rec("d-seq")).toContain(">Ask service</text>");
    expect(rec("d-seq")).toContain("<b>Reader</b>");
    expect(rec("d-seq")).not.toContain("data-mermaid");
  });

  it("a diagram it cannot draw shows its source in a code block with a clear note, and check warns", () => {
    const at = page.indexOf('id="rec-d-class"');
    const rec = page.slice(at, page.indexOf('id="rec-', at + 10));
    expect(rec).toContain('<figure class="diagram failed">');
    expect(rec).toMatch(/<p class="diagram-err">This diagram needs Mermaid, which this page does not load/);
    expect(rec).toContain('<pre class="diagram-src"><code>classDiagram\n  Animal &lt;|-- Duck');
    const w = lintDoc(doc).filter((x) => x.rule === "diagram-needs-mermaid");
    expect(w.map((x) => x.message)).toEqual([expect.stringMatching(/^d-class: this diagram needs Mermaid, which the page does not load, so readers see its source \(classDiagram/)]);
  });
});

/** The directives of the page's policy, by name. */
function csp(html: string): Record<string, string[]> {
  // The page's own policy is in its head (each mock frame carries another, inside its srcdoc).
  const meta = scanHtml(html.slice(0, html.indexOf("</head>"))).filter((t) => t.tag === "meta" && t.attrs["http-equiv"] === "Content-Security-Policy");
  expect(meta).toHaveLength(1);
  return Object.fromEntries((meta[0]!.attrs.content as string).split(";").map((d) => d.trim().split(/\s+/)).filter((p) => p[0]).map((p) => [p[0] as string, p.slice(1)]));
}
const sha = (s: string) => `'sha256-${createHash("sha256").update(s, "utf8").digest("base64")}'`;
/** The text of every script the page runs (the JSON data block is not run). */
const scripts = (html: string) => [...html.matchAll(/<script(?: type="module")?>([\s\S]*?)<\/script>/g)].map((m) => m[1] as string);
// Re-pinned (stale-tests pass): the page runs two scripts now. A small one in the head sets the theme before first
// paint; the module after the body is the page script. Both are inline and both are allowed by hash.
const pageScript = (html: string) => scripts(html).at(-1) as string;

describe("Content-Security-Policy", () => {
  const src = HEAD + diagram("d-flow", FLOW) + MOCK + `:::claim{id=c1 section=s}\nText.\n:::\n`;
  const doc = parseDoc(src, "d.md").doc;

  it("a built page: only its own inline script by hash, no connections, data: images, no base, no form posts", () => {
    const html = renderDoc(doc, undefined, { standalone: true });
    const p = csp(html);
    expect(p["connect-src"]).toEqual(["'none'"]);
    expect(p["img-src"]).toEqual(["data:"]);
    expect(p["style-src"]).toEqual(["'self'", "'unsafe-inline'"]);
    expect(p["base-uri"]).toEqual(["'none'"]);
    expect(p["form-action"]).toEqual(["'none'"]);
    expect(p["object-src"]).toEqual(["'none'"]);
    // Review S5: everything not named is refused, and the kinds the page never uses are named so a later default cannot open them.
    expect(p["default-src"]).toEqual(["'none'"]);
    expect(p["font-src"]).toEqual(["data:"]);
    expect(p["media-src"]).toEqual(["'none'"]);
    expect(p["worker-src"]).toEqual(["'none'"]);
    expect(p["frame-src"]).toEqual(["'none'"]);
    expect(Object.keys(p).sort()).toEqual(["base-uri", "connect-src", "default-src", "font-src", "form-action", "frame-src", "img-src", "media-src", "object-src", "script-src", "style-src", "worker-src"]);
    expect(Object.keys(p)[0]).toBe("default-src");
    const own = scripts(html);
    expect(own).toHaveLength(2);
    expect(own[0]).toMatch(/^\(function\(\)\{var r=document\.documentElement/);
    expect(own[0]!.length).toBeLessThan(400);
    for (const one of own) expect(p["script-src"]).toContain(sha(one));
    expect(p["script-src"]!.every((s) => /^'sha256-[A-Za-z0-9+/]{43}='$/.test(s))).toBe(true);
    expect(p["script-src"]!.join(" ")).not.toMatch(/unsafe|https?:|\*|self|nonce/);
    // The policy comes before anything it governs.
    expect(html.indexOf("Content-Security-Policy")).toBeLessThan(html.indexOf("<style"));
    expect(html.indexOf("Content-Security-Policy")).toBeLessThan(html.indexOf("<script"));
  });

  it("the mock frame's own script is allowed by hash too (a srcdoc frame inherits the page's policy)", () => {
    const html = renderDoc(doc, undefined, { standalone: true });
    const frame = scanHtml(html).find((t) => t.tag === "iframe")!.attrs.srcdoc as string;
    const inner = /<script nonce="[^"]+">([\s\S]*?)<\/script>/.exec(frame)![1] as string;
    expect(csp(html)["script-src"]).toContain(sha(inner));
    expect(csp(html)["script-src"]).toHaveLength(3);
  });

  it("a served page keeps connect-src 'self' for the review and author routes; author mode hashes its own script", () => {
    const served = renderDoc(doc);
    expect(csp(served)["connect-src"]).toEqual(["'self'"]);
    const author = renderDoc(doc, { token: "t", base: "b" });
    expect(csp(author)["connect-src"]).toEqual(["'self'"]);
    expect(csp(author)["script-src"]).toContain(sha(pageScript(author)));
    expect(pageScript(author)).not.toBe(pageScript(served));
  });

  it("a built page never asks a server for anything: its script has no server mode, so a copy on a static web host makes no request", () => {
    const built = renderDoc(doc, undefined, { standalone: true });
    const served = renderDoc(doc);
    // The page script asks for /reviews only when the page came over http. A built page is told it did not.
    expect(pageScript(served)).toMatch(/location\.protocol[!=]==?"http:"/);
    for (const one of scripts(built)) expect(one).not.toMatch(/location\.protocol/);
    expect(csp(built)["script-src"]).toContain(sha(pageScript(built)));
  });

  it("docto build writes connect-src 'none', docto serve sends connect-src 'self'", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-csp-"));
    writeFileSync(join(dir, "d.md"), src);
    const r = spawnSync("node", [cli, "build", "d.md", "-o", "o.html"], { encoding: "utf8", cwd: dir, timeout: 20000 });
    expect(r.status).toBe(0);
    const built = readFileSync(join(dir, "o.html"), "utf8");
    expect(csp(built)["connect-src"]).toEqual(["'none'"]);
    expect(csp(built)["script-src"]).toContain(sha(scripts(built)[0]!));
    const server = await startServer({ file: join(dir, "d.md"), port: 0 });
    const port = (server.address() as { port: number }).port;
    const page = await new Promise<string>((resolve, reject) => {
      request({ host: "127.0.0.1", port, path: "/", headers: { host: `127.0.0.1:${port}` } }, (res) => { const c: Buffer[] = []; res.on("data", (x) => c.push(x)); res.on("end", () => resolve(Buffer.concat(c).toString("utf8"))); }).on("error", reject).end();
    });
    server.close();
    expect(csp(page)["connect-src"]).toEqual(["'self'"]);
    expect(csp(page)["script-src"]).toContain(sha(scripts(page)[0]!));
  });
});

describe("the examples", () => {
  it("docto check --strict is clean on each, and none needs Mermaid", () => {
    for (const f of ["doctopus-research.md", "decision-trail.md", "problem-doc.md"]) {
      const r = spawnSync("node", [cli, "check", "--strict", join("examples", f)], { encoding: "utf8", cwd: root, timeout: 20000 });
      expect(r.status, `${f}: ${r.stdout}${r.stderr}`).toBe(0);
      expect(r.stdout, f).not.toMatch(/warning/);
    }
  });
});
