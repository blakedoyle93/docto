// HTML and CSS for the intake records: problem (quote card), impact (stat tile), options (table), figure (image).
// Everything an author typed is escaped here: these bodies are never run through markdown.
import { type DecisionState, type DocRecord, type ProblemSource } from "./records.js";

const num = (n: number) => n.toLocaleString("en-US");
import { shortDate } from "./decisions.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export const PROBLEM_SOURCE_LABELS: Record<ProblemSource, string> = { slack: "Slack", email: "Email", meeting: "Meeting", ticket: "Ticket", call: "Call", other: "Source" };

/** Host and the start of the path: enough to recognise a link without printing all of it. */
function linkLabel(url: string): string {
  try {
    const u = new URL(url);
    const text = `${u.hostname.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname}`;
    return text.length > 40 ? `${text.slice(0, 39)}…` : text;
  } catch {
    return "";
  }
}

/** The customer's words as a quote card: source chip, who and when, then the follow-up questions still open. */
export function problemHtml(r: DocRecord): string {
  const p = r.problem;
  if (!p) return "";
  const paras = p.quote.split(/\n{2,}/).map((t) => `<p>${esc(t).replace(/\n/g, "<br>")}</p>`).join("");
  const kind = `<span class="src-k">${PROBLEM_SOURCE_LABELS[p.source]}</span>`;
  const chip = p.url
    ? `<a class="src-chip pq-src" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${kind}<span class="src-l">${esc(linkLabel(p.url))}</span></a>`
    : `<span class="src-chip pq-src">${kind}</span>`;
  const who = p.from ? `<b>${esc(p.from)}</b>` : "";
  const when = p.date ? `<time datetime="${p.date}">${shortDate(p.date, true)}</time>` : "";
  const open = p.questions.filter((q) => !q.done).length;
  const ask = p.questions.length
    ? `<div class="pq-ask"><p class="pq-ask-h">Follow-up questions <span class="pq-n">${open ? `${open} open` : "all answered"}</span></p><ul>` +
      p.questions.map((q) => `<li class="pq-q${q.done ? " pq-done" : ""}"><span class="pq-box" aria-hidden="true"></span><span class="vh">${q.done ? "Answered" : "Open"}: </span>${esc(q.text)}</li>`).join("") +
      `</ul></div>`
    : "";
  return `<div class="pq"><p class="pq-k">The customer’s words</p><blockquote>${paras}</blockquote><p class="pq-foot">${who}${when}${chip}</p>${ask}</div>`;
}

/** Confidence as a ring: n fifths of the circle drawn, the number inside. */
export function ringHtml(n: number): string {
  return (
    `<span class="ring" role="img" aria-label="Confidence ${n} of 5">` +
    `<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="ring-t" cx="12" cy="12" r="9"/><circle class="ring-v" cx="12" cy="12" r="9" pathLength="100" stroke-dasharray="${n * 20} 100" transform="rotate(-90 12 12)"/></svg>` +
    `<span class="ring-n" aria-hidden="true">${n}/5</span></span>`
  );
}

/** One stat tile: who, the big number with "of N" and the unit, a share bar when there is a total, the source and the ring. */
export function impactHtml(r: DocRecord): string {
  const m = r.impact;
  if (!m) return "";
  const of = m.of !== undefined ? `<span class="tile-of">of ${num(m.of)}</span>` : "";
  const share = m.of !== undefined ? Math.round((m.count / m.of) * 100) : null;
  const bar = share !== null ? `<span class="tile-bar" aria-hidden="true"><span style="width:${Math.max(share, m.count > 0 ? 1 : 0)}%"></span></span><span class="tile-pct">${share < 1 && m.count > 0 ? "under 1" : share}%</span>` : "";
  const src = m.source ? `<span class="tile-s">${esc(m.source)}</span>` : "";
  const ring = m.confidence !== undefined ? ringHtml(m.confidence) : "";
  const note = r.body ? `<p class="tile-note">${esc(r.body)}</p>` : "";
  return (
    `<div class="tile"><p class="tile-w">${esc(m.who)}</p>` +
    `<p class="tile-v"><b class="tile-n">${num(m.count)}</b>${of}<span class="tile-u">${esc(m.unit)}</span></p>` +
    (bar ? `<p class="tile-share">${bar}</p>` : "") +
    note +
    (src || ring ? `<p class="tile-f">${src}${ring}</p>` : "") +
    `</div>`
  );
}

const OPTION_STATE: Record<DecisionState, string> = { proposed: "Proposed", made: "Chosen", superseded: "Superseded", rejected: "Rejected" };

/**
 * Options on shared criteria. The chosen row is highlighted and says Proposed until its decision is made, then Chosen.
 * A row with a decision opens it; `look` gives that decision's state and whether it is in this lens.
 */
