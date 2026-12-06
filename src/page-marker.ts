// How a command tells a page it wrote from anyone else's file. build, library and share replace only their own pages.
import { closeSync, openSync, readSync } from "node:fs";
import { TITLE_SUFFIX } from "./brand.js";

/** Does the file start like a page build wrote: the doctype, then a title ending in the product's suffix? Reads the first 16 KB. */
export function isBuiltPage(path: string): boolean {
  let head = "";
  try {
    const fd = openSync(path, "r");
    try {
      const buf = Buffer.alloc(16384);
      head = buf.subarray(0, readSync(fd, buf, 0, buf.length, 0)).toString("utf8");
    } finally { closeSync(fd); }
  } catch { return false; }
  return head.startsWith("<!doctype html>\n<html lang=\"en\">") && head.includes(`${TITLE_SUFFIX}</title>`);
}
