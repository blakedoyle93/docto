import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkDirective from "remark-directive";
import { parse as parseYaml } from "yaml";
import {
  AUDIENCES,
  DEPTHS,
  RECORD_TYPES,
  STATUSES,
  VISIBILITIES,
  type Audience,
  type Doc,
  type DocRecord,
  type DocSection,
  type ParseError,
  type ParseResult,
  type RecordType,
} from "./records.js";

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

    let audience: Audience[] = [...AUDIENCES];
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
    };
    if (label) record.label = label;

    const known = new Set(["id", "section", "audience", "depth", "visibility", "status", "for", "lens", "caption"]);
    for (const [k, v] of Object.entries(attrs)) if (!known.has(k)) record.extra[k] = v;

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

    records.push(record);
  }

  // Cross-record checks, reported at the record's line.
  const ids = new Set(records.map((r) => r.id));
  for (const r of records) {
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
