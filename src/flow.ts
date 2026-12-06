// Flow parser: Mermaid flowchart subset plus `link NODE record-id` for click-through.
// Pure: source text in, typed model or line-numbered errors out. Layout and drawing live elsewhere.
import { sourceProblem } from "./source-limits.js";

export const FLOW_DIRS = ["LR", "RL", "TD", "TB", "BT"] as const;
export type FlowDir = (typeof FLOW_DIRS)[number];
export type FlowShape = "box" | "round" | "diamond" | "pill";
export type FlowEdgeStyle = "solid" | "open" | "dotted" | "thick";

/** What a box stands for, drawn as a small icon: `NODE kind=person`. Anything else is no icon. */
export const FLOW_KINDS = ["person", "service", "database", "queue", "external"] as const;
export type FlowKind = (typeof FLOW_KINDS)[number];
export interface FlowNode { id: string; label: string; shape: FlowShape; group?: string; kind?: FlowKind; line: number }
export interface FlowEdge { from: string; to: string; label?: string; style: FlowEdgeStyle; line: number }
export interface FlowGroup { id: string; title: string; parent?: string; line: number }
export interface Flow {
  dir: FlowDir;
  nodes: FlowNode[];
  edges: FlowEdge[];
  groups: FlowGroup[];
  /** node id -> record id */
  links: Record<string, string>;
}
export interface FlowError { line: number; message: string }
export type FlowResult = { ok: true; flow: Flow } | { ok: false; errors: FlowError[] };

export const MAX_FLOW_NODES = 60;
export const MAX_FLOW_EDGES = 120;
const MAX_LABEL = 80;

// A hyphen belongs to an id unless it starts an edge operator, so A-->B and a-b both work.
const ID = /^[A-Za-z_](?:\w|-(?![-.>]))*/;
/** The same pattern, matched in place at lastIndex: no copy of the rest of the line for each node. */
const ID_AT = new RegExp(ID.source.slice(1), "y");
const EDGE_OPS: [string, FlowEdgeStyle][] = [
  ["-.->", "dotted"],
  ["-->", "solid"],
  ["==>", "thick"],
  ["---", "open"],
];
const SHAPES: { open: string; close: string; shape: FlowShape }[] = [
  { open: "([", close: "])", shape: "pill" },
  { open: "[", close: "]", shape: "box" },
  { open: "(", close: ")", shape: "round" },
  { open: "{", close: "}", shape: "diamond" },
];

class LineError extends Error {}
const fail = (message: string): never => {
  throw new LineError(message);
};

interface NodeTok { id: string; label?: string; shape?: FlowShape; end: number }

