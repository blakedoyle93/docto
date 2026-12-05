#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseDoc } from "./parse.js";
import { formatError } from "./records.js";

const HELP = `ldoc: living doc tool

Usage:
  ldoc check <file.md>   Validate a records file
  ldoc --help            Show this help
  ldoc --version         Show version

Commands (planned): build, serve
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

const arg = process.argv[2];

if (arg === undefined || arg === "--help" || arg === "-h") {
  process.stdout.write(HELP);
} else if (arg === "--version" || arg === "-v") {
  process.stdout.write("0.0.1\n");
} else if (arg === "check") {
  process.exitCode = check(process.argv[3]);
} else {
  process.stderr.write(`Unknown command: ${arg}\n\n${HELP}`);
  process.exitCode = 1;
}
