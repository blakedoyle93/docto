// HTML and CSS for the intake records: problem (quote card), impact (stat tile), options (table), figure (image).
// Everything an author typed is escaped here: these bodies are never run through markdown.
import { slackQuoteHtml } from "./slack.js";
import { safeUrl } from "./url-policy.js";
import { type DecisionState, type DocRecord, type FigureLoad, type ProblemSource } from "./records.js";

const num = (n: number) => n.toLocaleString("en-US");
import { shortDate } from "./decisions.js";
import { stillWords } from "./refresh.js";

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
  // The quote is the customer's words, usually pasted: Slack links and emphasis are shown as such, nothing else is markup.
  const paras = slackQuoteHtml(p.quote);
  const kind = `<span class="src-k">${PROBLEM_SOURCE_LABELS[p.source]}</span>`;
  // A pill that says only "Source" says nothing: with no link and no named kind, there is no pill.
  const chip = p.url
    ? `<a class="src-chip pq-src" href="${esc(safeUrl(p.url) ?? "#")}" target="_blank" rel="noopener noreferrer">${kind}<span class="src-l">${esc(linkLabel(p.url))}</span></a>`
    : p.source === "other" ? "" : `<span class="src-chip pq-src">${kind}</span>`;
  const who = p.from ? `<b>${esc(p.from)}</b>` : "";
  const when = p.date ? `<time datetime="${p.date}">${shortDate(p.date, true)}</time>` : "";
  const open = p.questions.filter((q) => !q.done).length;
  const ask = p.questions.length
    ? `<div class="pq-ask"><p class="pq-ask-h">Follow-up questions <span class="pq-n">· ${open ? `${open} open` : "all answered"}</span></p><ul>` +
      p.questions.map((q) => `<li class="pq-q${q.done ? " pq-done" : ""}"><span class="pq-box" aria-hidden="true"></span><span class="vh">${q.done ? "Answered" : "Open"}: </span>${esc(q.text)}</li>`).join("") +
      `</ul></div>`
    : "";
  return `<div class="pq"><blockquote>${paras}</blockquote>${who || when || chip ? `<p class="pq-foot">${who}${when}${chip}</p>` : ""}${ask}</div>`;
}

/** Confidence as a ring: n fifths of the circle drawn, then the words "Confidence n of 5" (P3: say what the fraction counts). */
export function ringHtml(n: number): string {
  return (
    `<span class="ring" role="img" aria-label="Confidence ${n} of 5">` +
    `<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="ring-t" cx="12" cy="12" r="9"/><circle class="ring-v" cx="12" cy="12" r="9" pathLength="100" stroke-dasharray="${n * 20} 100" transform="rotate(-90 12 12)"/></svg>` +
    `<span class="ring-n" aria-hidden="true">Confidence ${n} of 5</span></span>`
  );
}

/**
 * One stat tile: who, the big number with "of N" and the unit, a share bar when there is a total, the source and the ring.
 * The ring follows the claim rule (R3-E, 2026-12-11): drawn only at 1 or 2 of 5, or when an open conflict names the
 * impact (`disputed`); a row of 4s and 5s is noise. Author and reader pages alike.
 */
export function impactHtml(r: DocRecord, elAttr: (key: string) => string = () => "", disputed = false): string {
  const m = r.impact;
  if (!m) return "";
  const of = m.of !== undefined ? `<span class="tile-of">of ${num(m.of)}</span>` : "";
  const share = m.of !== undefined ? Math.round((m.count / m.of) * 100) : null;
  const bar = share !== null ? `<span class="tile-bar" aria-hidden="true"><span style="width:${Math.max(share, m.count > 0 ? 1 : 0)}%"></span></span><span class="tile-pct">${share < 1 && m.count > 0 ? "under 1" : share}%</span>` : "";
  const src = m.source ? `<span class="tile-s">${esc(m.source)}</span>` : "";
  const ring = m.confidence !== undefined && (m.confidence <= 2 || disputed) ? ringHtml(m.confidence) : "";
  const note = r.body ? `<p class="tile-note">${esc(r.body)}</p>` : "";
  return (
    `<div class="tile" role="group" aria-label="${esc(m.who)}"${elAttr("tile")}><p class="tile-w">${esc(m.who)}</p>` +
    // With no total the unit rides the figure's baseline in the "of N" size ("18,460 GBP"), so every tile's second row lines up (P2).
    `<p class="tile-v"><b class="tile-n">${num(m.count)}</b>${of}<span class="tile-u${of ? "" : " tile-u-in"}">${esc(m.unit)}</span></p>` +
    (bar ? `<p class="tile-share">${bar}</p>` : "") +
    note +
    (src || ring ? `<p class="tile-f">${src}${ring}</p>` : "") +
    `</div>`
  );
}

