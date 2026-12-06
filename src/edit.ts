// Deterministic doc edits: insert records, add sections. Pure text in, text out; every edit is
// re-parsed before it is returned, so a result that would fail `supdoc check` is never produced.
import { parseDoc } from "./parse.js";
import { AUDIENCES, DEPTHS, type Audience, type DocRecord } from "./records.js";

export type EditResult = { ok: true; source: string; id: string; at: number } | { ok: false; errors: string[] };

const ID = /^[A-Za-z][\w-]*$/;
const eol = (src: string) => (src.includes("\r\n") ? "\r\n" : "\n");
const fail = (...errors: string[]): EditResult => ({ ok: false, errors });

/** `k=v`, quoted when the value needs it. Returns null for values that cannot be quoted. */
function attr(k: string, v: string): string | null {
  if (v.includes('"') || v.includes("\n")) return null;
  return /^[\w.,:@/#-]+$/.test(v) ? `${k}=${v}` : `${k}="${v}"`;
}

function attrs(pairs: [string, string | undefined][]): { text: string } | { error: string } {
  const out: string[] = [];
  for (const [k, v] of pairs) {
    if (v === undefined || v === "") continue;
    const a = attr(k, v);
    if (a === null) return { error: `${k}: quotes and newlines are not allowed in an attribute` };
    out.push(a);
  }
  return { text: out.join(" ") };
}

function freeId(prefix: string, section: string, taken: Set<string>): string {
  for (let n = 1; ; n++) {
    const id = `${prefix}-${section}-${n}`;
    if (!taken.has(id)) return id;
  }
}

function load(src: string, file: string) {
  const { doc, errors } = parseDoc(src, file);
  return { doc, errors: errors.map((e) => `${e.file}:${e.line}: ${e.message}`) };
}

/** Insert a finished block into the file after record `after`, else at the end of `section`. */
function insertBlock(src: string, file: string, section: string, after: string | undefined, block: string[], newId: string): EditResult {
  const { doc, errors } = load(src, file);
  if (errors.length) return fail("fix these first:", ...errors);
  if (!doc.sections.some((s) => s.id === section)) return fail(`section "${section}" is not declared in frontmatter`);
  let anchor: DocRecord | undefined;
  if (after !== undefined) {
    anchor = doc.records.find((r) => r.id === after);
    if (!anchor) return fail(`--after: no record "${after}"`);
  } else {
    const inSection = doc.records.filter((r) => r.section === section);
    anchor = inSection[inSection.length - 1] ?? doc.records[doc.records.length - 1];
  }
  const nl = eol(src);
  const lines = src.split(/\r?\n/);
  if (lines[lines.length - 1] === "") lines.pop();
  const at = anchor ? anchor.endLine : lines.length;
  lines.splice(at, 0, "", ...block);
  const next = lines.join(nl) + nl;
  const check = load(next, file);
  if (check.errors.length) return fail("the edit would break the doc, nothing written:", ...check.errors);
  return { ok: true, source: next, id: newId, at: at + 2 };
}

export interface AddChart {
  section: string; after?: string; id?: string; kind?: string; x: string; y: string; unit: string;
  caption: string; csv: string; source?: string; depth?: string; audience?: string;
}

export function addChart(src: string, file: string, o: AddChart): EditResult {
  const { doc } = load(src, file);
  const id = o.id ?? freeId("chart", o.section, new Set(doc.records.map((r) => r.id)));
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  const a = attrs([
    ["id", id], ["section", o.section], ["audience", o.audience ?? AUDIENCES.join(",")], ["depth", o.depth ?? "summary"],
    ["kind", o.kind ?? "bar"], ["x", o.x], ["y", o.y], ["unit", o.unit], ["source", o.source], ["caption", o.caption], ["status", "pending"],
  ]);
  if ("error" in a) return fail(a.error);
  const csv = o.csv.replace(/\\n/g, "\n").trim();
  if (csv.includes("```")) return fail("csv must not contain code fences");
  return insertBlock(src, file, o.section, o.after, [`:::chart{${a.text}}`, "```csv", ...csv.split("\n"), "```", ":::"], id);
}

export interface AddSummary { section: string; after?: string; id?: string; lens: string; text: string; depth?: string }

export function addSummary(src: string, file: string, o: AddSummary): EditResult {
  if (!(AUDIENCES as readonly string[]).includes(o.lens)) return fail(`--lens must be one of ${AUDIENCES.join(", ")}`);
  if (o.depth !== undefined && !(DEPTHS as readonly string[]).includes(o.depth)) return fail(`--depth must be one of ${DEPTHS.join(", ")}`);
  if (!o.text.trim()) return fail("--text is empty");
  const { doc } = load(src, file);
  const id = o.id ?? freeId("sum", o.section, new Set(doc.records.map((r) => r.id)));
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  const a = attrs([["id", id], ["section", o.section], ["audience", o.lens as Audience], ["depth", o.depth ?? "summary"], ["lens", o.lens], ["status", "pending"]]);
  if ("error" in a) return fail(a.error);
  const text = o.text.replace(/\\n/g, "\n").trim();
  return insertBlock(src, file, o.section, o.after, [`:::summary{${a.text}}`, ...text.split("\n"), ":::"], id);
}

export interface AddSection { id: string; title: string; after?: string }

/** Add an entry to the frontmatter `sections` list (block style only). Touches no other line. */
export function addSection(src: string, file: string, o: AddSection): EditResult {
  if (!ID.test(o.id)) return fail(`bad section id "${o.id}"`);
  if (!o.title.trim() || /[\r\n]/.test(o.title)) return fail("--title is empty or has a newline");
  const before = load(src, file);
  if (before.errors.length) return fail("fix these first:", ...before.errors);
  if (before.doc.sections.some((s) => s.id === o.id)) return fail(`section "${o.id}" already exists`);
  const nl = eol(src);
  const lines = src.split(/\r?\n/);
  if (lines[0] !== "---") return fail("doc has no frontmatter, so no sections list to add to");
  const end = lines.indexOf("---", 1);
  const head = lines.findIndex((l, i) => i > 0 && i < end && /^sections:\s*$/.test(l));
  if (head < 0) return fail('frontmatter has no block-style "sections:" list (flow style is not supported)');
  const starts: number[] = [];
  let listEnd = head + 1;
  for (let i = head + 1; i < end; i++) {
    const l = lines[i] as string;
    if (/^\s*- /.test(l)) { starts.push(i); listEnd = i + 1; }
    else if (/^\s+\S/.test(l)) listEnd = i + 1;
    else break;
  }
  if (!starts.length) return fail("sections list is empty or not block style");
  let at = listEnd;
  if (o.after !== undefined) {
    const idx = before.doc.sections.findIndex((s) => s.id === o.after);
    if (idx < 0) return fail(`--after: no section "${o.after}"`);
    const nextStart = starts[idx + 1];
    at = nextStart ?? listEnd;
  }
  const indent = /^(\s*)- /.exec(lines[starts[0] as number] as string)?.[1] ?? "  ";
  const title = /[:#'"{}[\],&*!|>%@`]|^\s|\s$/.test(o.title) ? JSON.stringify(o.title) : o.title;
  lines.splice(at, 0, `${indent}- id: ${o.id}`, `${indent}  title: ${title}`);
  const next = lines.join(nl);
  const check = load(next, file);
  if (check.errors.length) return fail("the edit would break the doc, nothing written:", ...check.errors);
  return { ok: true, source: next, id: o.id, at: at + 1 };
}

/** Small insert-only diff for --dry-run: two lines of context, then the added lines. */
export function previewInsert(before: string, after: string): string {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const added = b.length - a.length;
  const out = [`@@ line ${i + 1}, +${added} @@`];
  for (let k = Math.max(0, i - 2); k < i; k++) out.push(` ${b[k]}`);
  for (let k = i; k < i + added; k++) out.push(`+${b[k]}`);
  return out.join("\n");
}
