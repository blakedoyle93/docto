import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkDirective from "remark-directive";
import { parse as parseYaml } from "yaml";
import {
  AUDIENCES,
  CHART_KINDS,
  DEPTHS,
  RECORD_TYPES,
  REF_KINDS,
  STATUSES,
  VISIBILITIES,
  type Audience,
  type Doc,
  type DocRecord,
  type DocSection,
  type ParseError,
  type ParseResult,
  type RecordType,
  type Ref,
} from "./records.js";
import { externalSends, parseMock } from "./mock.js";
import { parseFlow } from "./flow.js";
import { parseSequence } from "./sequence.js";
import { parseTimeline } from "./timeline.js";

// Minimal structural types for the mdast nodes used here, so we do not depend on
// type packages that are not installed directly.
interface Pos {
  start: { line: number; offset?: number };
  end: { line: number; offset?: number };
}
interface MdNode {
  type: string;
  name?: string;
  attributes?: Record<string, string | null | undefined> | null;
  children?: MdNode[];
  data?: { directiveLabel?: boolean };
  value?: string;
  lang?: string | null;
  meta?: string | null;
  position?: Pos;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/;

/**
 * Split off YAML frontmatter. The frontmatter is replaced with blank lines so that
 * line numbers in the rest of the file stay correct.
 */
function splitFrontmatter(source: string): { yaml: string | null; body: string } {
  const m = FRONTMATTER.exec(source);
  if (!m) return { yaml: null, body: source };
  const consumed = m[0];
  const blanks = consumed.replace(/[^\n]/g, "");
  return { yaml: m[1] ?? "", body: blanks + source.slice(consumed.length) };
}

function oneOf<T extends string>(
  list: readonly T[],
  value: string | undefined,
): value is T {
  return value !== undefined && (list as readonly string[]).includes(value);
}

const MAX_CHART_ROWS = 50;

/** Split one csv line; cells may be "double quoted" to hold commas. */
function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/** Parse a simple csv: header row plus rows, x column as label, y column as number. */
export function parseChart(csv: string, x: string, y: string): { label: string; value: number }[] | string {
  const lines = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const head = splitCsv(lines[0] ?? "");
  const xi = head.indexOf(x);
  const yi = head.indexOf(y);
  if (xi < 0 || yi < 0) return `csv header must contain columns "${x}" and "${y}" (found ${head.join(", ") || "nothing"})`;
  const rows = lines.slice(1);
  if (rows.length === 0) return "csv has no data rows";
  if (rows.length > MAX_CHART_ROWS) return `csv has ${rows.length} rows, the limit is ${MAX_CHART_ROWS}`;
  const out: { label: string; value: number }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const cells = splitCsv(rows[i]!);
    const raw = cells[yi] ?? "";
    const value = Number(raw);
    if (raw === "" || !Number.isFinite(value)) return `csv row ${i + 1}: "${raw}" in column "${y}" is not a number`;
    out.push({ label: cells[xi] ?? "", value });
  }
  return out;
}

