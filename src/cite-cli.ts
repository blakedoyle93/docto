// `docto cite-check <doc> [--repos name=path ...] [--strict] [--dry-run]`: check every code citation in a doc against
// the code, record the excerpt hash of the ones not seen before, and report the ones that changed since. The same run
// checks every doc: ref (a record quoted from another doc, cite-doc.ts) and records its text's hash the same way.
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { CMD } from "./brand.js";
import { HARD, SOFT, baselineValue, checkCites, repoResolver, type CiteResult } from "./cite.js";
import type { Citation } from "./cite-shape.js";
import { today } from "./decisions.js";
import { docStampEdits, loadDocRefs } from "./cite-doc.js";
import { setCiteBaselines, setDocStamps } from "./edit.js";
import { LIMITS } from "./limits.js";
import { parseDoc } from "./parse.js";
import { formatError } from "./records.js";
import { writeWithUndo } from "./undo.js";

const clean = (s: string): string => [...s].map((ch) => { const c = ch.charCodeAt(0); return c < 32 || (c >= 127 && c <= 159) || c === 0x2028 || c === 0x2029 || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) ? "?" : ch; }).join("");

export function citeCheckCmd(args: string[], out: (s: string) => void = (s) => process.stdout.write(s), err: (s: string) => void = (s) => process.stderr.write(s), hooks: { beforeWrite?: () => void } = {}): number {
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
  // Work on where the file really is (the folder, not the file: a doc that is itself a link is still refused below). The undo copy and the write compare paths as text.
  try { file = join(realpathSync(dirname(resolve(file))), basename(file)); } catch { /* the read below says it */ }
  let source: string;
  let seen: { dev: number; ino: number };
  try {
    const st = lstatSync(file);
    seen = { dev: st.dev, ino: st.ino };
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
  const treeRoot = dirname(abs);
  const { results, skipped } = checkCites(doc, repoResolver({ map: doc.repos, baseDir: treeRoot, given, confine: [treeRoot], help: (n) => `repo "${n}" is outside this doc's folder: pass --repos ${n}=<path> to say you mean it` }));
  const day = today();
  const todo = results.filter((r) => r.status === "unrecorded" && r.hash !== undefined && r.salt !== undefined && r.cite !== undefined);
  // The outcome goes on the record in the same pass as the baselines, for the viewer: a word, never the checksum. Only a changed value is written.
  const have = new Map(doc.records.map((r) => [r.id, r.extra.cite_state]));
  // A cited file that is gone, or lines past its end, is changed code too. Refused, malformed and unmapped citations say nothing about the code: their state is left alone.
  const stateOf = (s: string): "ok" | "drifted" | null => (s === "ok" ? "ok" : s === "drifted" || s === "missing" || s === "out-of-range" ? "drifted" : null);
  const states = results.flatMap((r) => { const st = stateOf(r.status); return st && have.get(r.id) !== st ? [{ id: r.id, state: st }] : []; });
  let failed: string | null = null;
  let next = source;
  if ((todo.length || states.length) && !dry) {
    const edits = [
      ...todo.map((r) => ({ id: r.id, hash: baselineValue(r.salt as string, r.hash as string, r.cite as Citation), on: day, state: "ok" as const })),
      ...states,
    ];
    const res = setCiteBaselines(source, file, edits);
    if (res.ok) next = res.source;
    else failed = res.errors.join(" ");
  }
  // The records other docs lend this one (doc: refs) are checked in the same run: a first check records what each says now (doc-hash, doc-on), a later one says which changed. Never replaced once recorded.
  const loads = loadDocRefs(doc, file);
  const stampEdits = docStampEdits(doc, loads);
  let docFailed: string | null = null;
  if (stampEdits.length && !dry && failed === null) {
    const res = setDocStamps(next, file, stampEdits.map((e) => ({ id: e.id, hash: e.hash, on: day })));
    if (res.ok) next = res.source;
    else docFailed = res.errors.join(" ");
  }
  const final: CiteResult[] = results.map((r) => {
    if (!todo.includes(r)) return r;
    if (dry) return { ...r, detail: "would record this excerpt (dry run: nothing written)" };
    if (failed) return { ...r, detail: `could not record: ${failed}` };
    return { ...r, status: "recorded" as const, detail: `first check: recorded ${r.hash} on ${day}` };
  });
  if (failed !== null && !todo.length) err(`could not record the outcome: ${failed}\n`);
  if (next !== source) {
    hooks.beforeWrite?.();
    // The checks above took time: write only if the file is still the file, with the text, that was checked.
    try {
      const st = lstatSync(file);
      if (!st.isFile() || st.dev !== seen.dev || st.ino !== seen.ino || readFileSync(file, "utf8") !== source) { err(`${file} changed while it was being checked: nothing written. Run the check again\n`); return 1; }
      writeWithUndo(file, source, next, "cite check (record hashes and outcome)", { expect: seen });
    } catch (e) { err(`could not write ${file}: ${(e as Error).message}\n`); return 1; }
  }
  for (const r of final) out(`${r.status.padEnd(12)} ${r.id}  ${clean(r.src)}${r.hash ? `  ${r.hash}` : ""}${r.status === "ok" || r.status === "recorded" ? "" : `\n             ${clean(r.detail)}`}\n`);
  const docLines = doc.records.flatMap((r) => (loads.get(r.id) ?? []).map((l) => ({ id: r.id, l })));
  const docWord = (s: string): string => (s !== "unstamped" ? s : dry || docFailed !== null || failed !== null ? "unrecorded" : "recorded");
  for (const { id, l } of docLines) {
    const w = docWord(l.status);
    const detail = w === "missing" ? (l.why ?? "not found") : w === "drifted" ? `the record changed${l.on ? ` since ${l.on}` : ""}: read it again. To accept the new text, delete this record's doc-hash and doc-on and check again` : w === "unrecorded" ? (dry ? "would record this record's text (dry run: nothing written)" : `could not record: ${docFailed ?? failed}`) : "";
    out(`${w.padEnd(12)} ${clean(id)}  doc:${clean(l.target)}${detail ? `\n             ${clean(detail)}` : ""}\n`);
  }
  if (docFailed !== null) err(`could not record the doc refs: ${docFailed}\n`);
  if (skipped) out(`${skipped} more citation${skipped === 1 ? "" : "s"} not checked (at most 500 a run)\n`);
  const count = (...s: string[]) => final.filter((r) => s.includes(r.status)).length;
  out(`${final.length} citation${final.length === 1 ? "" : "s"}: ${count("ok")} unchanged, ${count("recorded")} recorded, ${count("drifted")} drifted, ${count(...HARD)} broken, ${count("unmapped", "unresolved")} with no repo\n`);
  const docCount = (s: string) => docLines.filter((d) => docWord(d.l.status) === s).length;
  if (docLines.length) out(`${docLines.length} doc ref${docLines.length === 1 ? "" : "s"}: ${docCount("ok")} unchanged, ${docCount("recorded")} recorded, ${docCount("drifted")} changed, ${docCount("missing")} missing\n`);
  const hard = failed !== null || docFailed !== null || final.some((r) => HARD.includes(r.status)) || docCount("missing") > 0;
  const soft = final.some((r) => SOFT.includes(r.status)) || docCount("drifted") > 0;
  return hard || (strict && (soft || skipped > 0)) ? 1 : 0;
}
