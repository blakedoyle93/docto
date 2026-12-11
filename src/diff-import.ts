// `docto diff-import <doc.md> <page.md> [--json]`: what colleagues changed in a copy of the doc kept elsewhere (a Notion
// page the agent fetched as Markdown, a Confluence or Google Docs export). The page goes through the rules importer
// (import.ts) in memory, its records are matched to the doc's, and the ones whose text differs are listed: id, the
// doc's text, the page's. Nothing is written: the agent files each change as a pending edit with set, so the person
// reviews it like any other. No network, and no record or status is ever read from the page as anything but text.
import { basename } from "node:path";
import { CMD } from "./brand.js";
import { IMPORT_LIMITS, importDocs, SOURCE_ID } from "./import.js";
import { LIMITS } from "./limits.js";
import { readRegular } from "./out-file.js";
import { parseDoc } from "./parse.js";
import { formatError, plainMsg, type DocRecord } from "./records.js";

export interface DiffChange {
  id: string;
  type: string;
  /** The doc's text, as written. */
  old: string;
  /** The page's text for it, without the export's dressing (a **Decision:** label, a closing Source: line). */
  new: string;
  /** How the page's paragraph was tied to the record: the same id (a doc made by docto import), or most words shared. */
  by: "id" | "words";
}
export interface DiffResult {
  changed: DiffChange[];
  /** Page text that matches no record: new paragraphs, and lines the export writes itself (a Created line). */
  added: { text: string }[];
  /** Records the page has no text for: cut there, or never exported (hidden records). */
  missing: string[];
  unchanged: number;
}
export type DiffOutcome = ({ ok: true } & DiffResult) | { ok: false; errors: string[] };

/** The most pairs the word match compares; past it, unmatched paragraphs stay unmatched (each is still listed). */
const MAX_PAIRS = 250_000;
const MIN_SHARE = 0.5;

const nl = (s: string) => s.replace(/\r\n?/g, "\n");
const paragraphs = (s: string) => nl(s).split("\n\n").map((p) => p.trim()).filter(Boolean);

/** A leading bold label the export writes (**Risk:**, **Decision: Name (made):**, **Label.**): its end, or 0. One scan. */
function labelEnd(p: string): number {
  if (!p.startsWith("**")) return 0;
  const close = p.indexOf("**", 2);
  if (close < 3 || close > 200) return 0;
  const last = p[close - 1];
  return last === ":" || last === "." ? close + 2 : 0;
}

/** The page's text for a record, as the record would hold it: no leading label, no closing "Source: ..." paragraph. */
function undress(body: string): string {
  const ps = paragraphs(body);
  if (ps.length === 0) return "";
  const first = ps[0] as string;
  const cut = labelEnd(first);
  if (cut) ps[0] = first.slice(cut).trim();
  if (ps.length > 1 && (ps[ps.length - 1] as string).startsWith("Source:")) ps.pop();
  return ps.filter(Boolean).join("\n\n");
}

/** Text as compared: links as their words, no emphasis marks, one space. Single passes, no backtracking pattern. */
function plain(s: string): string {
  let out = "";
  let i = 0;
  let links = true;
  while (i < s.length) {
    const c = s[i] as string;
    if (c === "[" && links) {
      const close = s.indexOf("](", i + 1);
      if (close < 0) links = false;
      const end = close > i ? s.indexOf(")", close + 2) : -1;
      const nlAt = s.indexOf("\n", i);
      if (close > i && end > close && (nlAt < 0 || nlAt > end)) { out += s.slice(i + 1, close); i = end + 1; continue; }
    }
    if (c === "*" || c === "`" || c === "~" || c === ">") { i++; continue; }
    out += c;
    i++;
  }
  return out.replace(/\s+/g, " ").trim();
}

