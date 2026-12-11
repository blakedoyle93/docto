// The library page's own script run against its own markup in the fake DOM (a copy of library-page.test.ts's harness,
// shared by the round 2 library tests).
import { collectLibrary } from "../src/library.js";
import { Doc, El, cssEscape, parseHtml } from "./fake-dom.js";
import { CLAIM, NOW, claim, decision, docSource, put, tempDir } from "./library-fixtures.js";

export function openPage(html: string) {
  const script = /<script type="module">([\s\S]*?)<\/script>/.exec(html)![1] as string;
  const bodyHtml = /<body>([\s\S]*)<\/body>/.exec(html)![1] as string;
  const document = new Doc();
  const data = [...bodyHtml.matchAll(/<script type="application\/json" id="([\w-]+)">([\s\S]*?)<\/script>/g)];
  document.body.append(...parseHtml(bodyHtml.replace(/<script[\s\S]*?<\/script>/g, "")).kids);
  for (const d of data) { const s = new El("script"); s.setAttribute("type", "application/json"); s.id = d[1] as string; s.append(d[2] as string); document.body.append(s); }
  const timers = new Map<number, () => void>();
  let nextTimer = 1;
  const location = { href: "index.html", hash: "" };
  const env: Record<string, unknown> = {
    document, location,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: (fn: () => void) => { timers.set(nextTimer, fn); return nextTimer++; },
    clearTimeout: (id: number) => { timers.delete(id); },
    CSS: { escape: cssEscape },
  };
  const names = Object.keys(env);
  new Function(...names, script)(...names.map((k) => env[k]));
  const $ = (id: string) => { const e = document.getElementById(id); if (!e) throw new Error(`no #${id}`); return e; };
  const flush = () => { for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } };
  const cards = () => $("lib-docs").children.filter((c) => !c.hidden);
  return {
    document, location, $, flush, timers,
    cards,
    titles: () => cards().map((c) => c.querySelector(".card-t")!.textContent),
    decs: () => $("lib-decs").children.filter((c) => !c.hidden),
    type: async (text: string) => { const q = $("lib-q"); q.value = text; await q.fire("input"); },
    search: async (text: string) => { const q = $("lib-q"); q.value = text; await q.fire("input"); flush(); },
    click: async (sel: string) => { const e = document.querySelector(sel); if (!e) throw new Error(`nothing matches ${sel}`); await e.fire("click", { button: 0 }); flush(); },
    key: async (key: string, on?: El) => (on ?? document.body).fire("keydown", { key }),
    live: () => $("lib-live").textContent,
    snippet: (card: El) => card.querySelector(".card-s")!,
  };
}

export function library() {
  const root = tempDir("page");
  put(root, "holds.md", docSource({
    title: "Seat holds", status: "decided", front: "tags: [checkout]\nowner: Ada\n",
    body: claim("c1", "Holds expire before the bank approves the payment.") + claim("c2", "Pending thought about zebras.", "status=pending")
      + decision("d1", "Renew the hold when approval starts.", "status=approved date=2026-11-20 source=verbal decided_by=Ada")
      + decision("d0", "Keep the ten minute hold.", "status=approved date=2026-10-02 source=verbal state=rejected"),
  }), "2026-12-01");
  put(root, "refunds.md", docSource({
    title: "Refund policy", status: "researching",
    body: claim("c1", "Refunds take five days. Seat prices vary.") + decision("d2", "Proposed: refund at the door.", "status=pending state=proposed"),
  }), "2026-12-03");
  put(root, "cache.md", docSource({ title: "Cache plan", status: "shipped", body: CLAIM + decision("d3", "Ship the read cache for seat maps.", "status=approved date=2026-11-25 source=verbal") }), "2026-11-01");
  put(root, "zeta.md", docSource({ title: "Approval flow", body: claim("c1", "Nothing about chairs here.") }), "2026-12-05");
  put(root, "old.md", docSource({ title: "Old research", status: "researching" }), "2026-01-01");
  return collectLibrary(root, { now: NOW });
}
