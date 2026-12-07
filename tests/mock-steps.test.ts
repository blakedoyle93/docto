// Mock beside the doc, build side: the device attribute, numbered steps, step links refused at parse, and the markup
// the page script drives. Chrome behaviour is in mock-side-chrome.test.ts.
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { parseMock, screenLabel, stepNumber } from "../src/mock.js";
import { danglingRefs, targets } from "../src/graph.js";
import { lintDoc } from "../src/lint.js";
import { MOCK_CSS, MOCK_SCRIPT, mockHtml } from "../src/mock-view.js";

const login = '<h1>Sign in</h1>\n<button data-go="home" data-sends="t-login">Sign in</button>';
const home = '<h1>Home &amp; away</h1><button data-go="login">Out</button>';
const flow = 'flowchart LR\nUI["POST /login"] -->|email and password| AU[Auth]\nAU --> DB([users])';
const mockBlock = (attrs = "", screens = { login, home }) =>
  `:::mock{id=m1 section=s caption="Sign in flow" start=login${attrs}}\n\`\`\`screen login\n${screens.login}\n\`\`\`\n\`\`\`screen home\n${screens.home}\n\`\`\`\n\`\`\`flow t-login\n${flow}\n\`\`\`\n:::\n`;
const doc = (attrs = "", prose = "") => `---\ntitle: T\nsections: [{id: s, title: S}]\n---\n${mockBlock(attrs)}\n${prose}`;
const claim = (body: string, id = "c1") => `:::claim{id=${id} section=s}\n${body}\n:::\n`;
const msgs = (src: string) => parseDoc(src, "a.md").errors.map((e) => e.message);

describe("device attribute", () => {
  it("parseMock accepts phone and desktop and stores it, refuses anything else", () => {
    const f = [{ lang: "screen", meta: "login", value: "<h1>Hi</h1>" }];
    const ok = parseMock(f, "login", false, "desktop");
    expect(ok.ok && ok.mock.device).toBe("desktop");
    const none = parseMock(f, "login");
    expect(none.ok && none.mock.device).toBeUndefined();
    const bad = parseMock(f, "login", false, "tablet");
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.errors).toEqual(['device must be "phone" or "desktop"']);
  });
  it("a doc keeps device out of extra, and refuses a bad one at the record", () => {
    const good = parseDoc(doc(" device=desktop"), "a.md");
    expect(good.errors).toEqual([]);
    expect(good.doc.records[0]?.mock?.device).toBe("desktop");
    expect(good.doc.records[0]?.extra).toEqual({});
    expect(msgs(doc(" device=tablet"))).toEqual(['m1: device must be "phone" or "desktop"']);
    expect(msgs(doc(' device="phone"'))).toEqual([]);
  });
  it("the page marks the device the figure starts in (phone when none is given)", () => {
    expect(mockHtml(parseDoc(doc(), "a.md").doc.records[0]!)).toContain('data-device="phone"');
    expect(mockHtml(parseDoc(doc(" device=desktop"), "a.md").doc.records[0]!)).toContain('data-device="desktop"');
  });
});

describe("step labels and numbers", () => {
  it("a step is named by its screen's first heading, plain, clamped, cleaned of control and bidi characters", () => {
    expect(screenLabel({ id: "login", html: login })).toBe("Sign in");
    expect(screenLabel({ id: "home", html: home })).toBe("Home & away");
    expect(screenLabel({ id: "x", html: "<h1>a‮b​c\u0007d e</h1>" })).toBe("abcd e");
    expect(screenLabel({ id: "x", html: `<h1>${"w".repeat(500)}</h1>` }).length).toBeLessThanOrEqual(60);
    expect(screenLabel({ id: "x", html: "<h1></h1>" })).toBe("x");
    expect(screenLabel({ id: "x", html: "<h1>unclosed" })).toBe("unclosed");
    // Entities that name a character are shown as the writer typed them, never decoded into markup.
    expect(screenLabel({ id: "x", html: "<h1>&lt;b&gt; &#60;i&#62;</h1>" })).toBe("<b> &#60;i&#62;");
  });
  it("stepNumber reads a 1-based number or a screen id, and nothing else", () => {
    const m = (parseMock([{ lang: "screen", meta: "login", value: login }, { lang: "screen", meta: "home", value: home }], "login", true) as any).mock;
    expect(stepNumber(m, "1")).toBe(1);
    expect(stepNumber(m, "2")).toBe(2);
    expect(stepNumber(m, "home")).toBe(2);
    for (const bad of ["0", "3", "01", "-1", "1.5", "nope", "", "constructor", "__proto__"]) expect(stepNumber(m, bad)).toBe(0);
  });
});