const GH_SLUG = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)(?:#(\d+)|@([0-9a-f]{7,40}))$/;

/** Parse one `kind:target` ref token. Returns an error message string on failure. */
export function parseRef(tok: string): Ref | string {
  const i = tok.indexOf(":");
  const kind = i > 0 ? tok.slice(0, i) : "";
  const target = i > 0 ? tok.slice(i + 1) : "";
  if (!oneOf(REF_KINDS, kind)) return `ref "${tok}": unknown kind (use ${REF_KINDS.join(", ")} as kind:target)`;
  const host = (u: URL) => u.hostname.toLowerCase();
  const asUrl = (t: string): URL | undefined => {
    try {
      const u = new URL(t);
      return u.protocol === "https:" ? u : undefined;
    } catch {
      return undefined;
    }
  };
  if (kind === "github") {
    const m = GH_SLUG.exec(target);
    if (m) {
      const href = m[2] ? `https://github.com/${m[1]}/issues/${m[2]}` : `https://github.com/${m[1]}/commit/${m[3]}`;
      return { kind, target, href };
    }
    const u = asUrl(target);
    if (u && host(u) === "github.com") return { kind, target, href: u.href };
    return `ref "${tok}": github needs owner/repo#N, owner/repo@sha, or a https://github.com URL`;
  }
  const u = asUrl(target);
  if (!u) return `ref "${tok}": ${kind} needs an https URL`;
  const h = host(u);
  const ok =
    kind === "notion"
      ? h === "notion.so" || h.endsWith(".notion.so") || h === "notion.site" || h.endsWith(".notion.site")
      : h === "slack.com" || h.endsWith(".slack.com");
  if (!ok) return `ref "${tok}": host "${h}" is not a ${kind} host`;
  return { kind, target, href: u.href };
}

export function parseDoc(source: string, file = "doc.md"): ParseResult {
  const errors: ParseError[] = [];
  const err = (line: number, message: string) => errors.push({ file, line, message });

  const { yaml, body } = splitFrontmatter(source);

  let title = "Untitled";
  let declaredSections: DocSection[] | null = null;
  if (yaml !== null) {
    try {
      const fm = parseYaml(yaml) as unknown;
      if (fm && typeof fm === "object") {
        const obj = fm as Record<string, unknown>;
        if (typeof obj.title === "string") title = obj.title;
        if (Array.isArray(obj.sections)) {
          declaredSections = [];
          for (const s of obj.sections) {
            const sec = s as Record<string, unknown> | null;
            if (sec && typeof sec.id === "string" && typeof sec.title === "string") {
              declaredSections.push({ id: sec.id, title: sec.title });
            } else {
              err(1, "frontmatter sections must each have string id and title");
            }
          }
        }
      }
    } catch (e) {
      err(1, `invalid frontmatter YAML: ${(e as Error).message}`);
    }
  }

  const tree = unified().use(remarkParse).use(remarkDirective).parse(body) as unknown as MdNode;

  const records: DocRecord[] = [];
  const seen = new Map<string, number>();

  for (const node of tree.children ?? []) {
    const line = node.position?.start.line ?? 1;

    if (node.type !== "containerDirective") {
      // Anything outside a record block is an error: the store holds records only.
      if (node.type === "html" && /^\s*<!--[\s\S]*-->\s*$/.test(node.value ?? "")) continue;
      err(line, `content outside a record block (found ${node.type})`);
      continue;
    }

    const name = node.name ?? "";
    if (!oneOf(RECORD_TYPES, name)) {
      err(line, `unknown record type "${name}" (expected one of ${RECORD_TYPES.join(", ")})`);
      continue;
    }
    const type: RecordType = name;
    const attrs: Record<string, string> = {};
    for (const [k, v] of Object.entries(node.attributes ?? {})) {
      if (v !== null && v !== undefined) attrs[k] = v;
    }

    const id = attrs.id;
    if (!id) {
      err(line, `${type} is missing required attribute "id"`);
      continue;
    }
    const firstSeen = seen.get(id);
    if (firstSeen !== undefined) {
      err(line, `duplicate id "${id}" (first used on line ${firstSeen})`);
      continue;
    }
    seen.set(id, line);

    const section = attrs.section;
    if (!section) err(line, `${id}: missing required attribute "section"`);

    // Evidence backs a claim in words, so it does not pull into the Visual lens unless the audience says vis.
    let audience: Audience[] = type === "evidence" ? AUDIENCES.filter((l) => l !== "vis") : [...AUDIENCES];
    if (attrs.audience !== undefined) {
      const parts = attrs.audience.split(",").map((s) => s.trim()).filter(Boolean);
      const bad = parts.filter((p) => !oneOf(AUDIENCES, p));
      if (bad.length > 0 || parts.length === 0) {
        err(line, `${id}: invalid audience "${attrs.audience}" (use ${AUDIENCES.join(", ")}, comma separated)`);
      } else {
        audience = parts as Audience[];
      }
    }

    const depthRaw = attrs.depth ?? "detail";
    if (!oneOf(DEPTHS, depthRaw)) err(line, `${id}: invalid depth "${depthRaw}" (use ${DEPTHS.join(", ")})`);
    const visRaw = attrs.visibility ?? "shown";
    if (!oneOf(VISIBILITIES, visRaw)) err(line, `${id}: invalid visibility "${visRaw}" (use ${VISIBILITIES.join(", ")})`);
    const statusRaw = attrs.status ?? "approved";
    if (!oneOf(STATUSES, statusRaw)) err(line, `${id}: invalid status "${statusRaw}" (use ${STATUSES.join(", ")})`);

    // Separate the label paragraph from the body.
    const kids = node.children ?? [];
    const labelNode = kids.find((c) => c.data?.directiveLabel === true);
    const bodyKids = kids.filter((c) => c !== labelNode);
    let label: string | undefined;
    if (labelNode?.position?.start.offset !== undefined && labelNode.position.end.offset !== undefined) {
      const raw = body.slice(labelNode.position.start.offset, labelNode.position.end.offset).trim();
      // The node's position can include the surrounding [ ] of :::name[label].
      label = raw.startsWith("[") && raw.endsWith("]") ? raw.slice(1, -1).trim() : raw;
    }
    const first = bodyKids[0]?.position?.start.offset;
    const last = bodyKids[bodyKids.length - 1]?.position?.end.offset;
    const text = first !== undefined && last !== undefined ? body.slice(first, last).trim() : "";

    const record: DocRecord = {
      id,
      type,
      section: section ?? "",
      audience,
      depth: oneOf(DEPTHS, depthRaw) ? depthRaw : "detail",
      visibility: oneOf(VISIBILITIES, visRaw) ? visRaw : "shown",
      status: oneOf(STATUSES, statusRaw) ? statusRaw : "approved",
      body: text,
      extra: {},
      line,
      endLine: node.position?.end.line ?? line,
    };
    if (label) record.label = label;

    const known = new Set(["id", "section", "audience", "depth", "visibility", "status", "for", "lens", "caption", "refs", "cites"]);
    for (const [k, v] of Object.entries(attrs)) if (!known.has(k)) record.extra[k] = v;

    if (type === "answer" && attrs.cites) {
      const cites = [...new Set(attrs.cites.split(/[\s,]+/).filter(Boolean))];
      if (cites.length) record.cites = cites;
    }

    if (attrs.refs !== undefined) {
      const refs: Ref[] = [];
      for (const tok of attrs.refs.split(/[\s]+/).filter(Boolean)) {
        const res = parseRef(tok);
        if (typeof res === "string") err(line, `${id}: ${res}`);
        else refs.push(res);
      }
      if (refs.length > 0) record.refs = refs;
    }

    if (type === "evidence") {
      if (!attrs.for) err(line, `${id}: evidence needs a "for" attribute naming the record it supports`);
      else record.for = attrs.for;
    }
    if (type === "summary") {
      if (!oneOf(AUDIENCES, attrs.lens)) err(line, `${id}: summary needs lens=${AUDIENCES.join("|")}`);
      else record.lens = attrs.lens;
    }
    if (type === "diagram") {
      const code = bodyKids.find((c) => c.type === "code" && c.lang === "mermaid");
      if (!code || !code.value) err(line, `${id}: diagram needs a fenced \`\`\`mermaid block`);
      else record.mermaid = code.value;
      if (!attrs.caption) err(line, `${id}: diagram needs a "caption" (used as alt text)`);
      else record.caption = attrs.caption;
    }

    if (type === "flow") {
      const code = bodyKids.find((c) => c.type === "code" && c.lang === "flow");
      if (!attrs.caption) err(line, `${id}: flow needs a "caption" (used as alt text)`);
      else record.caption = attrs.caption;
      if (!code || !code.value) err(line, `${id}: flow needs a fenced \`\`\`flow block`);
      else {
        const res = parseFlow(code.value);
        // Fence content starts on the line after the opening ``` line.
        const base = code.position?.start.line ?? line;
        if (res.ok) {
          record.flow = res.flow;
          record.flowSource = code.value;
        } else for (const e of res.errors) err(base + e.line, `${id}: ${e.message}`);
      }
    }

    if (type === "sequence") {
      const code = bodyKids.find((c) => c.type === "code" && c.lang === "sequence");
      if (!attrs.caption) err(line, `${id}: sequence needs a "caption" (used as alt text)`);
      else record.caption = attrs.caption;
      if (!code || !code.value) err(line, `${id}: sequence needs a fenced \`\`\`sequence block`);
      else {
        const res = parseSequence(code.value);
        const base = code.position?.start.line ?? line;
        if (res.ok) {
          record.sequence = res.seq;
          record.sequenceSource = code.value;
        } else for (const e of res.errors) err(base + e.line, `${id}: ${e.message}`);
      }
    }

    if (type === "timeline") {
      const code = bodyKids.find((c) => c.type === "code" && c.lang === "timeline");
      if (!attrs.caption) err(line, `${id}: timeline needs a "caption" (used as alt text)`);
      else record.caption = attrs.caption;
      if (!code || !code.value) err(line, `${id}: timeline needs a fenced \`\`\`timeline block`);
      else {
        const res = parseTimeline(code.value);
        const base = code.position?.start.line ?? line;
        if (res.ok) {
          record.timeline = res.timeline;
          record.timelineSource = code.value;
        } else for (const e of res.errors) err(base + e.line, `${id}: ${e.message}`);
      }
    }

    if (type === "chart") {
      const code = bodyKids.find((c) => c.type === "code" && c.lang === "csv");
      if (!code || !code.value) err(line, `${id}: chart needs a fenced \`\`\`csv block`);
      if (!attrs.caption) err(line, `${id}: chart needs a "caption" (used as alt text)`);
      else record.caption = attrs.caption;
      const kind = attrs.kind ?? "bar";
      if (!oneOf(CHART_KINDS, kind)) err(line, `${id}: invalid chart kind "${kind}" (use ${CHART_KINDS.join(", ")})`);
      for (const a of ["x", "y", "unit"] as const) if (!attrs[a]) err(line, `${id}: chart needs attribute "${a}"`);
      if (code?.value && oneOf(CHART_KINDS, kind) && attrs.x && attrs.y && attrs.unit) {
        const res = parseChart(code.value, attrs.x, attrs.y);
        if (typeof res === "string") err(line, `${id}: ${res}`);
        else record.chart = { kind, x: attrs.x, y: attrs.y, unit: attrs.unit, rows: res, ...(attrs.source ? { source: attrs.source } : {}) };
      }
      for (const k of ["kind", "x", "y", "unit", "source"]) delete record.extra[k];
    }

    if (type === "mock") {
      if (!attrs.caption) err(line, `${id}: mock needs a "caption" (used as the frame title)`);
      else record.caption = attrs.caption;
      const fences = bodyKids.filter((c) => c.type === "code").map((c) => ({ lang: c.lang ?? "", meta: c.meta ?? "", value: c.value ?? "" }));
      const res = parseMock(fences, attrs.start, true);
      if (res.ok) record.mock = res.mock;
      else for (const m of res.errors) err(line, `${id}: ${m}`);
      delete record.extra.start;
    }

    records.push(record);
  }

  // Cross-record checks, reported at the record's line.
  const ids = new Set(records.map((r) => r.id));
  const diagramIds = new Set(records.filter((r) => r.type === "diagram").map((r) => r.id));
  for (const r of records) {
    if (r.mock) {
      for (const t of externalSends(r.mock)) {
        if (!diagramIds.has(t)) err(r.line, `${r.id}: data-sends "${t}" is not a flow in this mock or a diagram record`);
      }
    }
    if (r.flow) {
      for (const t of Object.values(r.flow.links)) {
        if (!ids.has(t)) err(r.line, `${r.id}: link "${t}" is not a record in this doc`);
      }
    }
    if (r.sequence) {
      for (const t of Object.values(r.sequence.links)) {
        if (!ids.has(t)) err(r.line, `${r.id}: link "${t}" is not a record in this doc`);
      }
    }
    if (r.chart?.source !== undefined && !ids.has(r.chart.source)) {
      err(r.line, `${r.id}: chart "source" points at unknown id "${r.chart.source}"`);
    }
    for (const c of r.cites ?? []) {
      if (!ids.has(c)) err(r.line, `${r.id}: "cites" points at unknown id "${c}"`);
    }
    if (r.for !== undefined && !ids.has(r.for)) {
      err(r.line, `${r.id}: "for" points at unknown id "${r.for}"`);
    }
  }

  let sections: DocSection[];
  if (declaredSections) {
    sections = declaredSections;
    const known = new Set(sections.map((s) => s.id));
    for (const r of records) {
      if (r.section && !known.has(r.section)) {
        err(r.line, `${r.id}: section "${r.section}" is not declared in frontmatter`);
      }
    }
  } else {
    const order: string[] = [];
    for (const r of records) if (r.section && !order.includes(r.section)) order.push(r.section);
    sections = order.map((id) => ({ id, title: id }));
  }

  errors.sort((a, b) => a.line - b.line);
  const doc: Doc = { title, sections, records };
  return { doc, errors };
}
