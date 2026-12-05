#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { parseDoc } from "./parse.js";
import { formatError } from "./records.js";
import { renderDoc } from "./render.js";

const HELP = `ldoc: living doc tool

Usage:
  ldoc check <file.md>   Validate a records file
  ldoc build <file.md> [-o out.html]   Write one self-contained HTML file (default out/<name>.html)
  ldoc --help            Show this help
  ldoc --version         Show version

Commands (planned): serve
`;

function check(file: string | undefined): number {
  if (!file) {
    process.stderr.write("ldoc check needs a file\n");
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
  return 0;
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
    process.stderr.write("ldoc build needs a file\n");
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

if (arg === undefined || arg === "--help" || arg === "-h") {
  process.stdout.write(HELP);
} else if (arg === "--version" || arg === "-v") {
  process.stdout.write("0.0.1\n");
} else if (arg === "check") {
  process.exitCode = check(process.argv[3]);
} else if (arg === "build") {
  process.exitCode = build(process.argv.slice(3));
} else {
  process.stderr.write(`Unknown command: ${arg}\n\n${HELP}`);
  process.exitCode = 1;
}