export function optionsHtml(r: DocRecord, look: (id: string) => { state: DecisionState; shown: boolean } | undefined): string {
  const o = r.options;
  if (!o) return "";
  const head = `<th scope="col">Option</th>${o.criteria.map((c) => `<th scope="col">${esc(c)}</th>`).join("")}`;
  const rows = o.rows.map((row) => {
    const on = row.key === o.chosen;
    const d = row.decision ? look(row.decision) : undefined;
    const title = d?.shown
      ? `<a class="opt-t" href="#rec-${esc(row.decision as string)}" data-jump="${esc(row.decision as string)}">${esc(row.title)}</a>`
      : `<span class="opt-t">${esc(row.title)}</span>`;
    let chip = "";
    if (on) chip = `<span class="opt-chip opt-chosen">${d ? OPTION_STATE[d.state] : "Chosen"}</span>`;
    else if (d && (d.state === "rejected" || d.state === "superseded")) chip = `<span class="opt-chip">${OPTION_STATE[d.state]}</span>`;
    return (
      `<tr class="opt${on ? " opt-on" : ""}" data-opt="${esc(row.key)}">` +
      `<th scope="row"><span class="opt-h"><span class="opt-k">${esc(row.key)}</span>${title}</span>${chip}</th>` +
      row.values.map((v, i) => `<td data-h="${esc(o.criteria[i] ?? "")}">${v ? esc(v) : "\u2014"}</td>`).join("") +
      `</tr>`
    );
  });
  return `<div class="opts-wrap"><table class="opts"><thead><tr>${head}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

export const INTAKE_CSS = `
.pq{position:relative;padding:16px 20px 16px 23px;border:1px solid var(--hair);border-radius:var(--r);background:var(--amber-soft)}
.pq::before{content:"";position:absolute;left:-1px;top:-1px;bottom:-1px;width:4px;background:var(--amber);border-radius:var(--r) 0 0 var(--r)}
.pq-k{margin:0 0 8px;color:var(--amber);font:700 var(--t1)/1.2 var(--sans);letter-spacing:.08em;text-transform:uppercase}
.pq blockquote{margin:0;font:italic 400 var(--t4)/1.42 var(--serif);text-wrap:pretty}
.pq blockquote p{margin:0}.pq blockquote p+p{margin-top:.55em}
.rbody .pq-foot{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;margin:14px 0 0;color:var(--graphite);font:500 var(--t2)/1.3 var(--sans)}
.pq-foot b{color:var(--ink);font-weight:700}
.pq-src{background:var(--paper)}
.pq-ask{margin-top:14px;padding-top:12px;border-top:1px dashed var(--hair)}
.rbody .pq-ask-h{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;margin:0 0 6px;font:700 var(--t1)/1.2 var(--sans);letter-spacing:.08em;text-transform:uppercase;color:var(--graphite)}
.pq-n{color:var(--amber)}
.pq-q{display:grid;grid-template-columns:18px minmax(0,1fr);gap:10px;align-items:start;padding:5px 0;font:500 var(--t2)/1.4 var(--sans)}
.pq-box{width:16px;height:16px;margin-top:2px;border:1.5px solid var(--ink);border-radius:var(--r);background:var(--paper)}
.pq-done{color:var(--graphite);text-decoration:line-through}
.pq-done .pq-box{border-color:var(--graphite);background:var(--graphite) linear-gradient(135deg,transparent 0 100%);position:relative}
.pq-done .pq-box::after{content:"";position:absolute;left:4px;top:1px;width:4px;height:8px;border:solid var(--paper);border-width:0 2px 2px 0;transform:rotate(45deg)}
@media (max-width:699px){.pq{padding:14px 14px 14px 18px}.pq blockquote{font-size:19px}}
`;

export const IMPACT_CSS = `
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,232px),1fr));gap:12px;margin:8px 0 12px}
.tiles>.rec{position:relative;display:flex;flex-direction:column;min-width:0;padding:14px 16px 4px;border:1px solid var(--hair);border-top:3px solid var(--k);border-radius:var(--r)}
.tiles>.rec>summary{position:absolute;top:4px;right:8px;display:flex;min-height:0;padding:0;pointer-events:none;grid-template-columns:none}
.tiles>.rec>summary::after{display:none}
.tiles>.rec>summary .chip,.tiles>.rec>summary .rtitle,.tiles>.rec>summary .pulls{display:none}
.tiles>.rec>summary .slug{flex-direction:row;padding:0}
.tiles>.rec>.rbody{display:flex;flex-direction:column;flex:1;padding:0;max-width:none}
.tiles>.rec>.rbody>.tile{flex:1}
.tiles>.rec>.rbody>.rec-foot{margin-top:0}
.tile{display:flex;flex-direction:column;gap:6px;min-width:0}
.rbody .tile p{margin:0}
.rbody .tile-w{padding-right:8px;color:var(--graphite);font:700 var(--t1)/1.3 var(--sans);letter-spacing:.08em;text-transform:uppercase}
.rbody .tile-v{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px}
.tile-n{font:600 var(--t6)/1 var(--serif);letter-spacing:-.02em;font-variant-numeric:lining-nums tabular-nums}
.tile-of{color:var(--graphite);font:500 var(--t3)/1.2 var(--sans);font-variant-numeric:lining-nums}
.tile-u{flex:1 1 100%;font:500 var(--t2)/1.3 var(--sans)}
.rbody .tile-share{display:flex;align-items:center;gap:8px}
.tile-bar{flex:1;height:6px;background:var(--hair);border-radius:var(--round);overflow:hidden}
.tile-bar>span{display:block;height:100%;min-width:2px;background:var(--k);border-radius:var(--round)}
.tile-pct{color:var(--graphite);font:700 var(--t1)/1 var(--sans);font-variant-numeric:lining-nums;white-space:nowrap}
.rbody .tile-note{color:var(--graphite);font:500 var(--t2)/1.4 var(--sans)}
.rbody .tile-f{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:auto;padding-top:8px;border-top:1px solid var(--hair);color:var(--graphite);font:500 var(--t1)/1.35 var(--sans)}
.tile-s{min-width:0}
.ring{display:inline-flex;align-items:center;gap:5px;margin-left:auto;flex:none;color:var(--ink);font:700 var(--t1)/1 var(--sans);font-variant-numeric:lining-nums}
.ring svg{width:22px;height:22px;flex:none}
.ring-t{fill:none;stroke:var(--hair);stroke-width:3}
.ring-v{fill:none;stroke:var(--k,var(--ink));stroke-width:3;stroke-linecap:butt}
@media (max-width:699px){.tiles{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.tiles>.rec{padding:12px 12px 2px}.tiles>.rec:first-child:nth-last-child(odd){grid-column:1/-1}.tile-n{font-size:var(--t5)}}
`;

export const OPTIONS_CSS = `
.opts-wrap{border:1px solid var(--hair);border-radius:var(--r);overflow-x:auto}
.rbody table.opts{display:table;width:100%;border-collapse:collapse;font:500 var(--t2)/1.4 var(--sans)}
.opts th,.opts td{border:0;border-bottom:1px solid var(--hair);padding:12px 14px;text-align:left;vertical-align:top}
.opts thead th{padding:9px 14px;background:color-mix(in oklch,var(--ink) 6%,var(--paper));color:var(--graphite);font:700 var(--t1)/1.2 var(--sans);letter-spacing:.08em;text-transform:uppercase;white-space:nowrap}
.opts tbody tr:last-child>*{border-bottom:0}
.opts tbody th{width:42%;font-weight:400}
.opt-h{display:grid;grid-template-columns:auto minmax(0,1fr);gap:10px;align-items:start}
.opt-k{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;padding:0 6px;border:1px solid var(--ink);border-radius:var(--r);font:700 var(--t1)/1 var(--sans)}
.opt-t{font:700 var(--t2)/1.4 var(--sans);color:var(--ink)}
a.opt-t{text-decoration:underline;text-decoration-color:var(--graphite);text-underline-offset:.2em}
a.opt-t:hover{text-decoration-color:var(--ink)}
.opt-chip{display:inline-flex;align-items:center;min-height:22px;margin:8px 0 0 34px;padding:2px 9px;border:1px solid var(--graphite);border-radius:var(--round);color:var(--graphite);font:700 11px/1.2 var(--sans);letter-spacing:.08em;text-transform:uppercase;white-space:nowrap}
.opt-chosen{border-color:var(--k-evidence);background:var(--k-evidence);color:var(--paper)}
.opt-on>*{background:color-mix(in oklch,var(--k-evidence) 13%,var(--paper))}
.opt-on>th{box-shadow:inset 4px 0 0 var(--k-evidence)}
.opt-on .opt-k{border-color:var(--k-evidence);background:var(--k-evidence);color:var(--paper)}
@media (min-width:1000px){.rec[data-type="options"]>.rbody{max-width:calc(150px + 860px)}}
@media (max-width:699px){
.opts-wrap{overflow-x:visible}
.rbody table.opts,.opts tbody,.opts tr,.opts th,.opts td{display:block;width:auto}
.opts thead{display:none}
.opts tbody tr{padding:10px 0 8px;border-bottom:1px solid var(--hair)}
.opts tbody tr:last-child{border-bottom:0}
.opts tbody th,.opts td{border:0;padding:3px 12px;background:none}
.opts tbody th{width:auto;padding-bottom:8px}
.opts td[data-h]{display:grid;grid-template-columns:96px minmax(0,1fr);gap:10px}
.opts td[data-h]::before{content:attr(data-h);padding-top:2px;color:var(--graphite);font:700 var(--t1)/1.3 var(--sans);letter-spacing:.08em;text-transform:uppercase;overflow-wrap:anywhere}
.opt-on>*{background:none}.opt-on>th{box-shadow:none}
.opts tr.opt-on{background:color-mix(in oklch,var(--k-evidence) 13%,var(--paper));box-shadow:inset 4px 0 0 var(--k-evidence)}
}
`;