/** Words as compared: letters and digits only, so "minutes." and "minutes," are one word. */
const words = (s: string) => new Set(plain(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
function share(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let both = 0;
  for (const w of a) if (b.has(w)) both++;
  return both / (a.size + b.size - both);
}

/** The pure half: doc text and page text in, the changes out. `pageName` names the page in the importer's source line. */
export function diffImport(docText: string, docFile: string, pageText: string, pageName: string): DiffOutcome {
  const { doc, errors } = parseDoc(docText, docFile);
  if (errors.length) return { ok: false, errors: [...errors.slice(0, 20).map(formatError), `${errors.length} error${errors.length === 1 ? "" : "s"} in the doc, fix them first`] };
  if (pageText.length > IMPORT_LIMITS.chars) return { ok: false, errors: [`the page is over ${IMPORT_LIMITS.chars.toLocaleString("en-US")} characters`] };
  const imp = importDocs({ pages: [{ rel: pageName, text: pageText }], csvs: [], source: pageName, now: new Date("2000-01-01T12:00:00Z") });
  if (!imp.ok) return { ok: false, errors: imp.errors.map((e) => `the page: ${e}`) };
  const got = parseDoc(imp.source, pageName);
  if (got.errors.length) return { ok: false, errors: ["the page could not be read as a doc: nothing compared"] };

  // Records a reader can see in a copy; the import's own source record is not page text.
  const mine = doc.records.filter((r) => r.visibility !== "hidden" && r.id !== SOURCE_ID);
  const theirs = got.doc.records.filter((r) => r.id !== SOURCE_ID).map((r) => ({ r, text: undress(r.body) })).filter((x) => x.text !== "");
  const keyOf = (s: string) => plain(s);
  const used = new Set<number>();
  const pair = new Map<DocRecord, { text: string; by: DiffChange["by"] } | null>();

  // 1. The same text (whole, or its first paragraph when the page added one): unchanged.
  const byKey = new Map<string, number[]>();
  theirs.forEach((x, k) => { const key = keyOf(x.text); byKey.set(key, [...(byKey.get(key) ?? []), k]); });
  for (const r of mine) {
    const keys = [keyOf(r.body), keyOf(paragraphs(r.body)[0] ?? "")];
    for (const key of keys) {
      const k = (byKey.get(key) ?? []).find((j) => !used.has(j));
      if (k !== undefined) { used.add(k); pair.set(r, null); break; }
    }
  }
  // 2. The same id (a doc made by docto import keeps the page's i-N ids while the layout holds).
  for (const r of mine) {
    if (pair.has(r)) continue;
    const k = theirs.findIndex((x, j) => !used.has(j) && x.r.id === r.id);
    if (k >= 0) { used.add(k); pair.set(r, { text: (theirs[k] as { text: string }).text, by: "id" }); }
  }
  // 3. Most words shared, best pairs first.
  const restMine = mine.filter((r) => !pair.has(r));
  const restTheirs = theirs.map((_x, k) => k).filter((k) => !used.has(k));
  if (restMine.length * restTheirs.length <= MAX_PAIRS) {
    const wm = restMine.map((r) => words(r.body));
    const wt = new Map(restTheirs.map((k) => [k, words((theirs[k] as { text: string }).text)]));
    const cands: { a: number; k: number; s: number }[] = [];
    restMine.forEach((_r, a) => { for (const k of restTheirs) { const s = share(wm[a] as Set<string>, wt.get(k) as Set<string>); if (s >= MIN_SHARE) cands.push({ a, k, s }); } });
    cands.sort((x, y) => y.s - x.s || x.a - y.a || x.k - y.k);
    const taken = new Set<number>();
    for (const c of cands) {
      if (taken.has(c.a) || used.has(c.k)) continue;
      taken.add(c.a);
      used.add(c.k);
      pair.set(restMine[c.a] as DocRecord, { text: (theirs[c.k] as { text: string }).text, by: "words" });
    }
  }

  const changed: DiffChange[] = [];
  let unchanged = 0;
  const missing: string[] = [];
  for (const r of mine) {
    if (!pair.has(r)) { missing.push(r.id); continue; }
    const p = pair.get(r);
    if (!p || keyOf(p.text) === keyOf(r.body)) { unchanged++; continue; }
    changed.push({ id: r.id, type: r.type, old: nl(r.body).trim(), new: p.text, by: p.by });
  }
  // The lines the export writes itself (under the title, under a decision) are not anyone's new text.
  const exportLine = (t: string) => { const q = plain(t); return (q.startsWith("Created ") && q.length <= 20) || (q.startsWith("Decided on ") && q.length <= 160); };
  const added = theirs.filter((x, k) => !used.has(k) && !exportLine(x.text)).map((x) => ({ text: x.text }));
  return { ok: true, changed, added, missing, unchanged };
}

const oneLine = (s: string, max: number) => {
  const t = plainMsg(s.replace(/\s+/g, " ").trim());
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/** `docto diff-import <doc.md> <page.md> [--json]`. Changes on stdout (one JSON line with --json); counts on stderr. */
export function diffImportCmd(args: string[], io: { out?: (s: string) => void; err?: (s: string) => void } = {}): number {
  const out = io.out ?? ((s: string) => { process.stdout.write(s); });
  const err = io.err ?? ((s: string) => { process.stderr.write(s); });
  const usage = `usage: ${CMD} diff-import <doc.md> <page.md> [--json]\n`;
  const files: string[] = [];
  let json = false;
  for (const a of args) {
    if (a === "--json") json = true;
    else if (a.startsWith("-") && a.length > 1) { err(`unknown flag ${plainMsg(a).slice(0, 40)}\n${usage}`); return 1; }
    else files.push(a);
  }
  if (files.length !== 2) { err(usage); return 1; }
  const [docFile, pageFile] = files as [string, string];
  const d = readRegular(docFile, LIMITS.docChars * 4);
  if (!d.ok) { err(`Cannot read ${plainMsg(docFile)}: ${d.error}\n`); return 1; }
  const p = readRegular(pageFile, IMPORT_LIMITS.chars * 4);
  if (!p.ok) { err(`Cannot read ${plainMsg(pageFile)}: ${p.error}\n`); return 1; }
  const r = diffImport(d.text, docFile, p.text, basename(pageFile));
  if (!r.ok) { for (const e of r.errors) err(`${plainMsg(e)}\n`); err("Nothing compared.\n"); return 1; }
  if (json) out(`${JSON.stringify({ changed: r.changed, added: r.added, missing: r.missing, unchanged: r.unchanged })}\n`);
  else {
    for (const c of r.changed) out(`${plainMsg(c.id)} (${c.type}, matched by ${c.by})\n  was: ${oneLine(c.old, 400)}\n  now: ${oneLine(c.new, 400)}\n`);
    for (const a of r.added) out(`page only: ${oneLine(a.text, 120)}\n`);
    if (r.missing.length) out(`not on the page: ${r.missing.map(plainMsg).join(", ")}\n`);
  }
  err(`${r.changed.length} changed, ${r.unchanged} unchanged, ${r.added.length} page-only paragraph${r.added.length === 1 ? "" : "s"}, ${r.missing.length} record${r.missing.length === 1 ? "" : "s"} not on the page. Nothing written: file each change as a pending edit (${CMD} set <doc.md> <id> text=...)\n`);
  return 0;
}
