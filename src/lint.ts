import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Doc } from "./records.js";

export interface LintWarning {
  line: number;
  rule: "claim-no-evidence" | "ref-not-link" | "chart-no-source";
  message: string;
}

export interface InboxItem {
  kind: "job" | "comment";
  id: string;
  recordId: string;
  text: string;
}

const BARE_GH = /(?:^|[\s(])([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:#\d+|@[0-9a-f]{7,40}))(?![\w/])/;
const BARE_URL = /(?:^|[\s(])(https?:\/\/(?:[\w-]+\.)*(?:github\.com|notion\.so|notion\.site|slack\.com)\S*)/;

/** Strip code, markdown links and angle-bracket autolinks so only bare text is left. */
function bareText(body: string): string {
  return body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/<https?:[^>]*>/g, " ");
}

/** Author lint: advisory warnings, never parse errors. */
export function lintDoc(doc: Doc): LintWarning[] {
  const out: LintWarning[] = [];
  const supported = new Set(doc.records.filter((r) => r.type === "evidence" && r.for).map((r) => r.for));
  for (const r of doc.records) {
    if (r.type === "claim" && !supported.has(r.id) && !r.refs?.length) {
      out.push({ line: r.line, rule: "claim-no-evidence", message: `${r.id}: claim has no evidence record and no refs` });
    }
    if (r.type === "chart" && !r.chart?.source && r.status !== "approved") {
      out.push({ line: r.line, rule: "chart-no-source", message: `${r.id}: chart has no source= and is not approved, cite where the numbers come from` });
    }
    const text = bareText(r.body);
    const m = BARE_GH.exec(text) ?? BARE_URL.exec(text);
    if (m) {
      out.push({
        line: r.line,
        rule: "ref-not-link",
        message: `${r.id}: "${m[1]}" is plain text, move it to refs="..." or make it a markdown link`,
      });
    }
  }
  return out.sort((a, b) => a.line - b.line);
}

/** Open author work from the reviews dir next to the doc: queued research jobs, unanswered comments. */
export function readInbox(file: string): InboxItem[] {
  const dir = join(dirname(file), "reviews");
  const items: InboxItem[] = [];
  const jobs = join(dir, "jobs");
  const readJson = (p: string): any => {
    try {
      return JSON.parse(readFileSync(p, "utf8"));
    } catch {
      return null;
    }
  };
  if (existsSync(jobs)) {
    for (const n of readdirSync(jobs).sort()) {
      const j = n.endsWith(".json") ? readJson(join(jobs, n)) : null;
      if (j && j.status === "queued") {
        items.push({ kind: "job", id: String(j.id), recordId: String(j.question?.recordId ?? ""), text: String(j.question?.text ?? "") });
      }
    }
  }
  if (existsSync(dir)) {
    for (const n of readdirSync(dir).sort()) {
      const r = n.endsWith(".json") ? readJson(join(dir, n)) : null;
      if (r && r.kind === "comment" && r.status !== "resolved" && !(r.replies?.length > 0)) {
        items.push({ kind: "comment", id: String(r.id), recordId: String(r.anchor?.recordId ?? ""), text: String(r.text ?? "") });
      }
    }
  }
  return items;
}
