// Reader view (slice 3a): what makes a doc a five-minute read. Build-time HTML, a little page script, no model, no network.
// Visual-first teaser: long text in a section that has a visual folds to one line behind it at Summary and Detail.
import type { Doc, DocRecord, RecordType } from "./records.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Body text longer than this (in characters) is long enough to fold. */
export const TEASER_MIN = 220;
/** Text records that fold. A decision, risk, conflict or problem is never folded: a reader must not miss one. */
export const TEASER_TYPES: readonly RecordType[] = ["claim", "evidence", "summary"];
/** What counts as a visual for the teaser: a section needs one of these on screen before its text folds behind it. */
export const TEASER_VISUALS: readonly RecordType[] = ["chart", "diagram", "flow", "sequence", "timeline", "mock", "figure", "impact", "options"];

/** Markdown as the words a reader sees: fenced code dropped, links and images reduced to their text, marks removed. Not HTML: escape it. */
export function plainText(md: string): string {
  return md
    .replace(/^ {0,3}(`{3,}|~{3,})[\s\S]*?^ {0,3}\1[^\n]*$/gm, " ")
    .replace(/!?\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, "$1")
    .replace(/^[ \t]*(?:[#>]+|[-*+]|\d+[.)])[ \t]+/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Words in a record body as read. */
export function wordCount(md: string): number {
  const t = plainText(md);
  return t ? t.split(" ").length : 0;
}

/** Drawn records: a reader looks at one for about 15 seconds, whatever its caption says. */
export const DRAWN_TYPES: readonly RecordType[] = ["figure", "chart", "diagram", "flow", "sequence", "timeline", "mock"];
export const LOOK_SECONDS = 15;
export const WORDS_PER_MINUTE = 200;

const words = (s: string | undefined) => (s ? s.split(/\s+/).filter(Boolean).length : 0);

/** Words a reader meets when the record is open. Cards count the text on the card; drawn records count their caption. */
export function recordWords(r: DocRecord): number {
  if (r.problem) return words(r.problem.quote) + r.problem.questions.reduce((n, q) => n + words(q.text), 0);
  if (r.impact) return 2 + words(r.impact.who) + words(r.impact.unit) + words(r.impact.source) + words(r.body);
  if (r.options) return words(r.caption) + words(r.options.criteria.join(" ")) + r.options.rows.reduce((n, row) => n + words(row.title) + words(row.values.join(" ")), 0);
  if (r.figure) return words(r.caption) + r.figure.hotspots.reduce((n, x) => n + words(x.label), 0);
  if (DRAWN_TYPES.includes(r.type)) return words(r.caption);
  return words(r.label) + wordCount(r.body);
}

/** Attributes the read line counts from: words when open, words of the title row when closed, words of the teaser line. */
export function readAttrs(r: DocRecord, title: string, teased: boolean): string {
  return ` data-w="${recordWords(r)}" data-tw="${words(title)}"${teased ? ` data-zw="${words(plainText(r.body).slice(0, 200))}"` : ""}`;
}

/** True when the record's text folds behind a visual. `visualInSection`: the section it is drawn in has a visual in this lens. */
export function isTeased(r: DocRecord, visualInSection: boolean): boolean {
  return visualInSection && TEASER_TYPES.includes(r.type) && r.body.length > TEASER_MIN;
}

/** Id of a teased record's body, so the button can name what it opens. One lens is in the page at a time. */
export const teaserBodyId = (id: string) => `tzb-${id}`;

/** The one-line teaser: the start of the text and a button that says how much is folded. Hidden until the page script turns it on. */
export function teaserHtml(r: DocRecord): string {
  const n = wordCount(r.body);
  const line = plainText(r.body).slice(0, 200);
  return (
    `<p class="tz"><button type="button" class="tz-btn" aria-expanded="false" aria-controls="${esc(teaserBodyId(r.id))}" data-n="${n}">` +
    `<span class="tz-t">${esc(line)}</span><span class="tz-n">Show ${n} words</span></button></p>`
  );
}

export interface Confidence {
  /** 0 (nothing behind the claim) to 5. */
  level: number;
  /** Evidence records for the claim. */
  evidence: number;
  /** Of those, approved and saying where they come from. */
  sourced: number;
  /** Conflicts that name the claim or one of its evidence records. */
  disputed: number;
  /** The author set the level with confidence=. */
  override: boolean;
}

/**
 * How sure a reader can be of a claim, from the records alone (no model). The rule, in order:
 * 1. An author's `confidence=1..5` on the claim wins.
 * 2. No evidence record for the claim: 0, an empty ring.
 * 3. Evidence counts as sourced when it is approved and says where it comes from (src=, source= or refs=).
 *    No sourced evidence: 1. Otherwise 2 plus the number sourced, at most 5.
 * 4. Each conflict record that names the claim or one of its evidence takes 1 off, never below 1.
 * Hidden records are left out throughout: the ring must not leak that they exist.
 */
export function claimConfidence(doc: Doc, claim: DocRecord): Confidence {
  const live = doc.records.filter((r) => r.visibility !== "hidden");
  const ev = live.filter((r) => r.type === "evidence" && r.for === claim.id);
  const sourced = ev.filter((r) => r.status === "approved" && (!!r.extra.src || !!r.extra.source || !!r.refs?.length)).length;
  const ids = new Set([claim.id, ...ev.map((r) => r.id)]);
  const disputed = live.filter((r) => r.type === "conflict" && r.between?.some((id) => ids.has(id))).length;
  const base = { evidence: ev.length, sourced, disputed };
  if (claim.confidence !== undefined) return { level: claim.confidence, ...base, override: true };
  if (!ev.length) return { level: 0, ...base, override: false };
  return { level: Math.max(1, (sourced ? Math.min(5, 2 + sourced) : 1) - disputed), ...base, override: false };
}

/** The ring's tooltip and screen-reader text: "Confidence 4 of 5: 3 evidence, 1 disputed". */
export function confidenceLabel(c: Confidence): string {
  const facts = c.evidence ? `${c.evidence} evidence${c.disputed ? `, ${c.disputed} disputed` : ""}` : c.disputed ? `no evidence yet, ${c.disputed} disputed` : "no evidence yet";
  return `Confidence ${c.level} of 5: ${c.override ? `set by the author (${facts})` : facts}`;
}

/** A small ring with the number in it: level fifths of the circle drawn, empty at 0. */
export function confidenceHtml(c: Confidence): string {
  const label = esc(confidenceLabel(c));
  return (
    `<span class="conf${c.disputed ? " conf-disputed" : ""}" role="img" aria-label="${label}" title="${label}" data-level="${c.level}">` +
    `<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="ring-t" cx="12" cy="12" r="9"/>` +
    (c.level ? `<circle class="ring-v" cx="12" cy="12" r="9" pathLength="100" stroke-dasharray="${c.level * 20} 100" transform="rotate(-90 12 12)"/>` : "") +
    `</svg><span class="conf-n" aria-hidden="true">${c.level}</span></span>`
  );
}

export const READER_CSS = `
.conf{position:relative;display:inline-flex;flex:none;width:28px;height:28px;color:var(--ink);order:1;margin-left:auto}
.conf svg{width:28px;height:28px}
.conf .ring-v{stroke:var(--k-claim)}
.conf-disputed .ring-v{stroke:var(--k-conflict)}
.conf-n{position:absolute;inset:0;display:grid;place-items:center;font:700 var(--t1)/1 var(--sans);font-variant-numeric:lining-nums}
.conf[data-level="0"] .conf-n{color:var(--graphite)}
@media (min-width:1000px){.rec>summary>.conf{grid-column:3;grid-row:1;justify-self:start;margin:1px 0 0}.rec>summary>.conf~.pulls{padding-left:44px}}
@media print{.conf{print-color-adjust:exact}}
.tz{display:none}
.rec[data-tzc]>.rbody>.tz{display:block;margin:0}
.rec[data-tzc="1"]>.rbody>.body{display:none}
.tz-btn{display:flex;align-items:baseline;gap:6px 14px;width:100%;min-height:44px;padding:8px 0;border:0;border-bottom:1px dashed var(--hair);background:none;color:var(--ink);text-align:left;font:inherit;cursor:pointer}
.tz-t{flex:1 1 0;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--graphite)}
.tz-n{flex:none;color:var(--blue);font:700 var(--t2)/1.3 var(--sans);letter-spacing:.03em;white-space:nowrap}
.tz-btn:hover .tz-n{text-decoration:underline;text-underline-offset:.2em}
.tz-btn[aria-expanded="true"]{min-height:32px;padding:2px 0;border-bottom:0;justify-content:flex-end}
.tz-btn[aria-expanded="true"] .tz-t{display:none}
.rec[data-tzc="0"]>.rbody>.body{margin-top:0}
.slugline{display:flex;gap:0 .55em;white-space:nowrap;overflow:hidden}
.rl:not(:empty)::before{content:"\\00b7";margin-right:.55em}
.rl-short{display:none}
@media (max-width:699px){.rl-long{display:none}.rl-short{display:inline}}
@media print{.tz{display:none!important}.rec[data-tzc="1"]>.rbody>.body{display:block}}
`;

/**
 * What a section shows at a level, shared by the page script and the tests. Plain JS, no DOM; needs DEPTH_JS before it.
 * recs: {id, depth, type, vis, tz, par} in page order (par: id of the record this one is nested under, or "").
 */
export const READ_JS = `
function secPlan(recs,sw,level){
  const out=recs.map(r=>({hidden:recHidden(sw,r.depth,level),teased:false}));
  const ix={};recs.forEach((r,i)=>{ix[r.id]=i;});
  const gone=(i)=>out[i].hidden||(!!recs[i].par&&own(ix,recs[i].par)&&gone(ix[recs[i].par]));
  // Text folds only behind a visual that is on screen at this level.
  const vis=recs.some((r,i)=>r.vis&&!gone(i));
  if(level!=="all"&&vis)recs.forEach((r,i)=>{out[i].teased=!!r.tz;});
  return out;
}
// The read line. items: {shown, open, teased, type, w, tw, zw}. A block is a record on screen, open or as its title row.
// Minutes: words at ${WORDS_PER_MINUTE} a minute plus ${LOOK_SECONDS} seconds for each open drawing, rounded up.
const DRAWN_T=${JSON.stringify(Object.fromEntries(DRAWN_TYPES.map((t) => [t, 1])))};
function readCount(items){
  let shown=0,words=0,visuals=0;
  for(const r of items){
    if(!r.shown)continue;
    shown++;
    if(!r.open){words+=r.tw||0;continue;}
    if(own(DRAWN_T,r.type))visuals++;
    words+=r.teased?(r.zw||0):(r.w||0);
  }
  const secs=words/${WORDS_PER_MINUTE}*60+visuals*${LOOK_SECONDS};
  return {shown:shown,total:items.length,words:words,visuals:visuals,minutes:shown?Math.max(1,Math.ceil(secs/60)):0};
}
function readLine(c,short){
  return short?c.shown+" of "+c.total+" blocks, ~"+c.minutes+" min":"Showing "+c.shown+" of "+c.total+" blocks, about "+c.minutes+" min";
}
`;

/** Page script. Uses main and levelOf from the viewer script and the functions of DEPTH_JS and READ_JS. */
export const READER_SCRIPT = `
function recInfo(el){
  const a=(k)=>el.getAttribute(k);
  return {id:a("data-record-id"),depth:a("data-depth"),type:a("data-type"),vis:a("data-vis")==="1",tz:a("data-tz")==="1",par:a("data-par")||""};
}
function ownBtn(el,sel){const b=el.querySelector(sel);return b&&b.closest(".rec")===el?b:null;}
// What the reader opened by hand is kept on the element only: a lens change or a reload starts folded again.
function teaserSet(el,on){
  const b=ownBtn(el,".tz-btn");if(!b)return;
  if(!on){el.removeAttribute("data-tzc");return;}
  const open=el.getAttribute("data-tzo")==="1";
  el.setAttribute("data-tzc",open?"0":"1");
  b.setAttribute("aria-expanded",String(open));
  const n=b.querySelector(".tz-n");if(n)n.textContent=open?"Hide text":"Show "+b.getAttribute("data-n")+" words";
}
function readerDepth(sec,lv,sw){
  const els=[...sec.querySelectorAll(".rec")];
  const plan=secPlan(els.map(recInfo),sw,lv);
  els.forEach((el,i)=>{teaserSet(el,plan[i].teased);});
}
function readItems(){
  return [...main.querySelectorAll(".rec")].map(el=>({shown:!el.closest("[hidden]"),open:!!el.open,teased:el.getAttribute("data-tzc")==="1",type:el.getAttribute("data-type"),
    w:Number(el.getAttribute("data-w"))||0,tw:Number(el.getAttribute("data-tw"))||0,zw:Number(el.getAttribute("data-zw"))||0}));
}
const readEl=document.getElementById("readline");
function readSync(){
  if(!readEl)return;
  const c=readCount(readItems());
  const span=(cls,short)=>{const s=document.createElement("span");s.className=cls;s.textContent=readLine(c,short);return s;};
  // Both lengths are in the page and the stylesheet picks one, so the line never wraps at 390.
  readEl.replaceChildren(span("rl-long",false),span("rl-short",true));
}
main.addEventListener("click",(e)=>{
  const b=e.target.closest(".tz-btn");if(!b)return;
  const el=b.closest(".rec");
  if(el.getAttribute("data-tzo")==="1")el.removeAttribute("data-tzo");else el.setAttribute("data-tzo","1");
  teaserSet(el,true);readSync();
});
// Opening or closing a record changes what is on screen. toggle does not bubble, so it is caught on the way down.
main.addEventListener("toggle",readSync,true);
`;
