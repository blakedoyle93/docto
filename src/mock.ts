// Mock parser: screens (author HTML, allowlisted) plus press-traces (flow fences) inside one `mock` record.
// Pure. Safety is an allowlist of tags and attributes, checked here; the viewer adds sandbox and CSP on top.
import { parseFlow, type Flow } from "./flow.js";

export interface MockScreen { id: string; html: string }
export interface MockTrace { id: string; source: string; flow: Flow }
export interface MockData { start: string; screens: MockScreen[]; traces: MockTrace[] }

export const MAX_SCREENS = 6;
export const MAX_SCREEN_BYTES = 4096;

const TAGS = new Set([
  "h1", "h2", "h3", "h4", "p", "div", "span", "section", "header", "footer", "nav", "main", "ul", "ol", "li",
  "a", "button", "label", "input", "textarea", "select", "option", "img", "table", "thead", "tbody", "tr", "th", "td",
  "strong", "em", "small", "hr", "br", "style",
]);
const ATTRS = new Set([
  "class", "type", "name", "placeholder", "value", "alt", "src", "href", "title", "for", "disabled", "checked",
  "selected", "rows", "cols", "colspan", "rowspan", "role", "data-go", "data-sends",
]);
const ID = /^[A-Za-z][\w-]*$/;

/** Tag-by-tag check of one screen. Returns messages (no line numbers, caller prefixes the screen). */
export function checkScreenHtml(html: string): string[] {
  const out: string[] = [];
  if (Buffer.byteLength(html) > MAX_SCREEN_BYTES) out.push(`longer than ${MAX_SCREEN_BYTES} bytes`);
  if (html.includes("<!")) out.push("comments, doctype and CDATA are not allowed");
  let styleBody = "";
  const tagRe = /<\s*(\/?)\s*([A-Za-z][\w-]*)([^>]*)>/g;
  let m: RegExpExecArray | null;
  let last = 0;
  let inStyle = false;
  let h1 = false;
  while ((m = tagRe.exec(html))) {
    if (inStyle) styleBody += html.slice(last, m.index);
    last = tagRe.lastIndex;
    const close = m[1] === "/";
    const name = (m[2] as string).toLowerCase();
    const rest = m[3] as string;
    if (!TAGS.has(name)) {
      out.push(`<${name}> is not allowed`);
      continue;
    }
    if (name === "style") {
      inStyle = !close;
      continue;
    }
    if (close) continue;
    if (name === "h1") h1 = true;
    // attributes
    const attrRe = /([^\s=/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    const seen: Record<string, string> = {};
    let a: RegExpExecArray | null;
    const cleaned = rest.replace(/\/\s*$/, "");
    while ((a = attrRe.exec(cleaned))) {
      const an = (a[1] as string).toLowerCase();
      const av = a[2] ?? a[3] ?? a[4] ?? "";
      seen[an] = av;
      if (an.startsWith("aria-")) continue;
      if (!ATTRS.has(an)) {
        out.push(`<${name}> attribute "${an}" is not allowed`);
        continue;
      }
      if (an === "href" && !(name === "a" && av === "#")) out.push(`href must be "#" on <a>`);
      if (an === "src" && !(name === "img" && /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(av))) out.push(`<${name}> src must be a data:image base64 url on <img>`);
    }
    for (const an of ["data-go", "data-sends"]) {
      if (an in seen && !(name === "button" || (name === "a" && seen["href"] === "#"))) out.push(`${an} is only allowed on <button> or <a href="#">`);
    }
    if (name === "img" && !seen["alt"]) out.push("<img> needs alt text");
  }
  if (inStyle) out.push("<style> is not closed");
  if (styleBody) {
    if (/@import|expression\s*\(|behavior\s*:|\\|<\s*\//.test(styleBody)) out.push("css: @import, expression, behavior and backslashes are not allowed");
    for (const u of styleBody.matchAll(/url\s*\(\s*([^)]*)\)/gi)) {
      if (!/^["']?data:image\//i.test((u[1] as string).trim())) out.push("css: url() may only point at data:image");
    }
  }
  if (!h1) out.push("needs an <h1>");
  return [...new Set(out)];
}

export interface FenceIn { lang: string; meta: string; value: string }
export type MockResult = { ok: true; mock: MockData } | { ok: false; errors: string[] };

/** data-sends ids in a mock's screens that are not flows in it. A valid doc has each of these naming a diagram record. */
export function externalSends(mock: MockData): string[] {
  const out = new Set<string>();
  for (const s of mock.screens) {
    for (const m of s.html.matchAll(/data-sends\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const t = (m[1] ?? m[2]) as string;
      if (!mock.traces.some((x) => x.id === t)) out.add(t);
    }
  }
  return [...out];
}

/** With deferExternal, a data-sends target that is not a flow is left for the caller to check against the doc's diagram records. */
export function parseMock(fences: FenceIn[], start: string | undefined, deferExternal = false): MockResult {
  const errors: string[] = [];
  const screens: MockScreen[] = [];
  const traces: MockTrace[] = [];
  for (const f of fences) {
    const id = f.meta.trim();
    if (f.lang !== "screen" && f.lang !== "flow") {
      errors.push(`unknown fence "${f.lang}", use \`\`\`screen ID or \`\`\`flow ID`);
      continue;
    }
    if (!ID.test(id)) {
      errors.push(`${f.lang} fence needs an id, e.g. \`\`\`${f.lang} login`);
      continue;
    }
    if (screens.some((s) => s.id === id) || traces.some((t) => t.id === id)) {
      errors.push(`duplicate id "${id}"`);
      continue;
    }
    if (f.lang === "screen") {
      for (const msg of checkScreenHtml(f.value)) errors.push(`screen ${id}: ${msg}`);
      screens.push({ id, html: f.value });
    } else {
      const r = parseFlow(f.value);
      if (r.ok) traces.push({ id, source: f.value, flow: r.flow });
      else for (const e of r.errors) errors.push(`flow ${id}, line ${e.line}: ${e.message}`);
    }
  }
  if (screens.length === 0) errors.push("needs at least one ```screen fence");
  if (screens.length > MAX_SCREENS) errors.push(`${screens.length} screens, the limit is ${MAX_SCREENS}`);
  if (!start) errors.push(`needs a "start" attribute naming the first screen`);
  else if (!screens.some((s) => s.id === start)) errors.push(`start "${start}" is not a screen`);
  for (const s of screens) {
    for (const m of s.html.matchAll(/data-go\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const t = (m[1] ?? m[2]) as string;
      if (!screens.some((x) => x.id === t)) errors.push(`screen ${s.id}: data-go "${t}" is not a screen`);
    }
    for (const m of s.html.matchAll(/data-sends\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const t = (m[1] ?? m[2]) as string;
      if (!deferExternal && !traces.some((x) => x.id === t)) errors.push(`screen ${s.id}: data-sends "${t}" is not a flow in this mock`);
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, mock: { start: start as string, screens, traces } };
}