function readNode(s: string, at: number): NodeTok {
  ID_AT.lastIndex = at;
  const m = ID_AT.exec(s);
  if (!m) return fail(`expected a node id at "${s.slice(at, at + 12)}"`);
  const id = m[0];
  let i = at + id.length;
  for (const sh of SHAPES) {
    if (!s.startsWith(sh.open, i)) continue;
    i += sh.open.length;
    let label: string;
    if (s[i] === '"') {
      // A quoted label ends at the next quote that is not written \" (which is a quote in the label).
      let q = i + 1;
      while (q < s.length && s[q] !== '"') q += s[q] === "\\" && q + 1 < s.length ? 2 : 1;
      if (q >= s.length) return fail("unbalanced quote");
      label = s.slice(i + 1, q).replace(/\\(["\\])/g, "$1");
      i = q + 1;
      if (!s.startsWith(sh.close, i)) return fail(`expected "${sh.close}" after the quoted label`);
    } else {
      const c = s.indexOf(sh.close, i);
      if (c < 0) return fail(`missing "${sh.close}"`);
      label = s.slice(i, c);
      i = c;
    }
    i += sh.close.length;
    label = label.trim();
    if (!label) return fail(`node ${id} has an empty label`);
    if (label.length > MAX_LABEL) return fail(`label of ${id} is longer than ${MAX_LABEL} characters`);
    return { id, label, shape: sh.shape, end: i };
  }
  return { id, end: i };
}

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "group";

const KIND_LINE = new RegExp(`^(${ID.source.slice(1)})\\s+kind=(\\S*)$`);

export function parseFlow(src: string): FlowResult {
  const errors: FlowError[] = [];
  const nodes = new Map<string, FlowNode>();
  const bare = new Set<string>();
  const edges: FlowEdge[] = [];
  const groups: FlowGroup[] = [];
  const links: Record<string, string> = {};
  const linkLines: Record<string, number> = {};
  const kinds: Record<string, string> = {};
  const kindLines: Record<string, number> = {};
  const stack: string[] = [];
  let dir: FlowDir | null = null;
  const tooBig = sourceProblem(src);
  if (tooBig) return { ok: false, errors: [tooBig] };

  const touch = (t: NodeTok, line: number) => {
    if (t.id === "end") fail(`"end" is reserved, pick another node id`);
    if (groups.some((g) => g.id === t.id)) fail(`${t.id} is already a subgraph id`);
    const prev = nodes.get(t.id);
    // A node named again inside a subgraph block belongs to it, even when an earlier line (an edge above the block) made it first.
    if (prev && !prev.group && stack.length) prev.group = stack[stack.length - 1] as string;
    if (!prev) {
      const group = stack[stack.length - 1];
      nodes.set(t.id, { id: t.id, label: t.label ?? t.id, shape: t.shape ?? "box", ...(group ? { group } : {}), line });
      if (t.label === undefined) bare.add(t.id);
      return;
    }
    if (t.label === undefined) return;
    if (bare.has(t.id)) {
      bare.delete(t.id);
      prev.label = t.label;
      prev.shape = t.shape as FlowShape;
    } else if (prev.label !== t.label || prev.shape !== t.shape) fail(`${t.id} is defined twice with different labels`);
  };

  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const n = i + 1;
    const line = (lines[i] as string).trim();
    if (!line || line.startsWith("%%")) continue;
    try {
      if (dir === null) {
        const h = /^(?:flowchart|graph)\s+(\w+)$/.exec(line);
        if (!h) return { ok: false, errors: [{ line: n, message: `start with "flowchart LR" (or TD, RL, BT)` }] };
        if (!(FLOW_DIRS as readonly string[]).includes(h[1] as string)) return { ok: false, errors: [{ line: n, message: `unknown direction "${h[1]}"` }] };
        dir = h[1] as FlowDir;
        continue;
      }
      if (/^(click|style|classDef|class|linkStyle)\b/.test(line)) fail(`"${line.split(/\s/)[0]}" is not supported, use "link NODE record-id" for click-through`);
      const lk = /^link\s+(\S+)\s+(\S+)$/.exec(line);
      if (lk) {
        links[lk[1] as string] = lk[2] as string;
        linkLines[lk[1] as string] = n;
        continue;
      }
      // Only "ID kind=word": a box whose label ends in such a word, X[set kind=premium], is still a box.
      const kd = KIND_LINE.exec(line);
      if (kd) {
        kinds[kd[1] as string] = kd[2] as string;
        kindLines[kd[1] as string] = n;
        continue;
      }
      if (line === "end") {
        if (!stack.length) fail(`"end" without "subgraph"`);
        stack.pop();
        continue;
      }
      const sg = /^subgraph\s+(.+)$/.exec(line);
      if (sg) {
        const rest = (sg[1] as string).trim();
        const withId = /^([A-Za-z_][\w-]*)\s*\[(?:"([^"]*)"|([^\]]*))\]$/.exec(rest);
        const id = withId ? (withId[1] as string) : slug(rest);
        const title = (withId ? (withId[2] ?? withId[3] ?? "") : rest.replace(/^"|"$/g, "")).trim();
        if (!title) fail("subgraph needs a title");
        if (nodes.has(id) || groups.some((g) => g.id === id)) fail(`${id} is already used`);
        const parent = stack[stack.length - 1];
        groups.push({ id, title, ...(parent ? { parent } : {}), line: n });
        stack.push(id);
        continue;
      }
      // statement: node (op node)*
      let t = readNode(line, 0);
      touch(t, n);
      let pos = t.end;
      let count = 0;
      for (;;) {
        while (line[pos] === " ") pos++;
        if (pos >= line.length) break;
        const op = EDGE_OPS.find(([o]) => line.startsWith(o, pos));
        if (!op) {
          if (line[pos] === "-" || line[pos] === "=" || line[pos] === ".") fail(`unsupported edge at "${line.slice(pos, pos + 6)}", use -->, ---, -.-> or ==>`);
          fail(`unexpected "${line.slice(pos, pos + 12)}"`);
        }
        const [opText, style] = op as [string, FlowEdgeStyle];
        pos += opText.length;
        let label: string | undefined;
        if (line[pos] === "|") {
          const c = line.indexOf("|", pos + 1);
          if (c < 0) fail(`edge label missing closing "|"`);
          label = line.slice(pos + 1, c).trim().replace(/^"|"$/g, "");
          if (!label) fail("empty edge label");
          if (label.length > MAX_LABEL) fail(`edge label is longer than ${MAX_LABEL} characters`);
          pos = c + 1;
        }
        while (line[pos] === " ") pos++;
        const next = readNode(line, pos);
        touch(next, n);
        edges.push({ from: t.id, to: next.id, ...(label ? { label } : {}), style, line: n });
        t = next;
        pos = next.end;
        count++;
      }
      if (count === 0 && t.label === undefined && !nodes.has(t.id)) fail("empty statement");
    } catch (e) {
      if (!(e instanceof LineError)) throw e;
      errors.push({ line: n, message: e.message });
    }
  }

  if (dir === null) return { ok: false, errors: [{ line: 1, message: `empty, start with "flowchart LR"` }] };
  if (stack.length) errors.push({ line: lines.length, message: `subgraph "${stack[stack.length - 1]}" is not closed with "end"` });
  if (nodes.size > MAX_FLOW_NODES) errors.push({ line: 1, message: `${nodes.size} nodes, the limit is ${MAX_FLOW_NODES}` });
  if (edges.length > MAX_FLOW_EDGES) errors.push({ line: 1, message: `${edges.length} edges, the limit is ${MAX_FLOW_EDGES}` });
  if (edges.length === 0 && !errors.length) errors.push({ line: 1, message: "no edges, add at least one A --> B" });
  for (const id of Object.keys(links)) {
    if (!nodes.has(id)) errors.push({ line: linkLines[id] as number, message: `link: no node "${id}"` });
  }
  for (const id of Object.keys(kinds)) {
    const node = nodes.get(id);
    if (!node) errors.push({ line: kindLines[id] as number, message: `kind: no node "${id.slice(0, 40)}"` });
    else if ((FLOW_KINDS as readonly string[]).includes(kinds[id] as string)) node.kind = kinds[id] as FlowKind;
  }
  if (errors.length) return { ok: false, errors: errors.sort((a, b) => a.line - b.line) };
  return { ok: true, flow: { dir, nodes: [...nodes.values()], edges, groups, links } };
}
