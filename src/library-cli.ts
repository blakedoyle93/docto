// The `library` and `share` commands. cli.ts only routes to these.
import { approversNote } from "./approval.js";
import { basename, extname, join } from "node:path";
import { BIND_HOST } from "./server.js";
import { CMD } from "./brand.js";
import { LIBRARY_MAX_DOCS, STALE_DAYS, collectLibrary, isFolder, libraryCheck, libraryGaps, shareDoc, writeLibrary, type Library } from "./library.js";
import { startLibraryServer } from "./library-server.js";
import { excerptLines, takeRepos, type ExcerptReport } from "./excerpt.js";

/** `--lens` is gone (one view): it is accepted, with or without a value, and ignored. Returns the index of what it took. */
export function skipLens(args: string[], i: number): number {
  process.stderr.write("(--lens is no longer used, one view)\n");
  const v = args[i + 1];
  return v !== undefined && (v === "" || !v.startsWith("-")) ? i + 1 : i;
}

export const LIBRARY_HELP = `  ${CMD} library <folder> [-o <out-folder>] [--stale-days N] [--strict] [--excerpts]   --excerpts puts the code evidence cites into each page (off by default; lists what went in, with a warning). Build every doc under the folder (markdown with ${CMD}'s frontmatter and ::: records; not node_modules, not folders or files starting with a dot, never through a link, never a file over the doc size limit, at most ${LIBRARY_MAX_DOCS.toLocaleString("en-US")} docs) to <out>/<name>.html, each with the same pass and deadline as build, and write <out>/index.html (default out/library/): one self-contained page of cards (title, status, dates, section, record and pending counts, latest decision, open conflicts, owner: and tags: from frontmatter) with search over titles, decisions and text (start of a word; title ranks over decision over claim over the rest), status chips, a Decisions view across all docs linking to each record (<name>.html#r=<id>), Needs attention (pending records in a decided, built or shipped doc; open conflicts; a researching or decided doc unchanged for N days, default ${STALE_DAYS}), a tag filter (a doc must carry every tag picked; a tag on a card is a shortcut to it), and sort. The search and every filter are kept in the page address after #, so Back, Forward, a reload and a pasted link restore them (index.html#q=holds&status=decided&tag=payments). Keys: / search, arrows through results, Enter opens. A doc that does not parse is listed with its error and the rest are built (exit 1); the whole build has a time budget as well, and docs it does not reach are listed the same way. Each built doc gets a small Library link. A page is named after its path alone, so its name does not change when other docs are added; a rebuild removes the pages of docs that are gone (only pages a library build wrote) and lists them. Only replaces pages it wrote
  ${CMD} library --serve <folder> [--port N]   The same library on 127.0.0.1 (a free port unless --port), read-only: GET only, no author mode, no comments or asks read or written. A doc is rebuilt when its file changes
  ${CMD} library --check <folder> [--strict]   Across docs: every doc that does not parse (with a plain line when a decision supersedes one in another doc), two docs with one file name or one title, and a link to another doc's record (plan.md#r=id) that is not there. Ends "Library: N docs, E with errors, W warnings". Exit 1 on errors, and with --strict on warnings and when the library is not whole (stopped at the doc cap, a folder more than 40 levels down, docs not built for lack of time: each printed as "Not the whole library: ..."). --strict on a plain build fails the same way when the library is not whole
  ${CMD} share <file.md> --zip [-o <file.zip>]   The same three files as one .zip (default out/share/<name>.zip), in a folder named after the doc, for mail or chat. Written whole or not at all; only a new name, or a zip ${CMD} share wrote before, is ever written. Takes the same flags as share
  ${CMD} share <file.md> [-o <folder>] [--no-approvers] [--excerpts [--repos name=path ...]]   Cited code is NOT put in the copy unless you pass --excerpts (then the files that went in are listed with a warning: the page contains source code). Approval stamps (approved by NAME on DAY) are part of the page: the command says so, and --no-approvers leaves the names out of the copy (the day stays; the source is not changed). library takes --no-approvers too. Write a folder holding one doc for a static host or a shared drive (default out/share/<name>/): index.html (the built page), reviews-export.json and README.txt. The export holds only comments and asks on records that are in the page (never one on a hidden record), only the approved parts of an answer, names without email addresses, and nothing discarded; the last line says how many ("2 comments, 1 ask (answers approved only), 0 dropped"). Paths on your machine (/Users/..., /home/..., ~/..., $HOME/..., /Volumes/..., C:\\..., network shares; spaces included) are replaced in the copy, each with a warning naming its line and exactly what was replaced; the source is not changed. Only writes into a new or empty folder, or one it made. Nothing is uploaded: there is no sign-in and no hosting, you copy the folder where your team can read it
  ${CMD} export <file.md> --md [--out FILE.md] [--mark-pending] [--force]   The doc as plain Markdown with no ::: lines, to paste into Notion or Confluence: sections as ## headings, text records as paragraphs, evidence as a quote with its source, options as a table (chosen row marked), decisions with who and when, drawings as their list of steps. Printed, or written to --out (never over the doc; over another file only with --force). Pending records are included; --mark-pending says "(not reviewed)" on each. Hidden records, ids, approval stamps and comments are left out; paths on your machine are replaced with a warning
`;

