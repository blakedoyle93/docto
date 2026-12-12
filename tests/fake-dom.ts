// A small fake DOM, just enough to execute the viewer's client scripts in a test.
// No jsdom in this repo: this covers the calls the trail and quick-log scripts make.

type Handler = (e: FakeEvent) => unknown;
export interface FakeEvent {
  type: string;
  target: El;
  defaultPrevented: boolean;
  preventDefault: () => void;
  button?: number;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  key?: string;
  /** Stops the event at the element whose handler called it: nothing further up hears it. */
  stopPropagation: () => void;
}

export class Txt {
  parent: El | null = null;
  constructor(public textContent: string) {}
  get nodeType(): number { return 3; }
  get nodeValue(): string { return this.textContent; }
  get parentElement(): El | null { return this.parent; }
  get parentNode(): El | null { return this.parent; }
  cloneNode(_deep?: boolean): Txt { return new Txt(this.textContent); }
  /** Like the browser's: this node keeps the text before `at`, a new sibling right after it takes the rest. */
  splitText(at: number): Txt {
    const rest = new Txt(this.textContent.slice(at));
    this.textContent = this.textContent.slice(0, at);
    if (this.parent) { rest.parent = this.parent; this.parent.kids.splice(this.parent.kids.indexOf(this) + 1, 0, rest); }
    return rest;
  }
}

interface Compound { tag?: string; id?: string; classes: string[]; attrs: { name: string; op?: string; value?: string }[]; nots: Compound[]; /** `:scope`: only the element the query was made on. */ scope?: boolean; /** Reached from the compound before it with ">". */ child?: boolean }

/** A CSS string's escapes read back: \\a (hex, one optional space after) and \\" (the character itself). */
function cssUnescape(v: string): string {
  return v.replace(/\\([0-9a-fA-F]{1,6})[ \t\n\r\f]?|\\([\s\S])/g, (_m, hex: string | undefined, ch: string | undefined) => (hex ? String.fromCodePoint(parseInt(hex, 16) || 0xfffd) : (ch as string)));
}

/** CSS.escape as the CSSOM spec writes it, for the page scripts that build a selector from an id. */
export function cssEscape(value: string): string {
  const s = String(value);
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i), ch = s.charAt(i);
    if (c === 0) out += "\ufffd";
    else if ((c >= 1 && c <= 0x1f) || c === 0x7f || (c >= 48 && c <= 57 && (i === 0 || (i === 1 && s.charCodeAt(0) === 45)))) out += "\\" + c.toString(16) + " ";
    else if (i === 0 && c === 45 && s.length === 1) out += "\\" + ch;
    else if (c >= 0x80 || c === 45 || c === 95 || (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122)) out += ch;
    else out += "\\" + ch;
  }
  return out;
}

const checked = new Set<string>();
/**
 * What Chromium refuses, refused here too: a raw newline, carriage return or form feed inside a quoted string, and a
 * string that never closes, are a SyntaxError from querySelector, closest and matches. A page script that builds a
 * selector from an address or an id has to escape it (CSS.escape) or it throws in a real browser.
 */
function checkSelector(sel: string): void {
  if (checked.has(sel)) return;
  let quote = "";
  for (let i = 0; i < sel.length; i++) {
    const ch = sel[i] as string;
    if (ch === "\\") { if (i + 1 >= sel.length && !quote) bad(sel); i++; continue; }
    if (quote) { if (ch === quote) quote = ""; else if (ch === "\n" || ch === "\r" || ch === "\f") bad(sel); }
    else if (ch === '"' || ch === "'") quote = ch;
  }
  if (quote) bad(sel);
  if (checked.size < 5000) checked.add(sel);
}
function bad(sel: string): never {
  const e = new Error(`Failed to execute 'querySelector' on 'Element': '${sel.slice(0, 80)}' is not a valid selector.`);
  e.name = "SyntaxError";
  throw e;
}

