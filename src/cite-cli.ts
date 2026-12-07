// `docto cite-check <doc> [--repos name=path ...] [--strict] [--dry-run]`: check every code citation in a doc against
// the code, record the excerpt hash of the ones not seen before, and report the ones that changed since.
import { lstatSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { CMD } from "./brand.js";
import { CITE_HASH, CITE_ON, HARD, SOFT, baselineValue, checkCites, repoResolver, type CiteResult } from "./cite.js";
import { today } from "./decisions.js";
import { setAttr } from "./edit.js";
import { LIMITS } from "./limits.js";
import { parseDoc } from "./parse.js";
import { formatError } from "./records.js";
import { writeWithUndo } from "./undo.js";

const clean = (s: string): string => [...s].map((ch) => { const c = ch.charCodeAt(0); return c < 32 || (c >= 127 && c <= 159) || c === 0x2028 || c === 0x2029 || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) ? "?" : ch; }).join("");

export function citeCheckCmd(args: string[], out: (s: string) => void = (s) => process.stdout.write(s), err: (s: string) => void = (s) => process.stderr.write(s)): number {
  const usage = `usage: ${CMD} cite-check <doc.md> [--repos name=path ...] [--strict] [--dry-run]\n`;
  let strict = false;
  let dry = false;
  let file: string | undefined;
  const given: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--strict") strict = true;
    else if (a === "--dry-run") dry = true;
    else if (a === "--repos") {
      let took = 0;
      while (i + 1 < args.length && !(args[i + 1] as string).startsWith("-") && (args[i + 1] as string).includes("=") && Object.keys(given).length < 40) {
        const kv = args[++i] as string;
        const eq = kv.indexOf("=");
        const name = kv.slice(0, eq);
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(name) || name === "__proto__" || eq === kv.length - 1) { err(`--repos takes name=path (a name of letters, digits, - and _): got "${clean(kv).slice(0, 60)}"\n`); return 1; }
        given[name] = kv.slice(eq + 1);
        took++;
      }
      if (!took) { err(`--repos needs name=path\n${usage}`); return 1; }
    } else if (a.startsWith("-")) { err(`unknown flag ${clean(a).slice(0, 40)}\n${usage}`); return 1; }
    else if (file === undefined) file = a;
    else { err(`one doc at a time\n${usage}`); return 1; }
  }
  if (!file) { err(usage); return 1; }
  let source: string;
  try {
    const st = lstatSync(file);
    if (!st.isFile()) throw new Error("not a regular file");
    if (st.size > LIMITS.docChars) throw new Error(`over the doc size limit of ${LIMITS.docChars.toLocaleString("en-US")} bytes`);
    source = readFileSync(file, "utf8");
  } catch (e) {
    err(`Cannot read ${file}: ${(e as Error).message}\n`);
    return 1;
  }
  const { doc, errors } = parseDoc(source, file);
  if (errors.length) {
    for (const e of errors) err(`${formatError(e)}\n`);
    return 1;
  }
  const abs = resolve(file);
  const { results, skipped } = checkCites(doc, repoResolver({ map: doc.repos, baseDir: dirname(abs), given }));
  let next = source;
  const day = today();
  const final: CiteResult[] = [];
  for (const r of results) {
    if (r.status !== "unrecorded" || r.hash === undefined) { final.push(r); continue; }
    const rec = doc.records.find((x) => x.id === r.id);
    if (!rec || !r.cite || dry) { final.push(dry ? { ...r, detail: "would record this excerpt (dry run: nothing written)" } : r); continue; }
    const a = setAttr(next, file, { id: r.id, key: CITE_HASH, value: baselineValue(r.hash, r.cite), noSync: true });
    const b = a.ok ? setAttr(a.source, file, { id: r.id, key: CITE_ON, value: day, noSync: true }) : a;
    if (!b.ok) { final.push({ ...r, detail: `could not record: ${b.errors.join(" ")}` }); continue; }
    next = b.source;
    final.push({ ...r, status: "recorded", detail: `first check: recorded ${r.hash} on ${day}` });
  }
  if (next !== source && !dry) {
    try { writeWithUndo(file, source, next, "cite check (record hashes)"); } catch (e) { err(`could not write ${file}: ${(e as Error).message}\n`); return 1; }
  }
  for (const r of final) out(`${r.status.padEnd(12)} ${r.id}  ${clean(r.src)}${r.hash ? `  ${r.hash}` : ""}${r.status === "ok" || r.status === "recorded" ? "" : `\n             ${clean(r.detail)}`}\n`);
  if (skipped) out(`${skipped} more citation${skipped === 1 ? "" : "s"} not checked (at most 500 a run)\n`);
  const count = (...s: string[]) => final.filter((r) => s.includes(r.status)).length;
  out(`${final.length} citation${final.length === 1 ? "" : "s"}: ${count("ok")} unchanged, ${count("recorded")} recorded, ${count("drifted")} drifted, ${count(...HARD)} broken, ${count("unmapped", "unresolved")} with no repo\n`);
  const hard = final.some((r) => HARD.includes(r.status));
  const soft = final.some((r) => SOFT.includes(r.status));
  return hard || (strict && (soft || skipped > 0)) ? 1 : 0;
}