const err = (line: string) => process.stderr.write(`${line}\n`);
const say = (line: string) => process.stdout.write(`${line}\n`);
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** Says what was skipped and every way the library is not whole. Returns how many such ways: --strict fails on any. */
function listed(lib: Library): number {
  for (const s of lib.skipped) err(`skipped ${s.rel}: ${s.reason}`);
  if (lib.capped) err(`Stopped at ${plural(lib.entries.length, "doc")}: the folder holds more, and ${CMD} library reads at most ${LIBRARY_MAX_DOCS.toLocaleString("en-US")}. Run it on a subfolder to cover the rest`);
  const gaps = libraryGaps(lib);
  for (const g of gaps) err(`Not the whole library: ${g}`);
  return gaps.length;
}

export async function libraryCmd(args: string[]): Promise<number> {
  let folder: string | undefined;
  let out: string | undefined;
  let serve = false;
  let check = false;
  let noApprovers = false;
  let excerpts = false;
  let strict = false;
  let port = 0;
  let staleDays = STALE_DAYS;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--lens") i = skipLens(args, i);
    else if (a === "-o" || a === "--out") {
      out = args[++i];
      if (!out) return err("-o needs a folder"), 1;
    } else if (a === "--serve") serve = true;
    else if (a === "--no-approvers") noApprovers = true;
    else if (a === "--excerpts") excerpts = true;
    else if (a === "--check") check = true;
    else if (a === "--strict") strict = true;
    else if (a === "--port" || a === "-p") {
      port = Number(args[++i]);
      if (!Number.isInteger(port) || port < 0 || port > 65535) return err("--port needs a number from 0 to 65535"), 1;
    } else if (a === "--stale-days") {
      staleDays = Number(args[++i]);
      if (!Number.isInteger(staleDays) || staleDays < 1 || staleDays > 36500) return err("--stale-days needs a whole number of days, 1 or more"), 1;
    } else if (a.startsWith("-") && a.length > 1) return err(`unknown flag ${a}`), 1;
    else if (folder === undefined) folder = a;
    else return err(`${CMD} library needs exactly one folder (got ${folder} and ${a})`), 1;
  }
  if (!folder) return err(`${CMD} library needs a folder`), 1;
  if (noApprovers && check) return err("--no-approvers goes with a build or with --serve: --check writes nothing"), 1;
  if (serve && check) return err("--serve and --check are two commands: give one"), 1;
  if (excerpts && (serve || check)) return err("--excerpts goes with a library build: --serve and --check never put code in a page"), 1;
  if (strict && serve) return err("--strict goes with a build or with --check, not with --serve"), 1;
  if ((serve || check) && out !== undefined) return err(`-o goes with ${CMD} library <folder> alone: --serve and --check write nothing`), 1;
  if (!isFolder(folder)) return err(`${folder} is not a folder. ${CMD} library reads every doc under a folder; for one doc use ${CMD} build`), 1;

  if (check) {
    const lib = collectLibrary(folder, { now: new Date(), staleDays });
    const gaps = listed(lib);
    const { errors, warnings } = libraryCheck(lib);
    for (const e of errors) err(e);
    for (const w of warnings) say(`warning: ${w}`);
    const bad = lib.entries.filter((e) => e.error).length;
    say(`Library: ${plural(lib.entries.length, "doc")}, ${bad} with errors, ${plural(warnings.length, "warning")}`);
    return errors.length > 0 || (strict && (warnings.length > 0 || gaps > 0)) ? 1 : 0;
  }

  if (serve) {
    try {
      const server = await startLibraryServer({ root: folder, port, staleDays, ...(noApprovers ? { noApprovers } : {}) });
      const addr = server.address();
      const bound = typeof addr === "object" && addr ? addr.port : port;
      say(`Serving the library of ${folder} at http://${BIND_HOST}:${bound}/ (read-only: no editing, no comments; a doc is rebuilt when its file changes)`);
      return 0;
    } catch (e) {
      return err(`Cannot start server: ${(e as Error).message}`), 1;
    }
  }

  const target = out ?? join("out", "library");
  const reports: { rel: string; report: ExcerptReport }[] = [];
  const res = writeLibrary(folder, target, {
    now: new Date(), staleDays, ...(noApprovers ? { noApprovers } : {}), ...(excerpts ? { onExcerpts: (rel: string, report: ExcerptReport) => { reports.push({ rel, report }); } } : {}),
    progress: (done, of) => { if (of >= 200 && done % 100 === 0) err(`built ${done} of ${of}`); },
  });
  if (!res.ok) return err(res.error), 1;
  const gaps = listed(res.lib);
  let bad = 0;
  for (const e of res.lib.entries) {
    if (!e.error) continue;
    bad++;
    for (const x of e.errors) err(`${e.rel}:${x.line}: ${x.message}`);
  }
  for (const w of res.written) say(`Wrote ${w}`);
  for (const r of res.removed) say(`Removed ${r} (its doc is no longer in the library)`);
  if (res.lib.approvers) say(`${approversNote("the library's pages")} Leave the names out with --no-approvers`);
  if (excerpts) { const warned = new Set<string>(); for (const r of reports) { const l = excerptLines(r.report, r.rel); for (const x of l.say) say(x); for (const x of l.warn) if (!x.startsWith("WARNING") || !warned.has("w")) { err(x); if (x.startsWith("WARNING")) warned.add("w"); } } }
  say(`Library: ${plural(res.lib.entries.length, "doc")}, ${bad} with errors${bad ? " (listed in the library with the error, not built)" : ""}. Open ${join(target, "index.html")}`);
  return bad > 0 || (strict && gaps > 0) ? 1 : 0;
}