const OPTION_STATE: Record<DecisionState, string> = { proposed: "Proposed", made: "Chosen", superseded: "Superseded", rejected: "Rejected" };

/**
 * How wide each column should be, in whole percent adding to 100: the option column first, then one per criterion. A
 * column's weight is its longest cell (the option's key and title for the first), kept between a floor and a ceiling so a
 * one-word column is not squeezed to nothing and one long sentence does not take the table.
 */
export function optionColumnWeights(o: NonNullable<DocRecord["options"]>): number[] {
  const len = (n: number) => Math.min(Math.max(n, 10), 64);
  const raw = [Math.max(...o.rows.map((r) => [...r.key].length + 1 + [...r.title].length), [..."Option"].length), ...o.criteria.map((c, i) => Math.max([...c].length, ...o.rows.map((r) => [...(r.values[i] ?? "")].length)))].map(len);
  const total = raw.reduce((a, b) => a + b, 0);
  const pct = raw.map((x) => Math.max(10, Math.floor((x / total) * 100)));
  // Whole percents that add to 100: what rounding and the floor left over goes to (or comes off) the widest column.
  const over = pct.reduce((a, b) => a + b, 0) - 100;
  const widest = pct.indexOf(Math.max(...pct));
  pct[widest] = (pct[widest] as number) - over;
  return pct;
}

/**
 * Options on shared criteria. The chosen row is highlighted and says Proposed until its decision is made, then Chosen.
 * A row with a decision opens it; `look` gives that decision's state and whether the page draws it.
 */
export function optionsHtml(r: DocRecord, look: (id: string) => { state: DecisionState; shown: boolean } | undefined, elAttr: (key: string) => string = () => ""): string {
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
      `<tr class="opt${on ? " opt-on" : ""}" data-opt="${esc(row.key)}"${elAttr(row.key)}>` +
      `<th scope="row"><span class="opt-h"><span class="opt-k">${esc(row.key)}</span>${title}</span>${chip}</th>` +
      row.values.map((v, i) => `<td data-h="${esc(o.criteria[i] ?? "")}">${v ? esc(v) : "\u2014"}</td>`).join("") +
      `</tr>`
    );
  });
  // The chosen row is marked by a rule on its left, and this line says so (it was a pink fill nobody could read).
  return `<div class="opts-wrap"><table class="opts"><colgroup>${optionColumnWeights(o).map((w) => `<col style="width:${w}%">`).join("")}</colgroup><thead><tr>${head}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

/**
 * A figure: the image as a data URI with numbered dots over it and the labels listed under it.
 * An image that failed any check is never embedded or linked: the reader gets the alt text and the reason.
 */
export function figureHtml(r: DocRecord, load: FigureLoad | undefined, refOnly = false, elAttr: (key: string) => string = () => "", /** How old the captured day is (refresh.ts capturedAge), from the caller's clock. */ age?: { days: number; stale: boolean }): string {
  const f = r.figure;
  if (!f) return "";
  // A dated still says where it came from and when: one quiet line, a link when the figure names its design.
  const words = stillWords(f, age);
  const href = f.url ? safeUrl(f.url) : null;
  const old = age?.stale ? " fig-old" : "";
  const still = !words ? "" : href && href.startsWith("https://") ? `<a class="fig-src${old}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(words)}</a>` : `<span class="fig-src${old}">${esc(words)}</span>`;
  const cap = still ? `<figcaption class="fig-dated">${r.caption ? `<span class="fig-cap">${esc(r.caption)}</span>` : ""}${still}</figcaption>` : r.caption ? `<figcaption>${esc(r.caption)}</figcaption>` : "";
  if (!load || !load.ok) {
    const why = load ? `<span class="fig-why">${esc(load.error)}</span>` : "";
    return `<figure class="fig"><div class="fig-missing" role="img" aria-label="${esc(f.alt ?? "Image")}"><b>Image not shown</b>${why}</div>${cap}</figure>`;
  }
  const id = esc(r.id);
  // A spot in the lower half hangs its number below it (the tick runs up): lifted, it sat on the label the spot names.
  const dots = f.hotspots.map((h, i) => `<button type="button" class="hs${h.y >= 50 ? " hs-dn" : ""}" style="left:${h.x}%;top:${h.y}%" aria-expanded="false" aria-controls="hs-${id}-${i + 1}" aria-label="Point ${i + 1}: ${esc(h.label)}"${elAttr(String(i + 1))}>${i + 1}</button>`).join("");
  const list = f.hotspots.length ? `<ol class="hs-list">${f.hotspots.map((h, i) => `<li id="hs-${id}-${i + 1}" data-hs="${i + 1}">${esc(h.label)}</li>`).join("")}</ol>` : "";
  const img = refOnly ? `<img alt="${esc(f.alt ?? "")}" decoding="async">` : `<img src="${load.dataUri}" alt="${esc(f.alt ?? "")}" decoding="async">`;
  return `<figure class="fig" data-fig="${id}"><div class="fig-img">${img}${dots}</div>${cap}${list}</figure>`;
}

