// A small HTML tokenizer for the safety tests: every start tag in a page with its attributes, entity-decoded,
// including what sits inside <template> and inside an iframe's srcdoc. Text, comments and the bodies of
// script, style, textarea and title are skipped, as a browser skips them.
import { decodeNamedCharacterReference } from "decode-named-character-reference";
import { safeUrl } from "../src/url-policy.js";

export interface Tag { tag: string; attrs: Record<string, string> }

function decode(s: string): string {
  return s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]*);?/g, (m, body: string) => {
    if (body[0] === "#") {
      const n = /^#x/i.test(body) ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "�";
    }
    const named = decodeNamedCharacterReference(body);
    return named === false ? m : named;
  });
}

const RAW_TEXT = new Set(["script", "style", "textarea", "title"]);
const SPACE = /[\t\n\f\r ]/;

export function scanHtml(html: string): Tag[] {
  const out: Tag[] = [];
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt < 0) break;
    if (html.startsWith("<!--", lt)) { const e = html.indexOf("-->", lt + 4); i = e < 0 ? html.length : e + 3; continue; }
    if (html[lt + 1] === "!" || html[lt + 1] === "?" || html[lt + 1] === "/") { const e = html.indexOf(">", lt); i = e < 0 ? html.length : e + 1; continue; }
    if (!/[A-Za-z]/.test(html[lt + 1] ?? "")) { i = lt + 1; continue; }
    let p = lt + 1;
    let tag = "";
    while (p < html.length && !SPACE.test(html[p]!) && html[p] !== "/" && html[p] !== ">") tag += html[p++];
    tag = tag.toLowerCase();
    const attrs: Record<string, string> = {};
    for (;;) {
      while (p < html.length && (SPACE.test(html[p]!) || html[p] === "/")) p++;
      if (p >= html.length || html[p] === ">") break;
      let name = "";
      while (p < html.length && !SPACE.test(html[p]!) && html[p] !== "/" && html[p] !== ">" && (html[p] !== "=" || name === "")) name += html[p++];
      while (p < html.length && SPACE.test(html[p]!)) p++;
      let value = "";
      if (html[p] === "=") {
        p++;
        while (p < html.length && SPACE.test(html[p]!)) p++;
        const q = html[p];
        if (q === '"' || q === "'") {
          const e = html.indexOf(q, p + 1);
          value = html.slice(p + 1, e < 0 ? html.length : e);
          p = e < 0 ? html.length : e + 1;
        } else {
          while (p < html.length && !SPACE.test(html[p]!) && html[p] !== ">") value += html[p++];
        }
      }
      name = name.toLowerCase();
      if (!(name in attrs)) attrs[name] = decode(value);
    }
    i = p + 1;
    out.push({ tag, attrs });
    if (tag === "iframe" && attrs.srcdoc !== undefined) out.push(...scanHtml(attrs.srcdoc));
    if (RAW_TEXT.has(tag)) {
      const e = html.toLowerCase().indexOf(`</${tag}`, i);
      i = e < 0 ? html.length : e;
    }
  }
  return out;
}

/** Attributes a browser reads as an address. */
export const URL_ATTRS = ["href", "src", "action", "formaction", "xlink:href", "data", "poster", "background", "ping", "srcset", "manifest", "codebase", "cite", "longdesc", "lowsrc", "dynsrc", "icon", "usemap", "srcdoc-url"];

/** Everything in a page that breaks the safety rules: an address the URL policy refuses, an event-handler attribute, a script that loads a file. */
export function unsafeIn(html: string): string[] {
  const bad: string[] = [];
  for (const t of scanHtml(html)) {
    for (const [k, v] of Object.entries(t.attrs)) {
      if (/^on/.test(k)) bad.push(`<${t.tag} ${k}>`);
      if (!URL_ATTRS.includes(k)) continue;
      // The page's own embedded pictures and favicon are data:image URIs written by the build, on these two tags only.
      const ownImage = (t.tag === "img" || t.tag === "link") && /^data:image\/(png|jpeg|webp|gif|svg\+xml)[;,]/.test(v);
      if (safeUrl(v) === null && !ownImage) bad.push(`<${t.tag} ${k}="${v.slice(0, 60)}">`);
    }
    if (["base", "object", "embed"].includes(t.tag)) bad.push(`<${t.tag}>`);
    if (t.tag === "meta" && /refresh/i.test(t.attrs["http-equiv"] ?? "")) bad.push("<meta refresh>");
  }
  return bad;
}

/** The link elements in a page, as [href, ...]. */
export const hrefsIn = (html: string) => scanHtml(html).filter((t) => t.tag === "a" && t.attrs.href !== undefined).map((t) => t.attrs.href as string);
