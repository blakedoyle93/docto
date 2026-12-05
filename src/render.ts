import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import { AUDIENCES, type Audience, type Doc, type DocRecord, type RecordType } from "./records.js";

export const MERMAID_URL = "https://cdn.jsdelivr.net/npm/mermaid@11.17.2/dist/mermaid.esm.min.mjs";

export const LENS_LABELS: Record<Audience, string> = { po: "PO", eng: "Engineer", vis: "Visual" };

const TYPE_LABELS: Record<RecordType, string> = {
  claim: "Claim",
  evidence: "Evidence",
  decision: "Decision",
  risk: "Risk",
  term: "Term",
  goal: "Goal",
  diagram: "Diagram",
  summary: "Summary",
  answer: "Answer",
};

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Loose node shape so we need no mdast type packages.
interface Node {
  type: string;
  value?: string;
  url?: string;
  children?: Node[];
}

/** Raw HTML in a record body is shown as literal text, never emitted. Unsafe link schemes are dropped. */
function safeMarkdown() {
  return (tree: Node) => {
    const walk = (n: Node) => {
      if (n.type === "html") {
        n.type = "text";
      }
      if ((n.type === "link" || n.type === "image") && n.url && /^\s*(javascript|data|vbscript):/i.test(n.url)) {
        n.url = "#";
      }
      n.children?.forEach(walk);
    };
    walk(tree);
  };
}

const processor = unified().use(remarkParse).use(safeMarkdown).use(remarkRehype).use(rehypeStringify);

export function markdownToHtml(md: string): string {
  return String(processor.processSync(md));
}