/** A dot opens its label: the matching line under the image is marked, one at a time. */
export const FIGURE_JS = `
// Each image is in the page once. Remember it by figure id, then fill every figure that names it.
const FIGS={};document.querySelectorAll("[data-fig] img[src]").forEach(i=>{FIGS[i.closest("[data-fig]").dataset.fig]=i.src;});
function fillFigs(){document.querySelectorAll(".fig[data-fig] img:not([src])").forEach(i=>{const s=FIGS[i.closest("[data-fig]").dataset.fig];if(s)i.src=s;});}
document.addEventListener("click",(e)=>{
  const b=e.target.closest&&e.target.closest(".hs");if(!b)return;
  const f=b.closest(".fig"),was=b.getAttribute("aria-expanded")==="true";
  f.querySelectorAll(".hs").forEach(x=>x.setAttribute("aria-expanded","false"));
  f.querySelectorAll(".hs-list li").forEach(x=>x.classList.remove("on"));
  if(was)return;
  b.setAttribute("aria-expanded","true");
  const li=f.querySelector('.hs-list [data-hs="'+CSS.escape(b.textContent)+'"]');if(li)li.classList.add("on");
});
`;

export const INTAKE_CSS = `
/* The customer's words: a quote, not a card. The rule hangs in the gutter so the text keeps the page's one left edge. */
.pq{position:relative;margin:0 0 0 -16px;padding:0 0 0 14px;border:0;border-left:2px solid var(--hair);border-radius:0;background:none}
.pq blockquote{margin:0;font:italic 400 var(--t3)/1.7 var(--serif);text-wrap:pretty}
.pq blockquote p{margin:0}.pq blockquote p+p{margin-top:var(--s3)}
.pq blockquote strong{font-weight:700;font-style:normal}.pq blockquote em{font-style:normal}
.pq blockquote code{font:400 .82em/1.3 ui-monospace,Menlo,monospace;font-style:normal;padding:1px 5px;border:1px solid var(--hair);border-radius:4px;overflow-wrap:anywhere}
.pq blockquote ul.pq-l{margin:var(--s2) 0 0;padding-left:1.25em;list-style:disc}.pq blockquote ul.pq-l li{margin:.2em 0;padding-left:.15em}
.pq blockquote p+ul.pq-l{margin-top:var(--s1)}.pq blockquote ul.pq-l+p{margin-top:var(--s3)}
.pq blockquote .pq-q{margin:.45em 0;padding-left:13px;border-left:2px solid var(--hair);font-size:.9em}
.rbody .pq-foot{display:flex;flex-wrap:wrap;align-items:center;gap:var(--s1) var(--s3);margin:var(--s2) 0 0;color:var(--graphite);font:500 var(--t2)/1.55 var(--sans)}
.pq-foot b{color:var(--ink);font-weight:700}
.pq-src{background:var(--paper)}
.pq-ask{margin-top:var(--s4);padding-top:var(--s3);border-top:1px dashed var(--hair)}
/* Labels are 14px, sentence case, no tracking (DESIGN.md line 9, P2). */
.rbody .pq-ask-h{display:flex;flex-wrap:wrap;align-items:baseline;gap:var(--s1) 6px;margin:0 0 var(--s2);font:600 var(--t2)/1.3 var(--sans);color:var(--graphite)}
.pq-n{color:var(--graphite);font-weight:500}
.pq-q{display:grid;grid-template-columns:18px minmax(0,1fr);gap:10px;align-items:start;padding:5px 0;font:500 var(--t2)/1.4 var(--sans)}
/* An open question is a 10px ring, the PO kit's unchecked shape: a 16px rounded square read as a tick box nobody could tick (P7). Answered: the ring filled, the words struck. */
.pq-box{width:10px;height:10px;margin:5px 0 0 3px;box-sizing:border-box;border:1.5px solid var(--ink);border-radius:50%;background:none}
.pq-done{color:var(--graphite);text-decoration:line-through}
.pq-done .pq-box{border-color:var(--graphite);background:var(--graphite)}
`;

