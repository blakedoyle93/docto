#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { addChart, addSection, addSummary, previewInsert, type EditResult } from "./edit.js";
import { lintDoc, readInbox } from "./lint.js";
import { parseDoc } from "./parse.js";
import { formatError } from "./records.js";
import { renderDoc } from "./render.js";
import { BIND_HOST, startServer } from "./server.js";

const HELP = `supdoc: SupDoc tool

Usage:
  supdoc check <file.md> [--strict]   Validate, lint (claims without evidence, bare refs), list open comments and research jobs. --strict fails on warnings
  supdoc build <file.md> [-o out.html]   Write one self-contained HTML file (default out/<name>.html)
  supdoc serve <file.md> [--port N]   Serve the viewer on 127.0.0.1 (default 4747) and save asks to reviews/
  supdoc add chart <file.md> --section S --x COL --y COL --unit U --caption C (--csv "a,b\\nx,1" | --csv-file F) [--kind bar|line|dot] [--source ID] [--after ID] [--id ID] [--dry-run]
  supdoc add summary <file.md> --section S --lens po|eng|vis --text T [--after ID] [--id ID] [--dry-run]
  supdoc add section <file.md> --id ID --title T [--after SECTION] [--dry-run]
                           Insert a validated record or section. Parses before writing, never writes a broken doc, --dry-run prints the change only. New records get status=pending
  supdoc --help            Show this help
  supdoc --version         Show version
`;

function check(args: string[]): number {
  const strict = args.includes("--strict");
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) {
    process.stderr.write("supdoc check needs a file\n");
    return 1;
  }
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch (e) {
    process.stderr.write(`Cannot read ${file}: ${(e as Error).message}\n`);
    return 1;
  }
  const { doc, errors } = parseDoc(source, file);
  if (errors.length > 0) {
    for (const e of errors) process.stderr.write(`${formatError(e)}\n`);
    process.stderr.write(`${errors.length} error${errors.length === 1 ? "" : "s"}\n`);
    return 1;
  }
  process.stdout.write(`OK: ${doc.records.length} records in ${doc.sections.length} sections\n`);
  const warnings = lintDoc(doc);
  for (const w of warnings) process.stdout.write(`${file}:${w.line}: warning: ${w.message}\n`);
  const inbox = readInbox(file);
  if (inbox.length > 0) {
    process.stdout.write(`Inbox: ${inbox.length} open\n`);
    for (const i of inbox) {
      process.stdout.write(`  ${i.kind} ${i.id} on ${i.recordId || "(no record)"}: ${i.text.replace(/\s+/g, " ").slice(0, 80)}\n`);
    }
  }
  if (warnings.length > 0) process.stdout.write(`${warnings.length} warning${warnings.length === 1 ? "" : "s"}\n`);
  return strict && warnings.length > 0 ? 1 : 0;
}

function build(args: string[]): number {
  let file: string | undefined;
  let out: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-o" || a === "--out") out = args[++i];
    else if (file === undefined) file = a;
  }
  if (!file) {
    process.stderr.write("supdoc build needs a file\n");
    return 1;
  }
  if (args.includes("-o") && !out) {
    process.stderr.write("-o needs a path\n");
    return 1;
  }
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch (e) {
    process.stderr.write(`Cannot read ${file}: ${(e as Error).message}\n`);
    return 1;
  }
  const { doc, errors } = parseDoc(source, file);
  if (errors.length > 0) {
    for (const e of errors) process.stderr.write(`${formatError(e)}\n`);
    process.stderr.write(`${errors.length} error${errors.length === 1 ? "" : "s"}, nothing built\n`);
    return 1;
  }
  const target = out ?? join("out", `${basename(file, extname(file))}.html`);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, renderDoc(doc));
  process.stdout.write(`Wrote ${target}\n`);
  return 0;
}

function flags(args: string[], allowed: string[]): { pos: string[]; f: Record<string, string>; dry: boolean } | string {
  const pos: string[] = [];
  const f: Record<string, string> = {};
  let dry = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--dry-run") dry = true;
    else if (a.startsWith("--")) {
      const k = a.slice(2);
      if (!allowed.includes(k)) return `unknown flag ${a}`;
      const v = args[++i];
      if (v === undefined) return `${a} needs a value`;
      f[k] = v;
    } else pos.push(a);
  }
  return { pos, f, dry };
}