export function shareCmd(args: string[]): number {
  let file: string | undefined;
  let out: string | undefined;
  let noApprovers = false;
  let excerpts = false;
  let changelog = false;
  let zip = false;
  const given: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--lens") i = skipLens(args, i);
    else if (a === "-o" || a === "--out") {
      out = args[++i];
      if (!out) return err("-o needs a folder"), 1;
    } else if (a === "--no-approvers") noApprovers = true;
    else if (a === "--excerpts") excerpts = true;
    else if (a === "--changelog") changelog = true;
    else if (a === "--zip") zip = true;
    else if (a === "--repos") {
      const took = takeRepos(args, i, given);
      if (typeof took === "string") return err(took), 1;
      i = took;
    } else if (a.startsWith("-") && a.length > 1) return err(`unknown flag ${a}`), 1;
    else if (file === undefined) file = a;
    else return err(`${CMD} share needs exactly one file (got ${file} and ${a})`), 1;
  }
  if (!file) return err(`${CMD} share needs a file`), 1;
  const stem = basename(file, extname(file)) || "doc";
  const target = out ?? (zip ? join("out", "share", `${stem}.zip`) : join("out", "share", stem));
  if (zip && !target.toLowerCase().endsWith(".zip")) return err("with --zip, -o names the file and must end in .zip"), 1;
  const res = shareDoc(file, target, { ...(zip ? { zip: true } : {}), ...(noApprovers ? { noApprovers } : {}), ...(excerpts ? { excerpts: { given } } : {}), ...(changelog ? { changelog: true } : {}) });
  if (!res.ok) return err(res.error), 1;
  for (const w of res.warnings) err(w);
  for (const w of res.written) say(`Wrote ${w}`);
  if (res.approvers) say(`${approversNote("the shared page")} Leave the names out with --no-approvers`);
  if (res.excerpts) { const l = excerptLines(res.excerpts); for (const x of l.say) say(x); for (const x of l.warn) err(x); }
  say(`Shared "${res.title.replace(/\s+/g, " ").slice(0, 80)}" into ${target}: ${res.summary}. Nothing was uploaded: ${zip ? "send the zip, or unpack it" : "copy the folder to"} where your team reads docs`);
  return 0;
}