export const IMPACT_CSS = `
/* A stat is a figure on the left edge, not a card: a hairline above, the label, the number, the unit. No box, no rule in a colour, no radius. A row of them runs the width of text, gap and rail. */
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,232px),1fr));gap:var(--s5) var(--s5);margin:var(--s2) 0 var(--s4);max-width:var(--comp)}
.tiles>.rec{position:relative;display:flex;flex-direction:column;min-width:0;max-width:340px;padding:var(--s3) 0 0;border:0;border-top:1px solid var(--hair);border-radius:0}
.tiles>.rec>summary{display:flex;flex-wrap:wrap;justify-content:flex-end;min-height:16px;margin:-8px -6px 4px 0;padding:0;pointer-events:none;grid-template-columns:none}
.tiles>.rec>summary::after{display:none}
.tiles>.rec>summary .chip,.tiles>.rec>summary .rtitle,.tiles>.rec>summary .pulls{display:none}
.tiles>.rec>summary .slug{flex-direction:row;flex-wrap:wrap;justify-content:flex-end;padding:0}
.tiles>.rec>.rbody{display:flex;flex-direction:column;flex:1;padding:0;max-width:none}
.tiles>.rec>.rbody>.tile{flex:1}
.tiles>.rec>.rbody>.rec-foot{margin-top:0}
.tile{display:flex;flex-direction:column;gap:6px;min-width:0}
.rbody .tile p{margin:0}
.rbody .tile-w{padding-right:8px;color:var(--graphite);font:500 var(--t2)/1.3 var(--serif);letter-spacing:0;text-transform:none}
.rbody .tile-v{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px}
.tile-n{font:600 var(--t6)/1 var(--serif);letter-spacing:-.02em;font-variant-numeric:lining-nums tabular-nums}
.tile-of{color:var(--graphite);font:500 var(--t3)/1.2 var(--sans);font-variant-numeric:lining-nums}
.tile-u{flex:1 1 100%;font:500 var(--t2)/1.3 var(--sans)}
.tile-u.tile-u-in{flex:0 1 auto;color:var(--graphite);font:500 var(--t3)/1.2 var(--sans)}
.tiles>.rec .rail{min-width:0;max-width:100%}
.rbody .tile-share{display:flex;align-items:center;gap:8px}
.tile-bar{flex:1;height:6px;background:var(--hair);border-radius:var(--round);overflow:hidden}
.tile-bar>span{display:block;height:100%;min-width:2px;background:var(--k);border-radius:var(--round)}
.tile-pct{color:var(--graphite);font:700 var(--t1)/1 var(--sans);font-variant-numeric:lining-nums;white-space:nowrap}
.rbody .tile-note{color:var(--graphite);font:500 var(--t2)/1.4 var(--sans)}
.rbody .tile-f{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:auto;padding-top:var(--s1);color:var(--graphite);font:500 var(--t2)/1.4 var(--serif)}
.tile-s{min-width:0}
/* The ring's words are the source line's own type, as a claim's "Confidence 2 of 5" is (P2: no label voice of their own). */
.ring{display:inline-flex;align-items:center;gap:6px;margin-left:auto;flex:none;white-space:nowrap;font-variant-numeric:lining-nums}
.ring svg{width:22px;height:22px;flex:none}
.ring-t{fill:none;stroke:var(--hair);stroke-width:3}
.ring-v{fill:none;stroke:var(--k,var(--ink));stroke-width:3;stroke-linecap:butt}
/* A phone reads tiles one under another (P19): side by side they wrapped their source lines to two words a row. */
@media (max-width:699px){.tiles{grid-template-columns:minmax(0,1fr);gap:var(--s4)}.tiles>.rec{max-width:none}.tile-n{font-size:var(--t5)}}
`;