function parseCompound(s: string): Compound {
  const c: Compound = { classes: [], attrs: [], nots: [] };
  // A quoted attribute value may hold anything but its own quote (a record id from an address is not ours to choose).
  // An id may hold a colon, but "#trail:not(.x)" is the id trail and a :not().
  const re = /^([a-zA-Z][\w-]*)|#((?:[\w-]|:(?!not\())+)|\.([\w-]+)|\[([\w-]+)(?:(\^?=)(?:"((?:\\[\s\S]|[^"\\])*)"|'((?:\\[\s\S]|[^'\\])*)'|([^"'\]]*)))?\]|:not\(([^()]+)\)|(:scope)/;
  let rest = s;
  while (rest) {
    const m = re.exec(rest);
    if (!m) throw new Error(`fake-dom: unsupported selector "${s}"`);
    if (m[1]) c.tag = m[1].toLowerCase();
    else if (m[2]) c.id = m[2];
    else if (m[3]) c.classes.push(m[3]);
    else if (m[4]) c.attrs.push({ name: m[4], ...(m[5] ? { op: m[5], value: cssUnescape(m[6] ?? m[7] ?? m[8] ?? "") } : {}) });
    else if (m[9]) c.nots.push(parseCompound(m[9]));
    else if (m[10]) c.scope = true;
    rest = rest.slice(m[0].length);
  }
  return c;
}

function matchCompound(el: El, c: Compound, scope?: El): boolean {
  if (c.scope && el !== scope) return false;
  if (c.tag && el.tag !== c.tag) return false;
  if (c.id && el.id !== c.id) return false;
  if (!c.classes.every((k) => el.classList.contains(k))) return false;
  if (c.nots.some((n) => matchCompound(el, n))) return false;
  return c.attrs.every((a) => {
    const v = el.getAttribute(a.name);
    if (v === null) return false;
    if (!a.op) return true;
    return a.op === "^=" ? v.startsWith(a.value ?? "") : v === a.value;
  });
}

