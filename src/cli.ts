#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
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
