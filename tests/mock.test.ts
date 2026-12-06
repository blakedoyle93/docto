import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { checkScreenHtml, externalSends, parseMock } from "../src/mock.js";
import { MOCK_SCRIPT, mockHtml } from "../src/mock-view.js";

const login = "<h1>Sign in</h1>\n<button data-go=\"home\" data-sends=\"t-login\">Sign in</button>";
const home = "<h1>Home</h1><button data-go=\"login\">Out</button>";
const flow = "flowchart LR\nUI[\"POST /login\"] --> AU[Auth]\nAU --> DB([users])";
const fences = (over: Partial<Record<string, string>> = {}) => [
  { lang: "screen", meta: "login", value: over.login ?? login },
  { lang: "screen", meta: "home", value: over.home ?? home },
  { lang: "flow", meta: "t-login", value: over.flow ?? flow },
];
const errs = (f = fences(), ...rest: [string | undefined?]) => {
  const r = parseMock(f, rest.length ? rest[0] : "login");
  return r.ok ? [] : r.errors;
};

describe("parseMock", () => {
  it("parses screens and traces", () => {
    const r = parseMock(fences(), "login");
    expect(r.ok && r.mock.screens.map((s) => s.id)).toEqual(["login", "home"]);
    expect(r.ok && r.mock.traces[0]?.flow.nodes.length).toBe(3);
  });
  it("checks start, data-go and data-sends targets", () => {
    expect(errs(fences(), "nope")).toEqual(['start "nope" is not a screen']);
    expect(errs(fences(), undefined)).toEqual([`needs a "start" attribute naming the first screen`]);
    expect(errs(fences({ home: "<h1>x</h1>" }).filter((f) => f.meta !== "home"))).toContain('screen login: data-go "home" is not a screen');
    expect(errs(fences().filter((f) => f.lang !== "flow"))).toContain('screen login: data-sends "t-login" is not a flow in this mock');
  });
  it("reports flow errors with the flow id and line", () => {
    expect(errs(fences({ flow: "flowchart LR\nA --x B" }))[0]).toMatch(/^flow t-login, line 2: unsupported edge/);
  });
  it("rejects bad fences, duplicates, too many screens", () => {
    expect(errs([...fences(), { lang: "js", meta: "", value: "x" }])).toEqual(['unknown fence "js", use ```screen ID or ```flow ID']);
    expect(errs([...fences(), { lang: "screen", meta: "login", value: login }])).toEqual(['duplicate id "login"']);
    expect(errs([{ lang: "screen", meta: "", value: login }])[0]).toMatch(/needs an id/);
    const many = Array.from({ length: 7 }, (_, i) => ({ lang: "screen", meta: `s${i}`, value: "<h1>x</h1>" }));
    expect(errs(many, "s0")).toEqual(["7 screens, the limit is 6"]);
  });
});