/** Split on a separator that is outside quotes: a quoted attribute value keeps its commas and spaces. */
function splitOutside(s: string, sep: RegExp): string[] {
  const out: string[] = [];
  let cur = "", quote = "", esc = false;
  for (const ch of s) {
    if (esc) { esc = false; cur += ch; }
    else if (ch === "\\") { esc = true; cur += ch; }
    else if (quote) { if (ch === quote) quote = ""; cur += ch; }
    else if (ch === '"' || ch === "'") { quote = ch; cur += ch; }
    else if (sep.test(ch)) { if (cur) out.push(cur); cur = ""; }
    else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

function matches(el: El, selector: string, scope?: El): boolean {
  checkSelector(selector);
  return splitOutside(selector, /,/).some((one) => {
    const parts: Compound[] = [];
    let child = false;
    for (const tok of splitOutside(one.trim(), /\s/)) {
      if (tok === ">") { child = true; continue; }
      parts.push({ ...parseCompound(tok), child });
      child = false;
    }
    if (!matchCompound(el, parts[parts.length - 1] as Compound, scope)) return false;
    let up = el.parent;
    for (let i = parts.length - 2; i >= 0; i--) {
      // parts[i + 1].child: this compound must be the direct parent of the one just matched.
      if ((parts[i + 1] as Compound).child) { if (!up || !matchCompound(up, parts[i] as Compound, scope)) return false; }
      else while (up && !matchCompound(up, parts[i] as Compound, scope)) up = up.parent;
      if (!up) return false;
      up = up.parent;
    }
    return true;
  });
}

export class El {
  parent: El | null = null;
  kids: (El | Txt)[] = [];
  attrs: Record<string, string> = {};
  listeners: Record<string, Handler[]> = {};
  disabled = false;
  selected = false;
  placeholder = "";
  scrolled: unknown[] = [];
  private val: string | undefined;
  readonly tag: string;
  constructor(tag: string) { this.tag = tag.toLowerCase(); }

  /**
   * DOM writes made since a test last set this to 0: every attribute set or removed (hidden and open too), every text
   * or class change, every node put in or taken out. A budget on this number is how a test says "touches only what
   * changed" without a clock.
   */
  static writes = 0;
  /** Like the browser, hidden and open are attributes too, so [hidden] and [open] selectors see them. */
  get hidden(): boolean { return "hidden" in this.attrs; }
  set hidden(v: boolean) { El.writes++; if (v) this.attrs.hidden = ""; else delete this.attrs.hidden; }
  get open(): boolean { return "open" in this.attrs; }
  set open(v: boolean) { El.writes++; if (v) this.attrs.open = ""; else delete this.attrs.open; }
  removeAttribute(k: string): void { El.writes++; delete this.attrs[k]; }
  hasAttribute(k: string): boolean { return k in this.attrs; }
  /** As the DOM: `force` sets or removes it; without it, flips. Returns whether it is there after. */
  toggleAttribute(k: string, force?: boolean): boolean { const on = force ?? !(k in this.attrs); if (on) { if (!(k in this.attrs)) this.setAttribute(k, ""); } else if (k in this.attrs) this.removeAttribute(k); return on; }
  get parentElement(): El | null { return this.parent; }
  get parentNode(): El | null { return this.parent; }
  /** Deep copy, listeners left behind, like the browser. */
  cloneNode(_deep?: boolean): El {
    const c = new El(this.tag);
    c.attrs = { ...this.attrs };
    for (const k of this.kids) c.append(k instanceof El ? k.cloneNode(true) : k.textContent);
    if (this.tplContent) c.tplContent = this.tplContent.cloneNode(true);
    return c;
  }
  /** A shadow root is a plain element here: what the page appends to it can be read back. */
  shadowRoot: El | null = null;
  attachShadow(_o?: unknown): El { this.shadowRoot = new El("#fragment"); return this.shadowRoot; }
  /** A template's content: set by the test, read by scripts as `template.content`. */
  tplContent?: El;
  focused = 0;
  /** The element that last took focus, as document.activeElement would say. */
  static active: El | null = null;
  focus(_o?: unknown): void { this.focused++; El.active = this; }
  /** Like the browser's: an image's src property is its attribute. */
  get src(): string { return this.attrs.src ?? ""; }
  set src(v: string) { El.writes++; this.attrs.src = String(v); }
  /** Like the browser's: the href property is the attribute. */
  get href(): string { return this.attrs.href ?? ""; }
  set href(v: string) { this.attrs.href = String(v); }
  get id(): string { return this.attrs.id ?? ""; }
  set id(v: string) { this.attrs.id = v; }
  get className(): string { return this.attrs.class ?? ""; }
  set className(v: string) { El.writes++; this.attrs.class = v; }
  get classList() {
    const get = () => this.className.split(/\s+/).filter(Boolean);
    // Like the browser's: a class list that ends up as it was is not a write.
    const put = (l: string[]) => { const v = l.join(" "); if (v !== this.className) this.className = v; };
    return {
      contains: (k: string) => get().includes(k),
      add: (k: string) => { if (!get().includes(k)) put([...get(), k]); },
      remove: (k: string) => put(get().filter((x) => x !== k)),
      toggle: (k: string, force?: boolean) => {
        const on = force === undefined ? !get().includes(k) : force;
        put(get().filter((x) => x !== k).concat(on ? [k] : []));
        return on;
      },
    };
  }
  /** Like the browser's: reading and writing dataset.fooBar reads and writes the data-foo-bar attribute. */
  get dataset(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(this.attrs)) {
      if (k.startsWith("data-")) out[k.slice(5).replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())] = v;
    }
    const attr = (k: string) => `data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
    return new Proxy(out, {
      set: (_t, k, v) => { this.attrs[attr(String(k))] = String(v); return true; },
      deleteProperty: (_t, k) => { delete this.attrs[attr(String(k))]; return true; },
    });
  }
  get tagName(): string { return this.tag.toUpperCase(); }
  get nextElementSibling(): El | null { const s = this.parent?.children ?? []; return s[s.indexOf(this) + 1] ?? null; }
  get offsetWidth(): number { return 0; }
  /** A template's children live in its content, a fragment, as in the browser (made on first read when the test did not set one). */
  get content(): El | string | undefined {
    if (this.tag === "template" && !this.tplContent) { const c = new El("#fragment"); c.append(...this.kids); this.tplContent = c; }
    return this.tplContent ?? this.attrs.content;
  }
  get firstChild(): El | Txt | null { return this.kids[0] ?? null; }
  get children(): El[] { return this.kids.filter((k): k is El => k instanceof El); }
  get textContent(): string { return this.kids.map((k) => k.textContent).join(""); }
  /** The element as markup, for a failing test to print: attributes as they stand, text unescaped. */
  get outerHTML(): string { return `<${this.tag}${Object.entries(this.attrs).map(([k, v]) => (v === "" ? ` ${k}` : ` ${k}="${v}"`)).join("")}>${this.kids.map((k) => (k instanceof El ? k.outerHTML : k.textContent)).join("")}</${this.tag}>`; }
  set textContent(v: string) { El.writes++; this.kids = []; if (v !== "") this.append(v); }

  /** Like the browser: a select only takes a value one of its options has, otherwise it ends up empty. */
  get value(): string {
    if (this.tag === "select") {
      if (this.val !== undefined) return this.val;
      const opts = this.children.filter((c) => c.tag === "option");
      return (opts.find((o) => o.selected) ?? opts[0])?.getAttribute("value") ?? "";
    }
    return this.val ?? this.attrs.value ?? "";
  }
  set value(v: string) {
    if (this.tag === "select") this.val = this.children.some((c) => c.tag === "option" && c.getAttribute("value") === v) ? v : "";
    else this.val = String(v);
  }

  /** Like the browser's: the markup is parsed and takes the place of what was there. */
  set innerHTML(html: string) { El.writes++; this.kids = []; this.append(...parseHtml(html).kids); }
  setAttribute(k: string, v: string): void { El.writes++; this.attrs[k] = String(v); }
  getAttribute(k: string): string | null { return k in this.attrs ? (this.attrs[k] as string) : null; }
  append(...xs: (El | Txt | string)[]): void {
    for (const x of xs) {
      // A fragment gives up its children, as a DocumentFragment does.
      if (x instanceof El && x.tag === "#fragment") { this.append(...[...x.kids]); continue; }
      const n = typeof x === "string" ? new Txt(x) : x;
      El.writes++;
      if (n.parent) n.parent.kids = n.parent.kids.filter((k) => k !== n);
      n.parent = this;
      this.kids.push(n);
    }
  }
  prepend(x: El): void { x.parent = this; this.kids.unshift(x); }
  appendChild<T extends El | Txt>(x: T): T { this.append(x); return x; }
  insertBefore(x: El | Txt, ref: El | Txt | null): void {
    if (x.parent) x.parent.kids = x.parent.kids.filter((k) => k !== x);
    x.parent = this;
    const at = ref ? this.kids.indexOf(ref) : -1;
    if (at < 0) this.kids.push(x); else this.kids.splice(at, 0, x);
  }
  after(...xs: (El | Txt | string)[]): void {
    const p = this.parent; if (!p) return;
    let at = p.kids.indexOf(this) + 1;
    for (const x of xs) { const n = typeof x === "string" ? new Txt(x) : x; if (n.parent) n.parent.kids = n.parent.kids.filter((k) => k !== n); n.parent = p; p.kids.splice(at++, 0, n); }
  }
  before(...xs: (El | Txt | string)[]): void {
    const p = this.parent; if (!p) return;
    for (const x of xs) { const n = typeof x === "string" ? new Txt(x) : x; if (n.parent) n.parent.kids = n.parent.kids.filter((k) => k !== n); n.parent = p; p.kids.splice(p.kids.indexOf(this), 0, n); }
  }
  replaceWith(...xs: (El | Txt | string)[]): void { this.after(...xs); this.remove(); }
  contains(x: unknown): boolean { for (let e = x as El | Txt | null; e; e = e.parent) if (e === this) return true; return false; }
  normalize(): void {}
  blur(): void {}
  get nodeType(): number { return 1; }
  get childNodes(): (El | Txt)[] { return this.kids; }
  /** Set by a test that needs a box: getBoundingClientRect returns it. */
  box = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  getBoundingClientRect() { return this.box; }
  /** Laid out unless a test says otherwise (`gone`): one rect, as a browser gives for a box on screen. */
  gone = false;
  getClientRects() { return this.gone ? [] : [this.box]; }
  style: Record<string, unknown> = { setProperty(k: string, v: string) { (this as Record<string, unknown>)[k] = v; } };
  replaceChildren(...xs: (El | Txt | string)[]): void { El.writes++; this.kids = []; this.append(...xs); }
  remove(): void { El.writes++; if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null; }
  all(): El[] {
    const out: El[] = [];
    // As in a browser, what a template holds is not in the tree (it is reached through .content). The page's own lens
    // stores (templates with an id) stay walkable until a harness moves them aside: many tests read them in place.
    const walk = (e: El) => { for (const k of e.kids) if (k instanceof El) { out.push(k); if (!(k.tag === "template" && !k.attrs.id)) walk(k); } };
    walk(this);
    return out;
  }
  matches(sel: string): boolean { return matches(this, sel); }
  querySelectorAll(sel: string): El[] { return this.all().filter((e) => matches(e, sel, this)); }
  querySelector(sel: string): El | null { return this.querySelectorAll(sel)[0] ?? null; }
  closest(sel: string): El | null {
    for (let e: El | null = this; e; e = e.parent) if (matches(e, sel)) return e;
    return null;
  }
  scrollIntoView(o?: unknown): void { this.scrolled.push(o); }
  /** Every element a script has clicked by calling click(), in order: how a test sees a download being started. */
  static clicked: El[] = [];
  click(): void { El.clicked.push(this); void this.fire("click"); }
  addEventListener(type: string, fn: Handler): void { (this.listeners[type] ??= []).push(fn); }
  removeEventListener(type: string, fn: Handler): void { const l = this.listeners[type]; if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); } }
  /** Fire an event here and let it bubble. Resolves when every (possibly async) handler has finished. */
  async fire(type: string, init: Partial<FakeEvent> = {}): Promise<FakeEvent> {
    let stopped = false;
    const e: FakeEvent = { type, target: this, defaultPrevented: false, preventDefault() { e.defaultPrevented = true; }, stopPropagation() { stopped = true; }, ...init };
    for (let at: El | null = this; at && !stopped; at = at.parent) {
      for (const fn of at.listeners[type] ?? []) await fn(e);
    }
    return e;
  }
}

/** Build a tree: h("a", { "data-goto": "trail" }, "text", child). */
export function h(tag: string, attrs: Record<string, string> = {}, ...kids: (El | string)[]): El {
  const e = new El(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
}

export class Doc {
  /** The root: events bubble up to it, as they do to `document`. */
  root = new El("#document");
  head = new El("head");
  body = new El("body");
  documentElement = new El("html");
  constructor() { this.root.append(this.head, this.body); El.active = null; }
  get activeElement(): El | null { return El.active && this.root.contains(El.active) ? El.active : this.body; }
  createElement(tag: string): El { return new El(tag); }
  createElementNS(_ns: string, tag: string): El { return new El(tag); }
  /** Text nodes under a root, in order: all the ask script uses a TreeWalker for. */
  createTreeWalker(root: El, _what?: number) {
    const out: Txt[] = [];
    const walk = (e: El) => { for (const k of e.kids) { if (k instanceof El) walk(k); else out.push(k); } };
    walk(root);
    let i = 0;
    return { nextNode: () => out[i++] ?? null };
  }
  getElementById(id: string): El | null { return this.root.all().find((e) => e.id === id) ?? null; }
  querySelector(sel: string): El | null { return this.root.querySelector(sel); }
  querySelectorAll(sel: string): El[] { return this.root.querySelectorAll(sel); }
  addEventListener(type: string, fn: Handler): void { this.root.addEventListener(type, fn); }
  removeEventListener(type: string, fn: Handler): void { this.root.removeEventListener(type, fn); }
}

const VOID = new Set(["br", "hr", "img", "input", "meta", "link"]);
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|#39);/g, (_m, k: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[k] as string);

/**
 * The renderer's own HTML as a fake tree, so a test runs the page script against the real markup, not a hand-built copy.
 * Covers what the renderer writes: double-quoted or bare attributes, self-closing and void tags, the five entities.
 */
export function parseHtml(html: string): El {
  const root = new El("div");
  const stack: El[] = [root];
  const re = /<!--[\s\S]*?-->|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1] as El;
    if (m[1]) { const at = stack.map((e) => e.tag).lastIndexOf(m[1].toLowerCase()); if (at > 0) stack.length = at; }
    else if (m[2]) {
      const e = new El(m[2]);
      for (const a of (m[3] ?? "").matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) e.setAttribute(a[1] as string, decode(a[2] ?? ""));
      top.append(e);
      if (!m[4] && !VOID.has(e.tag)) stack.push(e);
    } else if (m[5] !== undefined) top.append(decode(m[5]));
  }
  return root;
}

/** localStorage stand-in. `reads` and `writes` record every key touched, so a test can show a key was read once. */
export class FakeStorage {
  reads: string[] = [];
  writes: string[] = [];
  private m: Map<string, string>;
  constructor(init: Record<string, string> = {}) { this.m = new Map(Object.entries(init)); }
  getItem(k: string): string | null { this.reads.push(k); return this.m.get(k) ?? null; }
  setItem(k: string, v: string): void { this.writes.push(k); this.m.set(k, String(v)); }
  removeItem(k: string): void { this.m.delete(k); }
  clear(): void { this.m.clear(); }
  /** Read without recording. */
  get(k: string): string | undefined { return this.m.get(k); }
  keys(): string[] { return [...this.m.keys()]; }
}

// Every harness that runs a page script gets the browser's CSS.escape, whichever globals it hands the script.
(globalThis as { CSS?: unknown }).CSS ??= { escape: cssEscape };