function firstLine(md: string): string {
  const line = md.split("\n").find((l) => l.trim() !== "") ?? "";
  const plain = line.replace(/^[#>\-*\s]+/, "").replace(/[*_`]/g, "").trim();
  return plain.length > 110 ? `${plain.slice(0, 107)}...` : plain;
}

function title(r: DocRecord): string {
  if (r.label) return r.label;
  if (r.type === "diagram" && r.caption) return r.caption;
  return firstLine(r.body) || r.id;
}

function isOpen(r: DocRecord): boolean {
  return r.visibility !== "collapsed" && r.depth === "summary";
}

function renderRecord(r: DocRecord, children: DocRecord[], byParent: Map<string, DocRecord[]>): string {
  let body = "";
  if (r.type === "diagram") {
    body =
      `<figure class="diagram" role="img" aria-label="${escapeHtml(r.caption ?? "")}">` +
      `<div class="diagram-out"></div>` +
      `<pre class="diagram-src" data-mermaid>${escapeHtml(r.mermaid ?? "")}</pre>` +
      `<figcaption>${escapeHtml(r.caption ?? "")}</figcaption></figure>`;
  } else {
    body = `<div class="body">${markdownToHtml(r.body)}</div>`;
  }
  const nested = children.length
    ? `<div class="evidence">${children.map((c) => renderRecord(c, byParent.get(c.id) ?? [], byParent)).join("")}</div>`
    : "";
  const status = r.status === "approved" ? "" : `<span class="status status-${r.status}">${r.status}</span>`;
  return (
    `<details class="record type-${r.type}" data-record-id="${escapeHtml(r.id)}" data-type="${r.type}" data-depth="${r.depth}"${isOpen(r) ? " open" : ""}>` +
    `<summary><span class="chip chip-${r.type}">${TYPE_LABELS[r.type]}</span>` +
    `<span class="rtitle${r.label || r.type === "diagram" ? "" : " auto"}">${escapeHtml(title(r))}</span>${status}</summary>` +
    `<div class="rbody">${body}${nested}</div></details>`
  );
}

/** Records visible in a lens: not hidden, audience includes the lens, other lenses' summaries dropped. */
export function recordsForLens(doc: Doc, lens: Audience): DocRecord[] {
  return doc.records.filter(
    (r) => r.visibility !== "hidden" && r.audience.includes(lens) && (r.type !== "summary" || r.lens === lens),
  );
}

/** HTML for one lens. Excluded and hidden records are absent from the output. */
export function renderLens(doc: Doc, lens: Audience): string {
  const visible = recordsForLens(doc, lens);
  const ids = new Set(visible.map((r) => r.id));
  const byParent = new Map<string, DocRecord[]>();
  const top: DocRecord[] = [];
  for (const r of visible) {
    if (r.type === "evidence" && r.for && ids.has(r.for)) {
      byParent.set(r.for, [...(byParent.get(r.for) ?? []), r]);
    } else top.push(r);
  }
  const render = (r: DocRecord) => renderRecord(r, byParent.get(r.id) ?? [], byParent);

  const summaries = top.filter((r) => r.type === "summary");
  const rest = top.filter((r) => r.type !== "summary");

  const parts: string[] = [];
  if (summaries.length) parts.push(`<section class="lens-summary" aria-label="Summary">${summaries.map(render).join("")}</section>`);

  const known = new Set(doc.sections.map((s) => s.id));
  const sections = [...doc.sections];
  for (const r of rest) if (!known.has(r.section)) { known.add(r.section); sections.push({ id: r.section, title: r.section }); }
  for (const s of sections) {
    const inSec = rest.filter((r) => r.section === s.id);
    if (!inSec.length) continue;
    // Records written for this lens first (primary audience), then shared ones; stable otherwise.
    const ordered = [...inSec.filter((r) => r.audience[0] === lens), ...inSec.filter((r) => r.audience[0] !== lens)];
    parts.push(
      `<section class="doc-section" data-section="${escapeHtml(s.id)}"><h2>${escapeHtml(s.title)}</h2>${ordered.map(render).join("")}</section>`,
    );
  }
  if (!parts.length) parts.push(`<p class="empty">Nothing in this lens.</p>`);
  return parts.join("\n");
}

const CSS = `
:root{--bg:#fbfaf7;--fg:#1c1b19;--muted:#6a675f;--card:#fff;--line:#e3dfd5;--accent:#2f5d8a;--accent-fg:#fff;
--c-claim:#2f5d8a;--c-evidence:#5b6b2f;--c-decision:#7a3f8f;--c-risk:#b3402a;--c-term:#6a675f;--c-goal:#1f7a5a;--c-diagram:#8a5a1f;--c-summary:#1c1b19;--c-answer:#2a7a8a}
@media (prefers-color-scheme:dark){:root{--bg:#161614;--fg:#ecebe6;--muted:#a09d94;--card:#1f1f1c;--line:#34332e;--accent:#8fb8e3;--accent-fg:#101010;
--c-claim:#8fb8e3;--c-evidence:#b5c67a;--c-decision:#d3a1e6;--c-risk:#f0937f;--c-term:#a09d94;--c-goal:#7fd1b0;--c-diagram:#e6bd86;--c-summary:#ecebe6;--c-answer:#85cbd9}}
*{box-sizing:border-box}
html{color-scheme:light dark}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;overflow-wrap:anywhere}
.bar{position:sticky;top:0;z-index:5;background:var(--bg);border-bottom:1px solid var(--line);padding:.6rem 1rem;display:flex;flex-wrap:wrap;gap:.5rem 1rem;align-items:center;justify-content:space-between}
.bar h1{font-size:1rem;margin:0;font-weight:650;flex:1 1 12rem;min-width:0}
.lenses{display:flex;gap:.25rem}
.lenses a{padding:.45rem .8rem;min-height:44px;display:inline-flex;align-items:center;border:1px solid var(--line);border-radius:999px;color:var(--fg);text-decoration:none;font-size:.9rem}
.lenses a[aria-current=true]{background:var(--accent);color:var(--accent-fg);border-color:var(--accent)}
main{max-width:50rem;margin:0 auto;padding:1rem}
h2{font-size:1.15rem;margin:2rem 0 .75rem;padding-bottom:.3rem;border-bottom:1px solid var(--line)}
.record{background:var(--card);border:1px solid var(--line);border-radius:8px;margin:.6rem 0}
.record>summary{cursor:pointer;padding:.7rem .8rem;display:flex;flex-wrap:wrap;gap:.4rem .6rem;align-items:baseline;min-height:44px;list-style:none}
.record>summary::-webkit-details-marker{display:none}
.record>summary::after{content:"+";margin-left:auto;color:var(--muted);font-weight:700}
.record[open]>summary::after{content:"\\2212"}
.rtitle{font-weight:600;flex:1 1 12rem;min-width:0}
.rbody{padding:0 .8rem .8rem}
.rbody>.body>:first-child{margin-top:0}.rbody p{margin:.5rem 0}
.chip{font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.04em;padding:.1rem .45rem;border-radius:4px;border:1px solid currentColor;white-space:nowrap}
.chip-claim{color:var(--c-claim)}.chip-evidence{color:var(--c-evidence)}.chip-decision{color:var(--c-decision)}.chip-risk{color:var(--c-risk)}.chip-term{color:var(--c-term)}.chip-goal{color:var(--c-goal)}.chip-diagram{color:var(--c-diagram)}.chip-summary{color:var(--c-summary)}.chip-answer{color:var(--c-answer)}
.status{font-size:.75rem;color:var(--muted);font-style:italic}
.lens-summary .record{border-color:var(--accent)}
.evidence{margin-top:.6rem;padding-left:.6rem;border-left:3px solid var(--c-evidence)}
.evidence .record{background:transparent}
.diagram{margin:0;overflow-x:auto}
.diagram-out svg{max-width:none!important;min-width:min(100%,720px);width:720px;height:auto}
@media(min-width:900px){.diagram-out svg{width:100%;max-width:100%!important}}
.record[open]>summary .rtitle.auto{display:none}
.diagram-src{display:none;white-space:pre-wrap;background:var(--bg);border:1px solid var(--line);padding:.6rem;border-radius:6px;font-size:.85rem}
.diagram.failed .diagram-src{display:block}
.diagram-err{color:var(--c-risk);font-size:.85rem;margin:.4rem 0}
figcaption{color:var(--muted);font-size:.85rem;margin-top:.4rem}
pre{overflow-x:auto;max-width:100%}code{font-size:.9em}
table{display:block;overflow-x:auto;border-collapse:collapse}th,td{border:1px solid var(--line);padding:.3rem .5rem}
a{color:var(--accent)}
.empty{color:var(--muted)}
`;

const SCRIPT = `
const LENSES=${JSON.stringify(AUDIENCES)};
const main=document.getElementById("doc");
function lensFromHash(){const m=/lens=(\\w+)/.exec(location.hash);return m&&LENSES.includes(m[1])?m[1]:LENSES[0];}
const dark=matchMedia("(prefers-color-scheme: dark)");
let mermaid=null,mermaidFailed=false,seq=0;
async function loadMermaid(){
  if(mermaid||mermaidFailed)return mermaid;
  try{mermaid=(await import(${JSON.stringify(MERMAID_URL)})).default;}catch(e){mermaidFailed=true;}
  return mermaid;
}
async function renderDiagrams(){
  const figs=[...main.querySelectorAll("figure.diagram")];
  if(!figs.length)return;
  const m=await loadMermaid();
  for(const fig of figs){
    const src=fig.querySelector("[data-mermaid]").textContent;
    const out=fig.querySelector(".diagram-out");
    fig.querySelector(".diagram-err")?.remove();
    fig.classList.remove("failed");out.innerHTML="";
    const fail=(msg)=>{fig.classList.add("failed");const p=document.createElement("p");p.className="diagram-err";p.textContent=msg;fig.insertBefore(p,fig.querySelector("[data-mermaid]"));};
    if(!m){fail("Mermaid could not be loaded. Showing the source.");continue;}
    try{
      m.initialize({startOnLoad:false,securityLevel:"strict",theme:dark.matches?"dark":"default"});
      const r=await m.render("mmd"+(seq++),src);
      out.innerHTML=r.svg;
    }catch(e){fail("Diagram error: "+(e&&e.message?e.message:String(e)));}
  }
}
function applyLens(){
  const lens=lensFromHash();
  const t=document.getElementById("lens-"+lens);
  main.replaceChildren(t.content.cloneNode(true));
  document.querySelectorAll(".lenses a").forEach(a=>a.setAttribute("aria-current",String(a.dataset.lens===lens)));
  main.dataset.lens=lens;
  renderDiagrams();
}
addEventListener("hashchange",applyLens);
dark.addEventListener("change",renderDiagrams);
applyLens();
`;

export function renderDoc(doc: Doc): string {
  const nav = AUDIENCES.map(
    (l) => `<a href="#lens=${l}" data-lens="${l}" aria-current="${l === AUDIENCES[0]}">${LENS_LABELS[l]}</a>`,
  ).join("");
  const templates = AUDIENCES.map((l) => `<template id="lens-${l}">${renderLens(doc, l)}</template>`).join("\n");
  const first = AUDIENCES[0]!;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(doc.title)}</title>
<style>${CSS}</style>
</head>
<body>
<header class="bar"><h1>${escapeHtml(doc.title)}</h1><nav class="lenses" aria-label="Lens">${nav}</nav></header>
<main id="doc" data-lens="${first}">
${renderLens(doc, first)}
</main>
${templates}
<script type="module">${SCRIPT}</script>
</body>
</html>
`;
}