function add(args: string[]): number {
  const kind = args[0];
  const common = ["section", "after", "id"];
  const allowed: Record<string, string[]> = {
    chart: [...common, "kind", "x", "y", "unit", "caption", "csv", "csv-file", "source", "depth", "audience"],
    summary: [...common, "lens", "text", "depth"],
    section: ["id", "title", "after"],
  };
  if (!kind || !allowed[kind]) {
    process.stderr.write(`supdoc add needs one of: ${Object.keys(allowed).join(", ")}\n`);
    return 1;
  }
  const p = flags(args.slice(1), allowed[kind] as string[]);
  if (typeof p === "string") {
    process.stderr.write(`${p}\n`);
    return 1;
  }
  const file = p.pos[0];
  if (!file || p.pos.length > 1) {
    process.stderr.write(`supdoc add ${kind} needs exactly one file\n`);
    return 1;
  }
  const need = (...ks: string[]) => ks.filter((k) => !p.f[k]);
  const required = { chart: ["section", "x", "y", "unit", "caption"], summary: ["section", "lens", "text"], section: ["id", "title"] }[kind as "chart" | "summary" | "section"];
  const missing = need(...required);
  if (missing.length) {
    process.stderr.write(`supdoc add ${kind} needs ${missing.map((m) => `--${m}`).join(", ")}\n`);
    return 1;
  }
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch (e) {
    process.stderr.write(`Cannot read ${file}: ${(e as Error).message}\n`);
    return 1;
  }
  const f = p.f as Record<string, string>;
  const opt = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
  let res: EditResult;
  if (kind === "chart") {
    let csv = f.csv;
    if (f["csv-file"]) {
      try {
        csv = readFileSync(f["csv-file"], "utf8");
      } catch (e) {
        process.stderr.write(`Cannot read ${f["csv-file"]}: ${(e as Error).message}\n`);
        return 1;
      }
    }
    if (!csv) {
      process.stderr.write("supdoc add chart needs --csv or --csv-file\n");
      return 1;
    }
    res = addChart(source, file, opt({ section: f.section as string, after: f.after, id: f.id, kind: f.kind, x: f.x as string, y: f.y as string, unit: f.unit as string, caption: f.caption as string, csv, source: f.source, depth: f.depth, audience: f.audience }));
  } else if (kind === "summary") {
    res = addSummary(source, file, opt({ section: f.section as string, after: f.after, id: f.id, lens: f.lens as string, text: f.text as string, depth: f.depth }));
  } else {
    res = addSection(source, file, opt({ id: f.id as string, title: f.title as string, after: f.after }));
  }
  if (!res.ok) {
    for (const e of res.errors) process.stderr.write(`${e}\n`);
    return 1;
  }
  if (p.dry) {
    process.stdout.write(`${previewInsert(source, res.source)}\n`);
    process.stdout.write(`dry run: ${file} not written (would add ${res.id})\n`);
    return 0;
  }
  writeFileSync(file, res.source);
  process.stdout.write(`Added ${res.id} to ${file} at line ${res.at}\n`);
  return 0;
}

const arg = process.argv[2];

async function serve(args: string[]): Promise<number> {
  let file: string | undefined;
  let port = 4747;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--port" || a === "-p") {
      const n = Number(args[++i]);
      if (!Number.isInteger(n) || n < 0 || n > 65535) {
        process.stderr.write("--port needs a number from 0 to 65535\n");
        return 1;
      }
      port = n;
    } else if (file === undefined) file = a;
  }
  if (!file) {
    process.stderr.write("supdoc serve needs a file\n");
    return 1;
  }
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch (e) {
    process.stderr.write(`Cannot read ${file}: ${(e as Error).message}\n`);
    return 1;
  }
  const { errors } = parseDoc(source, file);
  if (errors.length > 0) {
    for (const e of errors) process.stderr.write(`${formatError(e)}\n`);
    process.stderr.write(`${errors.length} error${errors.length === 1 ? "" : "s"}, not serving\n`);
    return 1;
  }
  try {
    const server = await startServer({ file, port });
    const addr = server.address();
    const bound = typeof addr === "object" && addr ? addr.port : port;
    process.stdout.write(`Serving ${file} at http://${BIND_HOST}:${bound}/ (reviews in ${join(dirname(file), "reviews")})\n`);
  } catch (e) {
    process.stderr.write(`Cannot start server: ${(e as Error).message}\n`);
    return 1;
  }
  return 0;
}

if (arg === undefined || arg === "--help" || arg === "-h") {
  process.stdout.write(HELP);
} else if (arg === "--version" || arg === "-v") {
  process.stdout.write("0.0.1\n");
} else if (arg === "check") {
  process.exitCode = check(process.argv.slice(3));
} else if (arg === "add") {
  process.exitCode = add(process.argv.slice(3));
} else if (arg === "build") {
  process.exitCode = build(process.argv.slice(3));
} else if (arg === "serve") {
  serve(process.argv.slice(3)).then((code) => {
    if (code !== 0) process.exitCode = code;
  });
} else {

  process.stderr.write(`Unknown command: ${arg}\n\n${HELP}`);
  process.exitCode = 1;
}