describe("checkScreenHtml", () => {
  const bad: [string, string, RegExp][] = [
    ["script", "<h1>a</h1><script>alert(1)</script>", /<script> is not allowed/],
    ["onclick", '<h1>a</h1><button onclick="x()">b</button>', /attribute "onclick" is not allowed/],
    ["javascript url", '<h1>a</h1><a href="javascript:x()">b</a>', /href must be "#"/],
    ["base", '<h1>a</h1><base href="https://evil">', /<base> is not allowed/],
    ["meta refresh", '<h1>a</h1><meta http-equiv="refresh" content="0;url=x">', /<meta> is not allowed/],
    ["remote img", '<h1>a</h1><img src="https://x/y.png" alt="a">', /src must be a data:image/],
    ["iframe", "<h1>a</h1><iframe src=x></iframe>", /<iframe> is not allowed/],
    ["svg use", "<h1>a</h1><svg><use href=x /></svg>", /<svg> is not allowed/],
    ["form action", '<h1>a</h1><form action="x"></form>', /<form> is not allowed/],
    ["formaction", '<h1>a</h1><button formaction="x">b</button>', /"formaction" is not allowed/],
    ["style attr", '<h1>a</h1><p style="background:url(x)">b</p>', /"style" is not allowed/],
    ["css import", "<h1>a</h1><style>@import 'x';</style>", /css: @import/],
    ["css url", "<h1>a</h1><style>p{background:url(https://x/y)}</style>", /css: url\(\)/],
    ["css escape", "<h1>a</h1><style>p{background:\\75rl(x)}</style>", /css: @import/],
    ["comment", "<h1>a</h1><!-- x -->", /comments/],
    ["no alt", '<h1>a</h1><img src="data:image/png;base64,AAAA">', /needs alt/],
    ["no h1", "<p>a</p>", /needs an <h1>/],
    ["go on div", '<h1>a</h1><div data-go="x">b</div>', /only allowed on <button>/],
    ["too big", "<h1>a</h1>" + "x".repeat(4100), /longer than 4096/],
  ];
  for (const [name, html, re] of bad) {
    it(`rejects ${name}`, () => {
      expect(checkScreenHtml(html).join("|")).toMatch(re);
    });
  }
  it("accepts plain markup, aria, a href=#, data: image, safe css", () => {
    const html = '<h1>Hi</h1><style>.a{color:red;background:url(data:image/png;base64,AAAA)}</style><a href="#" data-go="x" aria-label="y">z</a><img alt="i" src="data:image/png;base64,AAAA"><input type="email" name="e" placeholder="p">';
    expect(checkScreenHtml(html)).toEqual([]);
  });
});

