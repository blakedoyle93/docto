// Guided authoring in the author's page (research 12 slice 4, concept B): the eight steps in a rail, each step's
// questions as a form, the section beside it as the doc draws it. Emitted only with the author script (serve --author),
// so a built page and a plain serve carry none of it. Every answer goes through the edit ops as one batch per step:
// a dry run with its diff first, then Apply, with the base hash on every call.
import { PROBLEM_SOURCES } from "./records.js";
import { AUTHOR_HEADER, CMD, GUIDE_ID, STORAGE_PREFIX } from "./brand.js";

export const GUIDE_CSS = `
html[data-guide] body>*:not(header):not(#guide):not(.skip):not(.doc-head):not(.launcher){display:none!important}
.au-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 16px;padding:8px 12px;border:1px solid var(--hair);border-left:3px solid var(--blue);border-radius:var(--r);font:400 var(--t2)/1.4 var(--sans)}
.au-bar>b{margin-right:auto;font:700 var(--t1)/1 var(--sans);letter-spacing:.06em;text-transform:uppercase;color:var(--graphite)}
.au-bar .au-panel{flex:1 1 100%;margin:0}
.au-bar button.au-do,.gd button.au-do,.au-inline button.au-do{min-height:44px;min-width:44px;padding:0 16px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;cursor:pointer}
.au-bar button.au-do:hover:not(:disabled),.gd button.au-do:hover:not(:disabled),.au-inline button.au-do:hover:not(:disabled){background:var(--ink);color:var(--paper)}
.gd button.au-do:disabled,.au-inline button.au-do:disabled{opacity:.4;cursor:default}
.gd button.au-go,.au-inline button.au-go,.au-bar button.au-go{background:var(--ink);color:var(--paper)}
.au-lnk{min-height:44px;min-width:44px;padding:0 4px;background:none;border:0;color:var(--graphite);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;text-decoration:underline;text-underline-offset:.22em;cursor:pointer}
.au-lnk:hover{color:var(--ink)}
.au-rm:hover{color:var(--red)}
.au-inline{position:relative;margin:0;padding:0;border:0;display:grid;grid-template-columns:minmax(0,1fr);gap:0;min-width:0;color:var(--ink)}
.au-inline>:not(textarea){font:400 var(--t2)/1.4 var(--sans)}
.au-inline textarea{display:block;box-sizing:border-box;width:calc(100% + 14px);min-height:1.6em;margin:0 0 0 -14px;padding:0 0 0 12px;border:0;border-left:2px solid var(--blue);border-radius:0;background:none;color:inherit;font:inherit;letter-spacing:inherit;resize:none;overflow:hidden;outline:none}
.rec[data-type="summary"] .au-inline textarea{font-size:var(--t4);line-height:1.4}
.doc-section>.rec[data-type="summary"] .au-inline textarea{font-size:var(--t3);line-height:1.5}
/* A toned note is a tinted box: its editor keeps the same box, so the words stay where they were (P21). */
.rec[data-type="note"][data-tone] .au-inline textarea{padding:var(--s2) var(--s3) var(--s2) 12px;background:color-mix(in oklch,var(--ink) 8%,var(--paper))}
.au-inline .au-row{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center}
.au-inline .au-qrow{gap:0 8px}
.au-inline button.au-q{min-height:44px;min-width:44px;padding:0 8px;border:0;background:none;color:var(--graphite);font:400 var(--t2)/1 var(--sans);cursor:pointer}
.au-inline button.au-q:first-child{padding-left:0;text-align:left}
.au-inline button.au-qs{color:var(--ink);font-weight:700}
.au-inline button.au-q:hover,.au-inline button.au-q:focus-visible{color:var(--ink);text-decoration:underline;text-underline-offset:.22em}
.au-inline button.au-del{margin-left:auto;padding-right:0}
.au-inline button.au-del:hover,.au-inline button.au-del:focus-visible{color:var(--red)}
.au-inline button.au-more{position:absolute;top:-14px;right:-14px;z-index:2;display:flex;align-items:center;justify-content:center;width:44px;height:44px;margin:0;padding:0;border:0;border-radius:var(--r);background:none;color:var(--graphite);font:700 var(--t3)/1 var(--sans);cursor:pointer}
/* From 1100px the "..." sits in the gap past the measure, so it never covers the end of the first line. */
@media (min-width:1100px){.au-inline button.au-more{top:-9px;right:-52px}.au-inline .au-menu{top:35px;right:-44px}}
.au-inline button.au-more:hover,.au-inline button.au-more:focus-visible,.au-inline button.au-more[aria-expanded="true"]{color:var(--ink);background:var(--hair-soft)}
/* The "..." menu: a quiet popover (hairline, shadow), its one destructive row in red words that say what goes ("Delete claim"), no underline or fill at rest; hover is a faint red tint, keyboard focus the page's 2px pink ring. */
.au-inline .au-menu{position:absolute;top:30px;right:-6px;z-index:3;display:grid;min-width:160px;padding:var(--s1) 0;background:var(--paper);border:1px solid var(--hair);border-radius:var(--r);box-shadow:var(--shadow)}
.au-inline .au-menu[hidden]{display:none}
.au-inline .au-refused{display:flex;flex-wrap:wrap;align-items:center;gap:var(--s2) var(--s4);margin:var(--s2) 0 0}
@media (max-width:699px){.au-inline .au-refused{flex-direction:column;align-items:flex-start}}
.au-inline .au-refused .au-note{margin:0;color:var(--ink);font:500 var(--t2)/1.5 var(--sans)}
.au-inline .au-refused .au-delall{min-height:44px;padding:0 var(--s3);border:1px solid var(--hair);border-radius:var(--r);background:var(--paper);color:var(--red);font:600 var(--t2)/1 var(--sans);cursor:pointer}
.au-inline .au-refused .au-delall:hover{background:color-mix(in oklch,var(--red) 9%,var(--paper))}
.au-inline .au-refused .au-delall:focus{outline:none}
.au-inline .au-refused .au-delall:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.au-inline .au-menu .au-appr{margin:0;padding:var(--s2) var(--s4);color:var(--graphite);font:500 var(--t1)/1.4 var(--sans);border-bottom:1px solid var(--hair)}
.au-inline .au-menu button{min-height:44px;padding:0 var(--s4);border:0;border-radius:0;background:none;color:var(--red);text-align:left;text-decoration:none;font:600 var(--t2)/1 var(--sans);cursor:pointer}
.au-inline .au-menu button:hover{background:color-mix(in oklch,var(--red) 9%,var(--paper))}
.au-inline .au-menu button:focus{outline:none}
.au-inline .au-menu button:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px;background:color-mix(in oklch,var(--red) 9%,var(--paper))}
.au-inline label.au-keep{display:inline-flex;align-items:center;gap:6px;min-height:44px;color:var(--graphite)}
.au-discard{display:grid;gap:8px;padding:10px 12px;border:1px solid var(--ink);border-radius:var(--r);background:var(--hair-soft)}
.au-discard p{margin:0;font-weight:700}
.au-discard[hidden]{display:none}
.au-inline label.au-keep input{width:20px;height:20px;margin:0}
.rec.au-editing>.rbody>.body,.rec.au-editing>.rbody>.tz{display:none}
.au-types{display:flex;flex-wrap:wrap;gap:6px}
.au-panel .au-types button.au-do{padding:0 12px;text-transform:none;letter-spacing:0;font-weight:400}
.au-panel .au-types button[aria-pressed="true"]{background:var(--brand);color:var(--paper)}
.gd{max-width:1400px;margin:0 auto;padding:16px var(--pad,16px) 48px;display:grid;grid-template-columns:minmax(0,1fr);gap:16px;font:400 var(--t2)/1.45 var(--sans);color:var(--ink)}
.gd h2,.gd h3,.gd h4,.gd p,.gd ol,.gd ul{margin:0;padding:0}
.gd ol,.gd ul{list-style:none}
.gd-top{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center}
.gd-nokeep{flex:1 1 100%;margin:0}
.gd-nokeep[hidden]{display:none}
.gd-top h2{font:700 var(--t3)/1.2 var(--sans)}
.gd-meter{flex:1 1 200px;min-width:0;display:grid;gap:4px}
.gd-meter>details>summary{display:flex;align-items:center;min-height:44px;cursor:pointer;list-style:none}
.gd-meter>details>summary::-webkit-details-marker{display:none}
.gd-meter>details>summary::after{content:"";flex:none;width:6px;height:6px;margin:0 0 3px 10px;border:solid var(--graphite);border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
.gd-meter>details[open]>summary::after{transform:rotate(-135deg);margin-bottom:-3px}
.gd-meter>details>p{max-width:60ch;color:var(--graphite)}
.gd-top>.au-do{flex:none}
@media (max-width:899px){.gd-top>h2{flex:1 1 100%}.gd-meter{flex:1 1 0}}
.gd-meter progress{width:100%;height:8px;accent-color:var(--k-evidence)}
.gd-meter b{font-weight:700}
.gd-meter small,.gd small{font-size:var(--t1);color:var(--graphite)}
.gd-rail ol{display:flex;gap:6px;overflow-x:auto;padding:2px;scrollbar-width:thin}
.gd-step{display:flex;align-items:center;gap:8px;min-height:44px;width:100%;padding:4px 12px 4px 6px;border:1px solid transparent;border-radius:var(--r);background:none;color:var(--ink);font:700 var(--t2)/1.2 var(--sans);text-align:left;white-space:nowrap;cursor:pointer}
.gd-step:hover{border-color:var(--hair)}
.gd-step[aria-current="step"]{border-color:var(--ink);background:var(--paper)}
.gd-n{flex:none;display:inline-grid;place-items:center;width:26px;height:26px;border:1px solid var(--graphite);border-radius:50%;font:700 var(--t1)/1 var(--sans)}
.gd-step[data-done="1"] .gd-n{background:var(--k-evidence);border-color:var(--k-evidence);color:var(--paper)}
.gd-step[data-gaps="1"] .gd-n{border-style:dashed;border-color:var(--amber);color:var(--amber)}
.gd-sn{flex:1 1 auto}
.gd-sc{font:400 var(--t1)/1 var(--sans);color:var(--graphite)}
.gd-sc em{font-style:normal;color:var(--ink)}
.gd-tabs{display:grid;grid-template-columns:1fr 1fr;gap:0;border:1px solid var(--ink);border-radius:var(--r);overflow:hidden}
.gd-tabs button{min-height:44px;border:0;background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);cursor:pointer}
.gd-tabs button[aria-pressed="true"]{background:var(--brand-tint);box-shadow:inset 0 -3px 0 var(--brand);color:var(--ink)}
.gd[data-tab="q"] .gd-prev,.gd[data-tab="p"] .gd-form{display:none}
.gd-form,.gd-prev{min-width:0;display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-content:start}
.gd-form h3{font:400 var(--t5)/1.1 var(--serif,Georgia,serif)}
.gd-form h3:focus{outline:none}
.gd-form h3:focus-visible{outline:none}
.gd-good{padding:12px 14px;border-left:3px solid var(--k-evidence);border-radius:var(--r);background:color-mix(in oklch,var(--k-evidence) 12%,transparent)}
.gd-good b{display:block;margin-bottom:4px;font:700 var(--t2)/1.2 var(--sans);color:var(--k-evidence)}
.gd-qs{display:grid;gap:12px}
.gd-q{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;padding:14px;border:1px solid var(--hair);border-radius:var(--r);background:var(--paper)}
.gd-qh{display:flex;gap:10px;align-items:baseline;justify-content:space-between}
.gd-q h4{font:700 var(--t3)/1.25 var(--sans)}
.gd-chip{flex:none;padding:3px 8px;border-radius:999px;font:700 var(--t1)/1.2 var(--sans);background:var(--hair);color:var(--ink)}
.gd-q[data-state="saved"] .gd-chip{background:color-mix(in oklch,var(--k-evidence) 18%,transparent);color:var(--k-evidence)}
.gd-q[data-state="gap"] .gd-chip,.gd-q[data-state="template"] .gd-chip,.gd-q[data-state="typed"] .gd-chip,.gd-q[data-state="edited"] .gd-chip{background:var(--amber-soft);color:var(--amber)}
.gd-q[data-state="gap"],.gd-q[data-state="template"]{border:1px dashed var(--amber);background:transparent}
.gd-hint{color:var(--graphite)}
.gd label{display:grid;gap:4px;font:700 var(--t1)/1.2 var(--sans);color:var(--graphite)}
.gd input[type=text],.gd select,.gd textarea{width:100%;min-width:0;min-height:44px;padding:10px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:400 var(--t2)/1.45 var(--sans);letter-spacing:0}
.gd textarea{min-height:88px;resize:vertical}
.gd textarea.gd-mono{font:400 var(--t1)/1.5 ui-monospace,Menlo,monospace}
.gd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px}
.gd-src{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;padding:14px;border:1px dashed var(--graphite);border-radius:var(--r)}
.gd-src[data-over]{border-color:var(--blue);background:var(--blue-tint)}
.gd-src h4{font:700 var(--t2)/1.2 var(--sans)}
.gd-srcs li{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:4px 0;font:400 var(--t1)/1.4 ui-monospace,Menlo,monospace;overflow-wrap:anywhere}
.gd-srcs li span{flex:1 1 200px;min-width:0}
.gd-acts{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding-top:12px;border-top:1px solid var(--hair)}
.gd-acts .gd-sp{flex:1 1 auto}
.gd-prev{padding:0;border:0;background:none}
.gd-prev>h3{font:600 var(--t2)/1.3 var(--sans);color:var(--graphite)}
.gd-src>details>summary{display:flex;align-items:center;min-height:44px;color:var(--graphite);cursor:pointer}
.gd-src>details>p{margin:0 0 4px;color:var(--graphite)}
.gd-prev-body{min-width:0;overflow-x:auto}
.gd-prev-body .doc-section{margin:0;padding:0;border:0}
.gd-prev-body .rbody{padding-left:0!important;display:block!important;max-width:65ch!important}
.gd-prev-body .rec-foot,.gd-prev-body .rel,.gd-prev-body .depth{display:none!important}
.gd-prev-body .rec>summary{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;padding-right:0}
.gd-prev-body .rec>summary::after{display:none}
.gd-prev-body .slug{flex-direction:row;flex-wrap:wrap;align-items:center;gap:4px 10px;padding-top:0}
.gd-prev-body .chip{width:auto}
.gd-prev-body .rtitle{flex:1 1 100%;order:3}
.gd-prev-body .pulls{display:none}
.gd-gap{display:grid;gap:2px;margin:8px 0 0;padding:10px 12px;border:1px dashed var(--amber);border-radius:var(--r);background:transparent}
.gd-gap b{font:600 var(--t1)/1.3 var(--sans);color:var(--amber)}
@media (min-width:900px){
.gd{grid-template-columns:230px minmax(0,1fr) minmax(0,1fr);align-items:start}
.gd-top{grid-column:1/-1}
.gd-tabs{display:none}
.gd-rail ol{display:grid;overflow:visible}
.gd-rail{position:sticky;top:72px}
.gd[data-tab] .gd-prev,.gd[data-tab] .gd-form{display:grid}
.gd-prev{position:sticky;top:72px;max-height:calc(100vh - 88px);overflow:auto}
}
@media print{.au-bar,.au-inline,.au-lnk,.gd{display:none!important}}
`;