describe("a link to a step", () => {
  it("[see step 2](#m1.2) and the screen id form parse, and the graph points at the mock", () => {
    const src = doc("", claim("Look at [step 2](#m1.2) and [home](#m1.home)."));
    const r = parseDoc(src, "a.md");
    expect(r.errors).toEqual([]);
    const c = r.doc.records.find((x) => x.id === "c1")!;
    expect(targets(c).filter(([k]) => k === "ref").map(([, t]) => t)).toEqual(["m1", "m1"]);
    expect(danglingRefs(r.doc)).toEqual([]);
    expect(lintDoc(r.doc).filter((w) => w.rule === "link-dead")).toEqual([]);
  });
  it("refuses an unknown step with the line of the link", () => {
    const src = doc("", claim("First line.\nSecond with [step 9](#m1.9)."));
    const r = parseDoc(src, "a.md");
    const line = src.split("\n").findIndex((l) => l.includes("#m1.9")) + 1;
    expect(r.errors.map((e) => `${e.line} ${e.message}`)).toEqual([`${line} c1: the link to step "9" is not a step of mock m1 (it has 2 steps: 1 to 2, or a screen id: login, home)`]);
    expect(msgs(doc("", claim("[x](#m1.nope)")))[0]).toMatch(/step "nope" is not a step of mock m1/);
    expect(msgs(doc("", claim("[x](#m1.0)")))[0]).toMatch(/step "0"/);
  });
  it("refuses a step link to a record that is not a mock, but leaves an id no record has to the link-dead warning", () => {
    expect(msgs(doc("", claim("[x](#c2.1)") + claim("two", "c2")))[0]).toMatch(/c1: the link to #c2\.1 is not a mock/);
    const r = parseDoc(doc("", claim("[x](#ghost.1)")), "a.md");
    expect(r.errors).toEqual([]);
    expect(lintDoc(r.doc).some((w) => w.rule === "link-dead")).toBe(true);
  });
  it("a step link written in code is not a link", () => {
    expect(msgs(doc("", claim("`[x](#m1.9)`\n\n```\n[y](#m1.8)\n```")))).toEqual([]);
  });
  it("hostile text after the dot is refused, not echoed raw", () => {
    const m = msgs(doc("", claim("[x](#m1.‮9\u0007)")));
    // A link that holds a bidi or control character is not a link at all (the URL policy), so nothing is echoed.
    expect(m.join("|")).not.toMatch(/[‮\u0007]/);
  });
  it("scans a long body in linear time", () => {
    const body = "[a](#m1.1) ".repeat(20000);
    const t = Date.now();
    parseDoc(doc("", claim(body)), "a.md");
    expect(Date.now() - t).toBeLessThan(4000);
  });
});

describe("mock markup", () => {
  const rec = (attrs = "") => parseDoc(doc(attrs), "a.md").doc.records[0]!;
  it("has a numbered step list under the frame, a live caption and a titled frame", () => {
    const h = mockHtml(rec());
    expect(h).toContain('<ol class="mock-steps"');
    expect(h).toMatch(/<button type="button" class="mock-step"[^>]*data-i="0"[^>]*><span class="mock-step-n">1<\/span>Sign in<\/button>/);
    expect(h).toContain("Home &amp; away");
    expect(h).toMatch(/class="mock-live"[^>]*aria-live="polite"/);
    expect(h).toMatch(/<iframe class="mock-frame" sandbox="allow-scripts"[^>]*title="Sign in flow/);
    expect(h).not.toContain("allow-same-origin");
  });
  it("has phone and desktop buttons and a Present toggle, off", () => {
    const h = mockHtml(rec());
    expect(h).toMatch(/class="mock-dev"[^>]*data-d="phone"[^>]*aria-pressed="true"/);
    expect(h).toMatch(/class="mock-dev"[^>]*data-d="desktop"[^>]*aria-pressed="false"/);
    expect(h).toMatch(/class="mock-present"[^>]*aria-pressed="false"/);
  });
  it("a trace carries the step controls (Play, back, forward) and a payload chip", () => {
    const h = mockHtml(rec());
    const t = h.slice(h.indexOf('<template data-trace="t-login"'));
    expect(t).toContain('class="pb"');
    expect(t).toContain("pb-play");
    expect(t).toContain('class="mock-payload"');
  });
  it("hostile screen headings are escaped in the list, the caption and the title", () => {
    const evil = parseDoc(doc("", ""), "a.md").doc.records[0]!;
    evil.mock!.screens[0]!.html = '<h1>"><img src=x onerror=alert(1)>\u202E\u0007</h1>';
    const h = mockHtml(evil);
    // Where the heading becomes a step name (frame title, caption, list), never raw. The screens themselves are checked at parse.
    const named = h.slice(h.indexOf("<iframe"), h.indexOf("srcdoc=")) + h.slice(h.indexOf('<p class="mock-live"'), h.indexOf("</ol>"));
    expect(named).not.toContain("<img");
    expect(named).not.toMatch(/[\u202E\u0007]/);
  });
  it("print shows the first screen and the step list", () => {
    expect(MOCK_CSS).toMatch(/@media print\{[\s\S]*?\.mock-flat-screen:not\(:first-child\)\{display:none/);
    expect(MOCK_CSS).toMatch(/@media print\{[\s\S]*?\.mock-steps\{display:block/);
  });
  it("the page script never inserts doc text as HTML", () => {
    expect(MOCK_SCRIPT).not.toMatch(/innerHTML\s*=/);
    expect(MOCK_SCRIPT).not.toMatch(/insertAdjacentHTML/);
  });
});

describe("step link errors, review round", () => {
  const lines = (src: string) => parseDoc(src, "a.md").errors.map((e) => ({ line: e.line, message: e.message }));
  const lineOf = (src: string, needle: string, nth = 1) => { let n = 0; return src.split("\n").findIndex((l) => l.includes(needle) && ++n === nth) + 1; };
  it("a mock that failed to parse gives its own error only, not 'is not a mock'", () => {
    const broken = doc("", claim("[x](#m1.2)")).replace("start=login", "start=zzz");
    const m = msgs(broken);
    expect(m).toEqual(['m1: start "zzz" is not a screen']);
  });
  it("the same bad step twice in one record reports each link's own line", () => {
    const src = doc("", claim("First [a](#m1.9) here.\nthen\nagain [b](#m1.9) there."));
    const e = lines(src);
    expect(e.map((x) => x.line)).toEqual([lineOf(src, "#m1.9", 1), lineOf(src, "#m1.9", 2)]);
  });
  it("refuses a percent-encoded step, a second dot, an empty step, an empty mock id and a wrong-case mock id, each at its line", () => {
    for (const [link, re] of [
      ["#m1.%32", /step "\?\?\?"|not a step/],
      ["#m1.1.2", /not a step/],
      ["#m1.", /needs a step/],
      ["#.1.2", /needs a mock id/],
      ["#M1.1", /ids are case sensitive.*m1/],
    ] as [string, RegExp][]) {
      const src = doc("", claim(`one\n[x](${link})`));
      const e = lines(src);
      expect(e.length, link).toBe(1);
      expect(e[0]!.line, link).toBe(lineOf(src, `(${link})`));
      expect(e[0]!.message, link).toMatch(re);
    }
  });
  it("the page script reads a step link as written: no decoding before mockStepLink, and the chip drops control and bidi characters", async () => {
    const { GRAPH_SCRIPT } = await import("../src/graph-view.js");
    expect(GRAPH_SCRIPT).toMatch(/getAttribute\("href"\)\.slice\(1\)/);
    expect(MOCK_SCRIPT).toContain("u202e");
  });
});