describe("mock record in a doc", () => {
  const doc = (extra = "") => `---\ntitle: T\nsections: [{id: s, title: S}]\n---\n:::mock{id=m1 section=s caption="Sign in flow" start=login${extra}}\n\`\`\`screen login\n${login}\n\`\`\`\n\`\`\`screen home\n${home}\n\`\`\`\n\`\`\`flow t-login\n${flow}\n\`\`\`\n:::\n`;
  it("parses into record.mock", () => {
    const r = parseDoc(doc(), "a.md");
    expect(r.errors).toEqual([]);
    expect(r.doc.records[0]?.mock?.screens.length).toBe(2);
    expect(r.doc.records[0]?.extra).toEqual({});
  });
  it("needs a caption and surfaces mock errors at the record line", () => {
    const r = parseDoc(doc().replace(' caption="Sign in flow"', "").replace("start=login", "start=zzz"), "a.md");
    expect(r.errors.map((e) => e.message)).toEqual([
      'm1: mock needs a "caption" (used as the frame title)',
      'm1: start "zzz" is not a screen',
    ]);
  });
  describe("data-sends to a diagram record", () => {
    const withDiagram = (target: string, dia = true) =>
      doc().replace('data-sends="t-login"', `data-sends="${target}"`).replace("\n:::mock", "\n:::mock") +
      (dia ? `\n:::diagram{id=arch section=s caption="Arch"}\n\`\`\`mermaid\nflowchart LR\n  A-->B\n\`\`\`\n:::\n` : "");
    it("accepts a diagram id defined anywhere in the doc", () => {
      const r = parseDoc(withDiagram("arch"), "a.md");
      expect(r.errors).toEqual([]);
      expect(externalSends(r.doc.records[0]!.mock!)).toEqual(["arch"]);
    });
    it("rejects an id that is neither a flow nor a diagram", () => {
      const r = parseDoc(withDiagram("arch", false), "a.md");
      expect(r.errors.map((e) => e.message)).toEqual(['m1: data-sends "arch" is not a flow in this mock or a diagram record']);
      const claim = withDiagram("c1", false) + `\n:::claim{id=c1 section=s refs="github:a/b#1"}\nx\n:::\n`;
      expect(parseDoc(claim, "a.md").errors.length).toBe(1);
    });
    it("still flags a bare parseMock call, and flow targets are not external", () => {
      expect(errs(fences().filter((f) => f.lang !== "flow"))).toContain('screen login: data-sends "t-login" is not a flow in this mock');
      expect(externalSends((parseMock(fences(), "login") as any).mock)).toEqual([]);
    });
    it("marks diagram targets on the figure for the trace panel", () => {
      const rec = parseDoc(withDiagram("arch"), "a.md").doc.records[0]!;
      expect(mockHtml(rec)).toContain('data-diagrams="arch"');
    });
  });
  it("shows a placeholder with the caption and a link to the Engineer lens in the Visual lens, the live frame elsewhere", () => {
    const rec = parseDoc(doc(" audience=po,eng,vis"), "a.md").doc.records[0]!;
    const vis = mockHtml(rec, "vis");
    expect(vis).not.toContain("<iframe");
    expect(vis).toContain("Sign in flow");
    expect(vis).toContain('data-open-mock="m1" data-open-lens="eng"');
    expect(vis).toContain("Open the live mock in the Engineer lens");
    expect(vis).toContain("2 screens");
    expect(vis).toContain('<template data-flat>');
    expect(mockHtml(rec, "eng")).toContain("<iframe");
    expect(mockHtml(rec)).toContain("<iframe");
  });
  it("keeps the live frame in the Visual lens when the mock is for no other lens", () => {
    const rec = parseDoc(doc(" audience=vis"), "a.md").doc.records[0]!;
    expect(mockHtml(rec, "vis")).toContain("<iframe");
  });
  it("emits a flat captioned copy of every screen for print, leaving the live frame sandboxed", () => {
    const html = mockHtml(parseDoc(doc(), "a.md").doc.records[0]!);
    expect(html).toContain('<figcaption>Screen: login (start)</figcaption>');
    expect(html).toContain('<figcaption>Screen: home</figcaption>');
    expect(html.match(/<template data-flat>/g)?.length).toBe(2);
    expect(html).toContain('sandbox="allow-scripts"');
    expect(html).not.toContain("allow-same-origin");
  });

  describe("open the live mock link", () => {
    // The page is in `lens`. applyLens and flashRecord are recorded in the order the real script calls them.
    const load = (hash: string) => {
      const flashed: unknown[][] = [], listeners: (() => void)[] = [], timers: (() => void)[] = [], order: string[] = [];
      const loc = { hash };
      const main = { dataset: { lens: hash.replace("#lens=", "") } };
      const fn = new Function("main", "flashRecord", "location", "addEventListener", "setTimeout", "CSS", "LENSES", "applyLens", MOCK_SCRIPT + "\nreturn mockOpenClick;");
      const click = fn(main, (...a: unknown[]) => { order.push("flash"); flashed.push(a); }, loc, (name: string, cb: () => void) => { if (name === "hashchange") listeners.push(cb); }, (cb: () => void) => timers.push(cb), { escape: (x: string) => x },
        ["po", "eng", "vis"], (l: string) => { order.push(`lens ${l}`); main.dataset.lens = l; }) as (a: unknown, e: unknown) => void;
      return { click, flashed, listeners, timers, loc, order, main };
    };
    const a = { dataset: { openMock: "m1", openLens: "eng" } };
    const ev = (extra: Record<string, unknown> = {}) => ({ prevented: false, button: 0, preventDefault() { this.prevented = true; }, ...extra });
    it("changes the lens, then flashes the record: one jump, and the address is written by flashRecord, not here", () => {
      const h = load("#lens=vis");
      const e = ev();
      h.click(a, e);
      expect(e.prevented).toBe(true);
      expect(h.order).toEqual(["lens eng", "flash"]);
      expect(h.flashed).toEqual([["m1", null]]);
      // No hash write and no wait for a hashchange: Back is one step (tests/navigation.test.ts walks it on the whole page).
      expect(h.loc.hash).toBe("#lens=vis");
      expect(h.listeners).toEqual([]);
    });
    it("flashes straight away when the lens is already the target, with no listener left behind", () => {
      const h = load("#lens=eng");
      h.click(a, ev());
      expect(h.flashed).toEqual([["m1", null]]);
      expect(h.order).toEqual(["flash"]);
      expect(h.listeners).toEqual([]);
    });
    it("leaves modifier and middle clicks to the browser", () => {
      for (const extra of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }]) {
        const h = load("#lens=vis");
        const e = ev(extra);
        h.click(a, e);
        expect(e.prevented).toBe(false);
        expect(h.loc.hash).toBe("#lens=vis");
        expect(h.listeners).toEqual([]);
      }
    });
  });
});