export const OPTIONS_CSS = `
.opts-wrap{border:1px solid var(--hair);border-radius:var(--r);overflow-x:auto}
.rbody table.opts{display:table;width:100%;border-collapse:collapse;font:500 var(--t2)/1.4 var(--sans)}
.opts th,.opts td{border:0;border-bottom:1px solid var(--hair);padding:12px 14px;text-align:left;vertical-align:top}
.opts thead th{padding:9px 14px;background:color-mix(in oklch,var(--ink) 6%,var(--paper));color:var(--graphite);font:600 var(--t2)/1.2 var(--sans);white-space:nowrap}
.opts tbody tr:last-child>*{border-bottom:0}
.opts tbody th{font-weight:400}
.opt-h{display:grid;grid-template-columns:auto minmax(0,1fr);gap:10px;align-items:start}
.opt-k{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;padding:0 6px;border:1px solid var(--ink);border-radius:var(--r);font:700 var(--t1)/1 var(--sans)}
.opt-t{font:700 var(--t2)/1.4 var(--sans);color:var(--ink)}
a.opt-t{text-decoration:underline;text-decoration-color:var(--graphite);text-underline-offset:.2em}
a.opt-t:hover{text-decoration-color:var(--ink)}
.opt-chip{display:inline-flex;align-items:center;min-height:22px;margin:8px 0 0 34px;padding:2px 9px;border:1px solid var(--graphite);border-radius:var(--round);color:var(--graphite);font:600 var(--t1)/1.2 var(--sans);white-space:nowrap}
.opt-chosen{border-color:var(--k-evidence);background:var(--k-evidence);color:var(--paper)}
.opt-on>th{box-shadow:inset 4px 0 0 var(--k-evidence)}
.opt-on .opt-k{border-color:var(--k-evidence);background:var(--k-evidence);color:var(--paper)}
@media (max-width:699px){
.opts-wrap{overflow-x:visible}
.rbody table.opts,.opts tbody,.opts tr,.opts th,.opts td{display:block;width:auto}
.opts thead,.opts colgroup{display:none}
.opts tbody tr{padding:10px 0 8px;border-bottom:1px solid var(--hair)}
.opts tbody tr:last-child{border-bottom:0}
.opts tbody th,.opts td{border:0;padding:3px 12px;background:none}
.opts tbody th{width:auto;padding-bottom:8px}
.opts td[data-h]{display:grid;grid-template-columns:96px minmax(0,1fr);gap:10px}
.opts td[data-h]::before{content:attr(data-h);color:var(--graphite);font:600 var(--t2)/1.4 var(--sans);overflow-wrap:anywhere}
.opt-on>*{background:none}.opt-on>th{box-shadow:none}
.opts tr.opt-on{box-shadow:inset 4px 0 0 var(--k-evidence)}
}
`;