/** Page script. Runs inside the author script: needs auEl, auDiffNode, auReload, AU_TOKEN, AU_BASE, AU_BODIES, AU_VALS, detectSource, main. */
export function guideScript(): string {
  return `
let GD={steps:[],sections:[],recs:[],meter:{done:0,total:0,steps:[]},hidden:[]};try{GD=Object.assign(GD,JSON.parse(document.getElementById("${GUIDE_ID}")?.textContent||"{}"));}catch(e){}
const GD_PSOURCE=${JSON.stringify(PROBLEM_SOURCES)};
const GD_KEY="${STORAGE_PREFIX}-guide:"+(typeof DOC_KEY==="string"?DOC_KEY:document.title);
const GD_FIELDS={impact:["who","count","of","unit","source"],options:["criteria","rows"],decision:["text","by"],problem:["text","source","url","from"]};
const GD_LABEL={who:"Who is affected",count:"How many",of:"Out of (the denominator)",unit:"Unit (what is counted)",source:"Where the number comes from",criteria:"Criteria, separated by |",rows:"Options, one per line: KEY | Title | one value per criterion",by:"Who decides (optional)",url:"Link (https, optional)",from:"Who said it (optional)"};
const GD_PH={who:"Checkouts paid with fewer seats",count:"60",of:"214",unit:"checkouts",source:"impact_q3.sql",criteria:"effort | risk | undo",rows:"A | Do nothing | none | high | n/a\\nB | Keep the seat count | 4 days | low | easy"};
// What the interview remembers in this tab: where the author is and everything typed and not yet applied. It is saved
// on every keystroke, so Skip, Back, a reload and a 409 all keep the text.
let gdState={on:false,step:0,tab:"q",drafts:{},sources:{}};
function gdLoad(){
  let v=null;try{v=JSON.parse(sessionStorage.getItem(GD_KEY)||"null");}catch(e){}
  if(!v||typeof v!=="object")return;
  gdState.on=v.on===true;
  if(Number.isInteger(v.step)&&v.step>=0&&v.step<GD.steps.length)gdState.step=v.step;
  if(v.tab==="p")gdState.tab="p";
  if(v.drafts&&typeof v.drafts==="object")for(const k of Object.keys(v.drafts)){const d=v.drafts[k];if(!d||typeof d!=="object")continue;const o={};for(const f of Object.keys(d))if(typeof d[f]==="string")o[f]=d[f];gdState.drafts[k]=o;}
  if(v.sources&&typeof v.sources==="object")for(const k of Object.keys(v.sources))if(Array.isArray(v.sources[k]))gdState.sources[k]=v.sources[k].filter(s=>s&&typeof s.text==="string"&&typeof s.for==="string").map(s=>({text:s.text,for:s.for,src:typeof s.src==="string"?s.src:""}));
}
// A browser that cannot keep the text (storage full or off) is said so on the page: the text is then only in the form.
let gdKept=true;
function gdKeepNote(){const n=gdRoot?gdRoot.querySelector(".gd-nokeep"):null;if(n)n.hidden=gdKept;}
function gdSave(){try{sessionStorage.setItem(GD_KEY,JSON.stringify(gdState));gdKept=true;}catch(e){gdKept=false;}gdKeepNote();}
const gdT=(s)=>String(s==null?"":s).replace(/\\r\\n/g,"\\n").trim();
const gdRec=(id)=>GD.recs.find(r=>r.id===id);
const gdFields=(slot)=>GD_FIELDS[slot.kind]||["text"];
// The record a question already has, as the form shows it. null: not answered in the doc yet.
function gdCurrent(slot){
  if(!gdRec(slot.id))return null;
  const v=AU_VALS[slot.id]||{},b=AU_BODIES[slot.id]||"";
  if(slot.kind==="impact")return {who:v.who||"",count:v.count||"",of:v.of||"",unit:v.unit||"",source:v.source||""};
  if(slot.kind==="options")return {criteria:v.criteria||"",rows:v.rows||""};
  if(slot.kind==="decision")return {text:b,by:v.decided_by||""};
  if(slot.kind==="problem")return {text:b,source:v.source||"other",url:v.url||"",from:v.from||""};
  return {text:b};
}
// Template text (new --template) is nobody's answer yet: the form shows it as a hint and starts empty.
// A hidden record under a question's id: the page does not show hidden records, so the question cannot be edited here.
const gdHid=(slot)=>GD.hidden.includes(slot.id);
const gdTpl=(slot)=>{const r=gdRec(slot.id);return !!(r&&r.template);};
function gdVals(slot){
  const cur=gdCurrent(slot)||{},d=gdState.drafts[slot.id]||{},out={},tpl=gdTpl(slot);
  for(const f of gdFields(slot))out[f]=typeof d[f]==="string"?d[f]:(tpl&&!(slot.kind==="problem"&&f==="source")?"":(cur[f]||""));
  if(slot.kind==="problem"&&!out.source)out.source="other";
  return out;
}
// saved: the doc has the record and the form matches it. edited: it has it and the form differs. typed: no record,
// something typed. gap: neither. A select left at its default is not something typed.
function gdSlotState(slot){
  const cur=gdCurrent(slot),v=gdVals(slot);
  const fs=gdFields(slot).filter(f=>!(slot.kind==="problem"&&f==="source"&&!cur));
  if(gdHid(slot))return "hidden";
  if(cur&&gdTpl(slot))return fs.some(f=>!(slot.kind==="problem"&&f==="source")&&gdT(v[f]))?"edited":"template";
  if(cur)return fs.some(f=>gdT(v[f])!==gdT(cur[f]))?"edited":"saved";
  return fs.some(f=>gdT(v[f]))?"typed":"gap";
}
// The edits one question's answer is: an add under the question's own id the first time, a set on that id after.
const gdIsGap=(st)=>st==="gap"||st==="template";
// Fields a record can do without: clearing one takes the attribute off. Any other field, once saved, cannot be emptied.
const GD_OPTIONAL={impact:["of","source"],decision:["by"],problem:["url","from"]};
const gdCanClear=(slot,f)=>(GD_OPTIONAL[slot.kind]||[]).includes(f);
// What stops a step from applying, in words: a saved answer whose own text (or a field it needs) was emptied.
function gdBlocks(step){
  const out=[];
  for(const slot of step.slots){
    const cur=gdCurrent(slot);if(!cur||gdTpl(slot)||gdHid(slot))continue;
    const v=gdVals(slot);
    for(const f of gdFields(slot)){
      if(gdT(v[f])||!gdT(cur[f])||gdCanClear(slot,f))continue;
      out.push(f==="text"?slot.q+": an answer cannot be left empty. Write new text, or go to Reader view and use Delete on "+slot.id+" to take the answer out.":slot.q+": "+(GD_LABEL[f]||f)+" cannot be left empty.");
    }
  }
  return out;
}
function gdSlotOps(step,slot){
  const cur=gdCurrent(slot),v=gdVals(slot),id=slot.id,section=step.id;
  if(gdHid(slot))return [];
  if(!cur){
    if(gdSlotState(slot)==="gap")return [];
    if(slot.kind==="impact"){const a={section,id,who:gdT(v.who),count:gdT(v.count),unit:gdT(v.unit)};if(gdT(v.of))a.of=gdT(v.of);if(gdT(v.source))a.source=gdT(v.source);return [{op:"add-impact",args:a}];}
    if(slot.kind==="options")return [{op:"add-options",args:{section,id,criteria:gdT(v.criteria),rows:gdT(v.rows),raw:"1"}}];
    if(slot.kind==="problem"){const a={section,id,text:gdT(v.text),source:v.source||"other",raw:"1"};if(gdT(v.url))a.url=gdT(v.url);if(gdT(v.from))a.from=gdT(v.from);return [{op:"add-problem",args:a}];}
    if(slot.kind==="decision"){const a={section,id,text:gdT(v.text),state:"proposed",raw:"1"};if(gdT(v.by))a.by=gdT(v.by);return [{op:"add-decision",args:a}];}
    if(slot.kind==="summary")return [{op:"add-summary",args:{section,id,text:gdT(v.text),raw:"1"}}];
    return [{op:"add-"+slot.kind,args:{section,id,text:gdT(v.text),raw:"1"}}];
  }
  const ops=[],changed=(f)=>gdT(v[f])!==gdT(cur[f]);
  const attr=(f,key)=>{if(changed(f)&&(gdT(v[f])||gdCanClear(slot,f)))ops.push({op:"set",args:{id,key:key||f,value:gdT(v[f])}});};
  if(slot.kind==="impact"){
    // count may never pass of: whichever grows is written first.
    const order=Number(gdT(v.of)||0)>=Number(cur.of||0)?["of","count"]:["count","of"];
    for(const f of order.concat(["who","unit","source"]))attr(f);
    return ops;
  }
  if(slot.kind==="options"){
    if(changed("criteria")||changed("rows"))ops.push({op:"set",args:{id,key:"text",value:"criteria: "+gdT(v.criteria)+"\\n"+gdT(v.rows),raw:"1"}});
    return ops;
  }
  if(gdT(v.text)&&changed("text"))ops.push({op:"set",args:{id,key:"text",value:gdT(v.text),raw:"1"}});
  if(slot.kind==="decision")attr("by","decided_by");
  if(slot.kind==="problem"){attr("source");attr("url");attr("from");}
  return ops;
}
// A whole step as one list: its section if the doc lacks it, each answer, then the sources as evidence.
function gdStepOps(step){
  const slots=step.slots.flatMap(s=>gdSlotOps(step,s));
  const srcs=(gdState.sources[step.id]||[]).map(s=>{const a={for:s.for,text:s.text,raw:"1"};if(s.src)a.src=s.src;return {op:"add-evidence",args:a};});
  const ops=[];
  if((slots.length||srcs.length)&&!GD.sections.some(s=>s.id===step.id)){
    const a={id:step.id,title:step.name};
    const before=GD.steps.slice(0,GD.steps.indexOf(step)).map(s=>s.id).filter(id=>GD.sections.some(s=>s.id===id));
    if(before.length)a.after=before[before.length-1];
    ops.push({op:"add-section",args:a});
  }
  return ops.concat(slots,srcs);
}
// Steps with at least one written record, as the server counted them from the file (completeness in guide.ts): pending
// or approved, not a draft, not template text, and never what is only typed here. A count of records, never a score.
function gdMeter(){
  return {done:GD.meter.done,total:GD.meter.total||GD.steps.length};
}
// Pasted text and a link or path. A paste whose first line is a link gives the link.
function gdReadPaste(text,link){
  let t=gdT(text),src=gdT(link);
  if(!src){const lines=t.split("\\n"),first=(lines[0]||"").trim();if(/^https?:\\/\\/\\S+$/.test(first)){src=first;t=lines.slice(1).join("\\n").trim();}}
  return {text:t,src};
}
async function gdSend(path,body){
  let r;
  try{r=await fetch(path,{method:"POST",headers:{"content-type":"application/json","${AUTHOR_HEADER}":AU_TOKEN},body:JSON.stringify(Object.assign({base:AU_BASE},body))});}
  catch(e){return {ok:false,status:0,errors:["Could not reach the server: "+e.message]};}
  let j;try{j=await r.json();}catch(e){j={ok:false,errors:["Unexpected reply ("+r.status+")"]};}
  j.status=r.status;
  if(!r.ok){j.ok=false;if(!j.errors)j.errors=[j.error||("Request failed ("+r.status+")")];}
  return j;
}
function gdErr(j){
  const ul=auEl("ul");for(const e of j.errors||[])ul.append(auEl("li",{text:e}));
  const box=auEl("div",{class:"au-err",role:"alert"},ul);
  if(j.status===409){
    box.append(auEl("p",{class:"au-note",text:"What you typed is kept in this tab and comes back after the reload."}));
    const b=auEl("button",{type:"button",class:"au-do",text:"Reload page"});b.addEventListener("click",auReload);box.append(b);
  }
  return box;
}
let gdRoot=null,gdSeq=0,gdPending=null,gdBusy=false;
function gdOpen(i){
  if(Number.isInteger(i))gdState.step=Math.max(0,Math.min(GD.steps.length-1,i));
  gdState.on=true;gdSave();gdRender(true);
}
function gdClose(){
  gdState.on=false;gdSave();
  document.documentElement.removeAttribute("data-guide");
  if(gdRoot){gdRoot.remove();gdRoot=null;}
}
function gdRender(focus){
  if(!GD.steps.length)return;
  document.documentElement.setAttribute("data-guide","");
  const step=GD.steps[gdState.step];
  gdPending=null;gdSeq++;
  const fresh=auEl("section",{id:"guide",class:"gd","aria-label":"Guided steps","data-tab":gdState.tab});
  if(gdRoot)gdRoot.replaceWith(fresh);else main.parentElement.insertBefore(fresh,main);
  gdRoot=fresh;
  // top: where the author is, the meter and the way out
  const m=gdMeter();
  const prog=auEl("progress",{max:String(m.total),value:String(m.done),"aria-label":"Steps with at least one record"});
  const exit=auEl("button",{type:"button",class:"au-do","data-gd":"exit",text:"Reader view"});
  exit.addEventListener("click",gdClose);
  // The count is the disclosure: what it counts folds out under it, closed by default (P24, no standing hint text; the words stay, PLAN.md:157).
  const meter=auEl("div",{class:"gd-meter","data-gd":"meter"},prog,
    auEl("details",{},auEl("summary",{},auEl("b",{text:m.done+" of "+m.total+" steps have a record"})),
    auEl("p",{},auEl("small",{text:"Counts steps that have at least one record written for review (pending or approved). Template text does not count, nor does anything typed and not applied. It is a count of records, not of quality: It does not say whether they are right or enough."}))));
  const nokeep=auEl("p",{class:"gd-nokeep au-err",role:"alert",text:"This browser could not keep your text (its storage is full or switched off). It is still in the form, but a reload or closing the tab would lose it: copy it somewhere safe before you go on."});
  nokeep.hidden=gdKept;
  fresh.append(auEl("div",{class:"gd-top"},auEl("h2",{text:"Guided steps"}),meter,exit,nokeep));
  // rail (a stepper on a phone): one button per step
  const ol=auEl("ol");
  const rail=auEl("nav",{class:"gd-rail","aria-label":"Steps"},ol);
  GD.steps.forEach((st,i)=>{
    const b=auEl("button",{type:"button",class:"gd-step","data-step":st.id},auEl("span",{class:"gd-n","aria-hidden":"true",text:String(i+1)}),auEl("span",{class:"gd-sn",text:st.name}),auEl("span",{class:"gd-sc"}));
    if(i===gdState.step)b.setAttribute("aria-current","step");
    b.addEventListener("click",()=>gdOpen(i));
    ol.append(auEl("li",{},b));
  });
  rail.addEventListener("keydown",(e)=>{
    const d=e.key==="ArrowDown"||e.key==="ArrowRight"?1:e.key==="ArrowUp"||e.key==="ArrowLeft"?-1:0;if(!d)return;
    const bs=[...ol.querySelectorAll("button")],at=bs.indexOf(e.target.closest("button"));if(at<0)return;
    e.preventDefault();bs[Math.max(0,Math.min(bs.length-1,at+d))].focus();
  });
  fresh.append(rail);
  // phone: the form and the preview take turns
  const tq=auEl("button",{type:"button","data-gd":"tab-q",text:"Questions"}),tp=auEl("button",{type:"button","data-gd":"tab-p",text:"Live preview"});
  const tab=(t)=>{gdState.tab=t;gdSave();fresh.setAttribute("data-tab",t);tq.setAttribute("aria-pressed",String(t==="q"));tp.setAttribute("aria-pressed",String(t==="p"));};
  tq.addEventListener("click",()=>tab("q"));tp.addEventListener("click",()=>tab("p"));tab(gdState.tab);
  fresh.append(auEl("div",{class:"gd-tabs",role:"group","aria-label":"Show"},tq,tp));
  // the form
  const h=auEl("h3",{tabindex:"-1",text:step.name});
  const form=auEl("div",{class:"gd-form"},
    h,auEl("p",{text:step.intro}),
    auEl("div",{class:"gd-good"},auEl("b",{text:"What good looks like"}),auEl("p",{text:step.good})),
    auEl("p",{},auEl("b",{text:step.slots.length+" guiding questions"})));
  const qs=auEl("ol",{class:"gd-qs"});
  const result=auEl("div",{class:"gd-result","aria-live":"polite","data-gd":"result"});
  const apply=auEl("button",{type:"button",class:"au-do au-go","data-gd":"apply",text:"Apply"});apply.hidden=true;
  const prevBody=auEl("div",{class:"gd-prev-body","data-gd":"preview"});
  const prevNote=auEl("small",{"data-gd":"preview-note",text:"The "+step.name+" section as the doc draws it, with what you have typed. Nothing is written until you apply."});
  const gaps=auEl("div",{"data-gd":"gaps"});
  const stale=()=>{gdPending=null;apply.hidden=true;if(result.querySelector(".au-diff"))result.replaceChildren();};
  // marks: each question's state, the rail counts and the gap blocks, from what is typed right now
  const marks=()=>{
    for(const li of qs.children){
      const slot=step.slots.find(s=>s.id===li.dataset.slot),st=gdSlotState(slot),rec=gdRec(slot.id);
      li.setAttribute("data-state",st);
      li.querySelector(".gd-chip").textContent=st==="saved"?(rec.status==="approved"?"Saved, approved":"Saved, needs your review"):st==="edited"?"Edited, not applied":st==="typed"?"Typed, not applied":st==="template"?"Template text, not yet written":st==="hidden"?"Answered by a hidden record":"Not yet researched";
    }
    GD.steps.forEach((st,i)=>{
      const b=ol.children[i].querySelector("button"),have=st.slots.filter(s=>gdRec(s.id)&&!gdTpl(s)).length,gap=st.slots.filter(s=>gdIsGap(gdSlotState(s))).length;
      b.setAttribute("data-done",have===st.slots.length?"1":"0");b.setAttribute("data-gaps",gap?"1":"0");
      // One count per row (P6): the gaps while any are left, else how many are written, else nothing (the filled ring says done).
      const sc=b.querySelector(".gd-sc");
      if(gap)sc.replaceChildren(auEl("em",{text:gap+(gap===1?" gap":" gaps")}));else sc.replaceChildren(have<st.slots.length?have+" of "+st.slots.length:"");
    });
    targets();
    gaps.replaceChildren(...step.slots.filter(s=>gdIsGap(gdSlotState(s))).map(s=>auEl("div",{class:"gd-gap","data-gap":s.id},auEl("b",{text:gdSlotState(s)==="template"?"Template text, not yet written":"Not yet researched"}),auEl("span",{text:s.q}))));
  };
  // preview: the section as the server's renderer draws it after these edits. Dry run, base-checked, nothing written.
  const preview=async(show)=>{
    const ops=gdStepOps(step),n=++gdSeq,blocks=gdBlocks(step);
    if(show&&blocks.length){
      gdPending=null;apply.hidden=true;
      result.replaceChildren(gdErr({errors:blocks}));
      return;
    }
    if(show)result.replaceChildren(auEl("p",{class:"au-note",text:"Checking..."}));
    const j=await gdSend("/author/batch",{ops,dry:true,preview:step.id});
    if(n!==gdSeq)return;
    if(!j.ok){
      gdPending=null;apply.hidden=true;
      if(show||j.status===409)result.replaceChildren(gdErr(j));
      else prevNote.textContent="Preview paused: "+((j.errors||[]).slice(1).join(" ")||(j.errors||[])[0]||"the edit does not apply yet")+".";
      return;
    }
    // Nothing typed and nothing in the section: one sentence, no boxes repeating the questions beside it (R2-A, P23).
    const bare=!j.html&&!ops.length;
    gaps.hidden=bare;
    prevNote.textContent=bare?"Nothing to preview yet. Preview changes shows it here.":"The "+step.name+" section as the doc draws it, with what you have typed. Nothing is written until you apply.";
    if(bare)prevBody.replaceChildren();
    else if(j.html){prevBody.innerHTML=j.html;try{if(typeof wireFlows==="function")wireFlows(prevBody);if(typeof wireSequences==="function")wireSequences(prevBody);if(typeof wirePlayback==="function")wirePlayback(prevBody);}catch(e){}}
    else prevBody.replaceChildren(auEl("p",{class:"au-note",text:"No records in this section yet."}));
    if(!show)return;
    if(!ops.length){result.replaceChildren(auEl("p",{class:"au-note",text:"Nothing to apply: answer a question or add a source first."}));return;}
    gdPending={ops,mine:true};apply.hidden=false;apply.disabled=false;
    result.replaceChildren(auEl("p",{class:"au-note",text:"Preview only, nothing written yet. "+ops.length+(ops.length===1?" edit":" edits")+", applied together. New records start as Needs your review."}),auDiffNode(j.diff));
  };
  step.slots.forEach((slot,qi)=>{
    const vals=gdVals(slot);
    const li=auEl("li",{class:"gd-q","data-slot":slot.id},
      auEl("div",{class:"gd-qh"},auEl("h4",{text:(qi+1)+". "+slot.q}),auEl("span",{class:"gd-chip"})),auEl("p",{class:"gd-hint",text:slot.hint}));
    const grid=auEl("div",{class:"gd-grid"});
    for(const f of gdFields(slot)){
      let i;
      if(f==="text"||f==="rows"){
        i=auEl("textarea",{rows:f==="rows"?"4":"3"});if(f==="rows")i.className="gd-mono";
        if(f==="text")i.setAttribute("aria-label",slot.q);
      }else if(slot.kind==="problem"&&f==="source"){
        i=auEl("select");for(const k of GD_PSOURCE){const o=auEl("option",{value:k,text:k});if(k===vals.source)o.selected=true;i.append(o);}
      }else i=auEl("input",{type:"text"});
      i.setAttribute("data-f",f);
      if(GD_PH[f])i.placeholder=GD_PH[f];
      if(gdTpl(slot)){const c=gdCurrent(slot)||{};if(c[f])i.placeholder=c[f];}
      if(i.tagName!=="SELECT")i.value=vals[f];
      if(gdHid(slot))i.disabled=true;
      const on=()=>{(gdState.drafts[slot.id]=gdState.drafts[slot.id]||{})[f]=i.value;gdSave();stale();marks();};
      i.addEventListener("input",on);
      i.addEventListener("change",()=>{on();preview(false);});
      if(f==="text")li.append(i);
      else if(f==="rows")li.append(auEl("label",{},GD_LABEL[f],i));
      else grid.append(auEl("label",{},f==="source"&&slot.kind==="problem"?"Where it came from":GD_LABEL[f],i));
    }
    if(grid.children.length)li.append(grid);
    if(gdHid(slot))li.append(auEl("p",{class:"gd-hidden au-note",text:slot.id+" is in the file but hidden (visibility=hidden), so it is not shown or edited here. To work on it, show it again: ${CMD} set "+(typeof DOC_ID==="string"&&DOC_ID?DOC_ID:"<file>")+" "+slot.id+" visibility=shown, then reload."}));
    qs.append(li);
  });
  form.append(qs);
  // sources: pasted text becomes evidence under one of this step's answers (in Problem, the customer's words).
  // A dropped file is never read or sent: only its name is kept, as a path next to the doc.
  const srcBox=auEl("div",{class:"gd-src","data-gd":"sources"});
  const sText=auEl("textarea",{rows:"3","data-gd":"src-text",placeholder:"Paste a Slack message, an email or notes"});
  const sLink=auEl("input",{type:"text","data-gd":"src-link",placeholder:"https://... or a path next to the doc, such as assets/export.csv"});
  const sFor=auEl("select",{"data-gd":"src-for"});
  const sNote=auEl("p",{class:"au-note","data-gd":"src-note"});
  const sList=auEl("ul",{class:"gd-srcs","data-gd":"src-list"});
  const targets=()=>{
    const keep=sFor.value,out=[];
    for(const s of step.slots){
      if(s.kind==="problem"&&(!gdRec(s.id)||gdTpl(s)))out.push([s.id,"The customer's words (the problem itself)"]);
      else if((s.kind==="claim"||s.kind==="decision")&&!gdIsGap(gdSlotState(s))&&!gdHid(s))out.push([s.id,"Evidence for: "+s.q]);
    }
    sFor.replaceChildren(...out.map(([v,t])=>auEl("option",{value:v,text:t})));
    if(keep)sFor.value=keep;
    if(!sFor.value&&out.length)sFor.value=out[0][0];
    return out.length;
  };
  const listSources=()=>{
    const mine=gdState.sources[step.id]||[];
    const saved=GD.recs.filter(r=>r.type==="evidence"&&step.slots.some(s=>s.id===r.for));
    sList.replaceChildren(
      ...mine.map((s,i)=>{const rm=auEl("button",{type:"button",class:"au-lnk",text:"Remove"});rm.addEventListener("click",()=>{mine.splice(i,1);gdSave();stale();listSources();preview(false);});return auEl("li",{"data-src":"pending"},auEl("span",{text:"Not applied: "+(s.src?s.src+" · ":"")+s.text.slice(0,80)}),rm);}),
      ...saved.map(r=>auEl("li",{"data-src":"saved"},auEl("span",{text:"Saved as "+r.id+" ("+r.status+"), evidence for "+r.for}))));
  };
  const addSource=()=>{
    targets();
    const p=gdReadPaste(sText.value,sLink.value),to=sFor.value,slot=step.slots.find(s=>s.id===to);
    if(!slot){sNote.textContent="Answer one of the questions above first: a source is saved as evidence for an answer.";return;}
    if(!p.text){sNote.textContent="Say in a line what this source shows: a link alone tells a reader nothing.";return;}
    if(slot.kind==="problem"){
      if(p.src&&!/^https:\\/\\//.test(p.src)){sNote.textContent="The problem's link must be an https address. For a file or notes, leave the link empty.";return;}
      const d=gdState.drafts[slot.id]=gdState.drafts[slot.id]||{};
      d.text=p.text;
      if(p.src){d.url=p.src;const k=detectSource(p.src);d.source=GD_PSOURCE.includes(k)?k:(d.source||"other");}
      gdSave();gdRender(false);
      // The form was drawn again: focus goes to the words just placed, so the keyboard is not left nowhere.
      const put=[...gdRoot.querySelectorAll(".gd-q")].find(q=>q.getAttribute("data-slot")===slot.id);
      const tx=put?[...put.querySelectorAll("[data-f]")].find(e=>e.getAttribute("data-f")==="text"):null;
      if(tx)tx.focus();
      return;
    }
    (gdState.sources[step.id]=gdState.sources[step.id]||[]).push({text:p.text,src:p.src,for:to});
    sText.value="";sLink.value="";sNote.textContent="Added to this step. It is written with the step when you apply.";
    gdSave();stale();listSources();preview(false);
    sText.focus();
  };
  const add=auEl("button",{type:"button",class:"au-do","data-gd":"src-add",text:"Add source"});
  add.addEventListener("click",addSource);
  sFor.addEventListener("focus",targets);
  // Only a dragged file is taken here. Dragged text is left to the browser, so it can be dropped into a field.
  const hasFiles=(e)=>{const d=e.dataTransfer;if(!d)return false;if(d.files&&d.files.length)return true;return !!d.types&&[...d.types].includes("Files");};
  srcBox.addEventListener("dragover",(e)=>{if(!hasFiles(e))return;e.preventDefault();srcBox.setAttribute("data-over","");});
  srcBox.addEventListener("dragleave",()=>srcBox.removeAttribute("data-over"));
  srcBox.addEventListener("drop",(e)=>{
    srcBox.removeAttribute("data-over");
    const files=e.dataTransfer&&e.dataTransfer.files?[...e.dataTransfer.files]:[];
    if(!files.length)return;
    e.preventDefault();
    sLink.value=String(files[0].name||"");
    sNote.textContent="Only the file's name was taken, as a path next to the doc. Nothing was read or uploaded: put the file beside the doc yourself.";
  });
  srcBox.append(auEl("h4",{text:"Sources for this step"}),
    auEl("details",{},auEl("summary",{},auEl("small",{text:"How sources are kept"})),auEl("p",{},auEl("small",{text:"Paste text and it is saved as evidence for one of your answers (in Problem, as the customer's own words). A dropped file is not uploaded: only its name is kept, as a path next to the doc."}))),
    auEl("label",{},"Pasted text",sText),auEl("label",{},"Link or path (optional)",sLink),auEl("label",{},"Save it as",sFor),auEl("div",{},add),sNote,sList);
  form.append(srcBox);
  form.append(result);
  // back, forward, preview, apply. Moving between steps writes nothing and loses nothing.
  const last=gdState.step===GD.steps.length-1,empty=step.slots.every(s=>gdIsGap(gdSlotState(s)))&&!(gdState.sources[step.id]||[]).length;
  const back=auEl("button",{type:"button",class:"au-do","data-gd":"back",text:"Back"});back.disabled=gdState.step===0;
  const next=auEl("button",{type:"button",class:"au-do","data-gd":"next",text:last?"Last step":empty?"Skip":"Next: "+GD.steps[gdState.step+1].name});next.disabled=last;
  const pv=auEl("button",{type:"button",class:"au-do","data-gd":"preview-btn",text:"Preview changes"});
  back.addEventListener("click",()=>gdOpen(gdState.step-1));
  next.addEventListener("click",()=>gdOpen(gdState.step+1));
  pv.addEventListener("click",()=>preview(true));
  apply.addEventListener("click",async()=>{
    if(!gdPending||gdBusy)return;gdBusy=true;apply.disabled=true;
    const p=gdPending,j=await gdSend("/author/batch",{ops:p.ops,step:step.id});
    gdBusy=false;
    if(!j.ok){gdPending=null;apply.hidden=true;result.replaceChildren(gdErr(j));return;}
    // What was applied is in the doc now: its typed copy goes. Anything else typed stays.
    if(p.mine){for(const s of step.slots)delete gdState.drafts[s.id];delete gdState.sources[step.id];}
    else for(const o of p.ops)if(o.args&&typeof o.args.id==="string")delete gdState.drafts[o.args.id];
    gdSave();
    // Not while a recording is running: it reloads once the recording is saved.
    if(wkActive())wkLater(()=>location.reload());else location.reload();
  });
  form.append(auEl("div",{class:"gd-acts"},back,next,auEl("span",{class:"gd-sp"}),pv,apply));
  fresh.append(form,auEl("aside",{class:"gd-prev","aria-label":"Live preview"},auEl("h3",{text:"Live preview"}),prevNote,prevBody,gaps));
  targets();listSources();marks();
  if(focus)h.focus();
  preview(false);
}
// New doc: a guided skeleton next to this one. The server then serves it, and the page opens on its first step.
function gdNewForm(){
  const box=auEl("div",{class:"au-panel",role:"group","aria-label":"New doc","data-au":"new-doc"});
  const title=auEl("input",{type:"text",maxlength:"200","data-au":"new-title",placeholder:"Seats reset to 1 at checkout"}),name=auEl("input",{type:"text",maxlength:"84","data-au":"new-name",placeholder:"seats-reset.md"});
  const go=auEl("button",{type:"button",class:"au-do au-go",text:"Create and start the interview"});
  const result=auEl("div",{"aria-live":"polite"});
  let touched=false,busy=false;
  name.addEventListener("input",()=>{touched=true;});
  title.addEventListener("input",()=>{if(!touched)name.value=(title.value.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,60)||"new-doc")+".md";});
  go.addEventListener("click",async()=>{
    if(busy)return;
    if(!title.value.trim()||!name.value.trim()){result.replaceChildren(auEl("p",{class:"au-err",role:"alert",text:"Give the doc a title and a file name."}));return;}
    busy=true;const j=await gdSend("/author/new",{title:title.value.trim(),name:name.value.trim()});busy=false;
    if(!j.ok){result.replaceChildren(gdErr(j));return;}
    location.assign(j.url);
  });
  box.append(auEl("p",{class:"au-note",text:"Writes a new file next to this doc with the eight guided sections and no records, then opens the interview on it. It never overwrites a file. This doc stays as it is; to come back to it, start the server on it again."}),
    auEl("div",{class:"au-row"},auEl("label",{class:"au-wide"},"Title",title),auEl("label",{class:"au-wide"},"File name",name)),auEl("div",{class:"au-row"},go),result);
  return box;
}
let gdWired=false;
function guideWire(){
  if(gdWired)return;gdWired=true;
  gdLoad();
  let asked=false;try{asked=/[?&]guide=1(&|$)/.test(String(location.search||""));}catch(e){}
  if(asked)gdState.on=true;
  // On load (a link to ?guide=1, the reload after Apply) focus goes to the step's heading, as it does on a step change.
  if(gdState.on&&GD.steps.length){gdSave();gdRender(true);}
}
`;
}