export const FIGURE_CSS = `
.rec[data-type="figure"][open]>summary .rtitle{display:none}
.rbody .fig{margin:0;display:flex;flex-direction:column;gap:10px;min-width:0}
.fig-img{position:relative;align-self:flex-start;max-width:100%;border:1px solid var(--hair);border-radius:var(--r);line-height:0;background:color-mix(in oklch,var(--ink) 4%,var(--paper))}
.fig-img img{display:block;max-width:100%;height:auto;min-width:160px;border-radius:inherit}
.hs{position:absolute;transform:translate(-50%,calc(-100% - 8px));display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:2px solid var(--paper);border-radius:50%;background:var(--ink);color:var(--paper);font:700 13px/1 var(--sans);font-variant-numeric:lining-nums;cursor:pointer;box-shadow:0 1px 4px rgb(0 0 0/.35)}
.hs::before{content:"";position:absolute;inset:-10px -10px -16px}
/* The dot is lifted above the spot it names; a short tick runs down to the spot, so the spot itself stays uncovered. */
.hs::after{content:"";position:absolute;left:50%;top:100%;width:2px;height:8px;margin-left:-1px;background:var(--ink);box-shadow:0 0 0 1px var(--paper)}
.hs-dn{transform:translate(-50%,8px)}.hs-dn::after{top:auto;bottom:100%}.hs-dn::before{inset:-16px -10px -10px}
.hs:hover,.hs[aria-expanded="true"]{background:var(--graphite);color:var(--paper)}
.hs:focus-visible{outline:2px solid var(--ink);outline-offset:3px}
.rbody .fig figcaption{color:var(--graphite);font:500 var(--t2)/1.4 var(--sans)}
.rbody ol.hs-list{list-style:none;counter-reset:hs;margin:0;padding:0;display:grid;gap:2px}
.rbody .hs-list li{counter-increment:hs;display:grid;grid-template-columns:22px minmax(0,1fr);gap:10px;align-items:baseline;margin:0;padding:5px 8px;border-radius:var(--r);font:500 var(--t2)/1.4 var(--sans);overflow-wrap:anywhere}
.hs-list li::before{content:counter(hs);display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;border:1px solid var(--ink);font:700 12px/1 var(--sans);font-variant-numeric:lining-nums}
.hs-list li.on{background:color-mix(in oklch,var(--ink) 26%,var(--paper))}
.hs-list li.on::before{background:var(--ink);color:var(--paper)}
.rbody .fig figcaption.fig-dated{display:flex;flex-wrap:wrap;gap:2px var(--s3);align-items:baseline}
.fig-src{color:var(--graphite);font:500 var(--t1)/1.4 var(--sans);text-decoration:underline;text-decoration-color:var(--hair);text-underline-offset:3px}
span.fig-src{text-decoration:none}
a.fig-src:hover{color:var(--ink);text-decoration-color:currentColor}
.fig-src.fig-old{color:var(--warn)}
.fig-missing{display:flex;flex-direction:column;gap:4px;padding:18px 16px;border:1px dashed var(--graphite);border-radius:var(--r);color:var(--graphite);font:500 var(--t2)/1.4 var(--sans)}
.fig-missing b{color:var(--ink);font-weight:700}
.fig-why{overflow-wrap:anywhere}
/* Dark: a white-ground image is dimmed so it is not the brightest thing on the page (P20); hover or focus inside it shows it at full brightness. DESIGN.md, Figure. */
[data-theme="dark"] .fig-img img{filter:brightness(.85)}
@media (prefers-color-scheme:dark){:root:not([data-theme]) .fig-img img{filter:brightness(.85)}}
.fig-img:hover img,.fig-img:focus-within img{filter:none}
/* A phone: the pin is a 16px dot (it covered what it pointed at at 26px); the hit area stays 44px. */
@media (max-width:699px){.hs{width:16px;height:16px;border-width:1.5px;font-size:10px}.hs::before,.hs-dn::before{inset:-14px}}
@media print{.hs{box-shadow:none}}
`;
