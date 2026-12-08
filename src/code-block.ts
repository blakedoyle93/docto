// A fenced code block as the page shows it: a header with the language and a Copy button, then the code in a scroll
// region, coloured by highlight.ts as static spans (no runtime colouring). Also the excerpt block (excerpt.ts) and
// the one small delegated script for Copy and for the scroll regions. Every character of the code is escaped here;
// nothing in the code can write a tag or an attribute.
import { HL_MAX_BYTES, HL_MAX_LINES, cleanLang, langLabel, tokenize, type Kind, type Tokens } from "./highlight.js";

/** Characters that never reach the page raw: the markup characters, and control, bidi and invisible characters (shown as their code point, so a reader can see what a pasted line hides, and Copy never carries them). */
const ESC_RE = new RegExp("[&<>\"'\\u0000-\\u0008\\u000b-\\u001f\\u007f-\\u009f\\u00ad\\u061c\\u180e\\u200b\\u200e\\u200f\\u2028-\\u202e\\u2060-\\u206f\\ufeff\\ufff9-\\ufffb]", "g");
const NAMED: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
function escOne(ch: string): string {
  const named = NAMED[ch];
  if (named !== undefined) return named;
  const hex = (ch.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, "0");
  return `<span class="tk-x" title="U+${hex}">‹U+${hex}›</span>`;
}
/** Plain text for an attribute: markup characters escaped, control and invisible characters dropped. */
const ESC_ONE = new RegExp(ESC_RE.source);
export const attrText = (s: string): string => [...s].filter((ch) => !ESC_ONE.test(ch) || NAMED[ch] !== undefined).map((ch) => NAMED[ch] ?? ch).join("");
export const escCode = (s: string): string => s.replace(ESC_RE, escOne);

export interface BlockOptions {
  /** The fence's language word (cleaned here). */
  lang?: string | null | undefined;
  code: string;
  numbers?: boolean | undefined;
  /** Lines (1 to n of this block) to mark. */
  hl?: Set<number> | undefined;
  /** The number the first line carries, when numbers are shown (an excerpt starts mid-file). */
  start?: number | undefined;
  /** A name for the header when it is not the language (an excerpt names its path). */
  title?: string | undefined;
}

export interface FenceMeta { numbers: boolean; hl: number[]; start: number | undefined }
/** `numbers`, `hl=2,5-7` and `start=10` after the language word of a fence. Words it does not know are ignored, never an error. */
export function parseMeta(meta: string | null | undefined): FenceMeta {
  const out: FenceMeta = { numbers: false, hl: [], start: undefined };
  if (!meta || meta.length > 400) return out;
  for (const word of meta.split(" ")) {
    if (word === "numbers") out.numbers = true;
    else if (word.startsWith("start=") && /^\d{1,7}$/.test(word.slice(6)) && Number(word.slice(6)) >= 1) out.start = Number(word.slice(6));
    else if (word.startsWith("hl=")) {
      for (const part of word.slice(3).split(",")) {
        const dash = part.indexOf("-");
        const a = dash < 0 ? part : part.slice(0, dash);
        const b = dash < 0 ? part : part.slice(dash + 1);
        if (!/^\d{1,5}$/.test(a) || !/^\d{1,5}$/.test(b)) continue;
        const lo = Number(a), hi = Math.min(Number(b), lo + HL_MAX_LINES);
        for (let l = lo; l <= hi && out.hl.length < HL_MAX_LINES; l++) if (l >= 1) out.hl.push(l);
      }
    }
  }
  return out;
}

/** "Lines 2, 5 to 7 highlighted": the ranges as a reader says them. */
function hlWords(lines: number[]): string {
  const sorted = [...new Set(lines)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === (sorted[j] as number) + 1) j++;
    parts.push(j > i ? `${sorted[i]} to ${sorted[j]}` : String(sorted[i]));
    i = j + 1;
  }
  const said = parts.length > 6 ? `${parts.slice(0, 6).join(", ")} and more` : parts.join(", ");
  return `${sorted.length === 1 ? "Line" : "Lines"} ${said} highlighted`;
}

const wrap = (k: Kind | null, text: string): string => (k === null ? escCode(text) : `<span class="tk-${k}">${escCode(text)}</span>`);

/** The inside of `<code>`: one span per line, a newline between (so the text of the element is the code). */
function linesHtml(code: string, tk: Tokens | null, hl: Set<number>): string {
  const lines: string[] = [];
  let cur = "";
  const flush = (): void => { lines.push(cur); cur = ""; };
  if (tk === null) for (const l of code.split("\n")) lines.push(escCode(l));
  else {
    for (const t of tk.toks) {
      const parts = t.t.split("\n");
      for (let i = 0; i < parts.length; i++) {
        if (i > 0) flush();
        cur += wrap(t.k, parts[i] as string);
      }
    }
    flush();
  }
  return lines.map((l, i) => {
    const cls = ["cl", hl.has(i + 1) ? "hl" : "", tk?.lineClass?.[i] ? `cl-${tk.lineClass[i]}` : ""].filter(Boolean).join(" ");
    return `<span class="${cls}">${l}</span>`;
  }).join("\n");
}

/** One code block, as HTML. Never throws. */
export function codeBlockHtml(o: BlockOptions): string {
  const word = cleanLang(o.lang);
  const code = o.code.replace(/\r\n?/g, "\n");
  let lineCount = 1;
  for (let i = code.indexOf("\n"); i >= 0 && lineCount <= HL_MAX_LINES; i = code.indexOf("\n", i + 1)) lineCount++;
  // Over a limit the block stays plain: no colour, no line spans, no numbers.
  const small = lineCount <= HL_MAX_LINES && code.length <= HL_MAX_BYTES;
  const tk = small ? tokenize(word, code) : null;
  const hl = small ? o.hl ?? new Set<number>() : new Set<number>();
  const numbers = small && !!o.numbers;
  const label = o.title ?? langLabel(word);
  const body = small ? linesHtml(code, tk, hl) : escCode(code);
  const start = Math.max(1, Math.min(o.start ?? 1, 9_999_999));
  const digits = String(start + lineCount - 1).length;
  const style = numbers ? ` style="--ln0:${start - 1};--lnw:${digits}ch"` : "";
  const note = hl.size && small ? `<span class="cb-note">${escCode(hlWords([...hl].filter((l) => l <= lineCount)))}</span>` : "";
  return (
    `<div class="codeblock${numbers ? " cb-n" : ""}${small ? "" : " cb-plain"}" data-lang="${word || "code"}"${style}>` +
    `<div class="cb-head"><span class="cb-lang">${escCode(label)}</span>${note}` +
    `<button type="button" class="cb-copy" aria-label="${o.title !== undefined ? `Copy code from ${attrText(label)}` : label === "Code" ? "Copy code" : `Copy ${attrText(label)} code`}"><span class="cb-copy-t">Copy</span></button><span class="cb-live" role="status"></span></div>` +
    `<div class="cb-scroll" tabindex="-1"><pre><code>${body}</code></pre></div></div>`
  );
}

/** The token colours as the stylesheet writes them: tokens of the palette, mixed in sRGB (tests compute each against the code ground, light and dark). */
export const TOKEN_STYLE: Record<string, string> = {
  plain: "var(--ink)",
  kw: "var(--brand)",
  s: "color-mix(in srgb,var(--brand-pink) 60%,var(--ink))",
  n: "color-mix(in srgb,var(--red) 80%,var(--brand))",
  f: "color-mix(in srgb,var(--brand-pink) 45%,var(--brand))",
  t: "color-mix(in srgb,var(--brand) 60%,var(--graphite))",
  c: "var(--graphite)",
  p: "color-mix(in srgb,var(--ink) 80%,var(--paper))",
  h: "var(--graphite)",
};
/** The grounds those colours sit on: the block, a marked line, an added line, a removed line. */
export const GROUND_STYLE: Record<string, string> = {
  code: "color-mix(in srgb,var(--ink) 6%,var(--paper))",
  hl: "var(--brand-tint)",
  ins: "color-mix(in srgb,var(--brand) 12%,transparent)",
  del: "color-mix(in srgb,var(--red) 12%,transparent)",
};

const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";

export const CODE_CSS = `
.codeblock{--cb-bg:${GROUND_STYLE.code};margin:var(--s3) 0 0;max-width:100%;background:var(--cb-bg);color:var(--ink);border-top:1px solid var(--hair);border-bottom:1px solid var(--hair)}
/* A block is the text column; from 1100px, in a record with no rail, one whose longest line does not fit takes the wide measure (up to it, then it scrolls). */
.rbody .codeblock{width:max-content;min-width:100%}
@media (min-width:1100px){.rec>.rbody:not(:has(>.rail)) .codeblock:not(.rail .codeblock){max-width:var(--wide)}}
.cb-head{display:flex;align-items:center;gap:var(--s3);min-height:44px;padding-left:var(--s3);border-bottom:1px solid var(--hair);font:700 var(--t1)/1.3 var(--sans);letter-spacing:.06em;text-transform:uppercase;color:var(--graphite)}
.cb-lang{flex:none}
.cb-note{flex:1;min-width:0;font-weight:500;letter-spacing:0;text-transform:none;font-size:var(--t2)}
.cb-head .cb-copy{margin-left:auto}
.cb-copy{flex:none;min-height:44px;min-width:44px;padding:0 var(--s4);border:0;border-left:1px solid var(--hair);background:transparent;color:var(--brand);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;text-transform:none;cursor:pointer}
.cb-copy:hover{background:var(--brand-tint)}
.cb-live{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.cb-scroll{overflow-x:auto;max-width:100%;overscroll-behavior-x:contain}
.cb-scroll:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
.codeblock pre{margin:0;padding:var(--s3) 0;background:none;border:0;overflow:visible;tab-size:2}
.codeblock pre code{display:block;width:max-content;min-width:100%;padding:0;background:none;border-radius:0;font:400 var(--t2)/1.55 ${MONO};font-variant-numeric:normal;font-style:normal;letter-spacing:0;overflow-wrap:normal;white-space:pre;color:var(--ink)}
.codeblock .cl{display:inline-block;min-width:100%;padding:0 var(--s3)}
.codeblock .cl.hl{background:${GROUND_STYLE.hl};box-shadow:inset 3px 0 0 var(--brand)}
.codeblock .cl-ins{background:${GROUND_STYLE.ins}}
.codeblock .cl-del{background:${GROUND_STYLE.del}}
.codeblock .cl.hl.cl-ins,.codeblock .cl.hl.cl-del{background:${GROUND_STYLE.hl}}
.cb-n pre code{counter-reset:ln var(--ln0,0)}
.cb-n .cl::before{counter-increment:ln;content:counter(ln);display:inline-block;box-sizing:content-box;width:var(--lnw,2ch);margin-right:var(--s3);text-align:right;color:var(--graphite);user-select:none;-webkit-user-select:none}
.tk-kw{color:${TOKEN_STYLE.kw};font-weight:700}
.tk-s{color:${TOKEN_STYLE.s}}
.tk-n{color:${TOKEN_STYLE.n}}
.tk-f{color:${TOKEN_STYLE.f}}
.tk-t{color:${TOKEN_STYLE.t};font-style:italic}
.tk-c{color:${TOKEN_STYLE.c};font-style:italic}
.tk-p{color:${TOKEN_STYLE.p}}
.tk-h{color:${TOKEN_STYLE.h};font-weight:700}
.tk-m{font-weight:700;color:var(--ink)}
.cl-ins .tk-m{color:var(--brand)}
.cl-del .tk-m{color:var(--red)}
.tk-x{outline:1px solid var(--graphite);outline-offset:-1px;color:var(--ink);background:var(--paper);font-size:.85em}
.xc{margin:var(--s2) 0 0}
.xc>summary{display:flex;align-items:center;gap:var(--s2);min-height:44px;cursor:pointer;color:var(--brand);font:700 var(--t2)/1.3 var(--sans);letter-spacing:.03em}
.xc>summary:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.xc-where{color:var(--graphite);font-weight:500;letter-spacing:0;overflow-wrap:anywhere}
.xc .codeblock{margin-top:0}
.xc-meta{margin:var(--s1) 0 0;color:var(--graphite);font:500 var(--t2)/1.45 var(--sans);max-width:62ch}
.xc-drift{font-weight:700;color:var(--ink)}
.xc-none{margin:var(--s2) 0 0;color:var(--graphite);font:500 var(--t2)/1.45 var(--sans)}
@media print{
.cb-copy,.cb-live{display:none}
.rbody .codeblock{width:auto}
.cb-scroll{overflow:visible}
.codeblock pre code{width:auto;white-space:pre-wrap;overflow-wrap:anywhere}
.codeblock .cl{display:inline;min-width:0}
.codeblock .cl.hl,.codeblock .cl-ins,.codeblock .cl-del{background:none}
.codeblock .cl.hl{box-shadow:none;text-decoration:underline}
.codeblock{background:none;border-color:#000;break-inside:auto}
.tk-kw,.tk-s,.tk-n,.tk-f,.tk-t,.tk-c,.tk-p,.tk-h{color:#000}
}
`;

/**
 * The page script for code: Copy (one delegated handler, so a block drawn later or moved between lenses works) and the
 * scroll regions. A region is a tab stop, named, only while its code really scrolls and a reader can see it. Copy takes
 * the text of the code element, which holds no line numbers and no hidden characters (those are shown as their code point).
 * Written without a template literal and without a `<` before a letter, so the page's own script scan keeps working.
 */
export const CODE_JS = `
function codeEdges(r){
  const l=r.scrollLeft>1,rt=r.scrollWidth-1>r.scrollLeft+r.clientWidth;
  if(l!==r.hasAttribute("data-ml")){if(l)r.setAttribute("data-ml","");else r.removeAttribute("data-ml");}
  if(rt!==r.hasAttribute("data-mr")){if(rt)r.setAttribute("data-mr","");else r.removeAttribute("data-mr");}
}
try{document.addEventListener("scroll",(e)=>{const t=e.target;if(t&&t.classList&&t.classList.contains("cb-scroll"))codeEdges(t);},true);}catch(e){}
function codeFit(){
  const regs=[...document.querySelectorAll(".cb-scroll")];
  const by=new Map();
  for(const r of regs){const b=r.dataset.n||(r.dataset.n="Code: "+(r.parentNode.querySelector(".cb-lang")||{textContent:"code"}).textContent);by.set(b,(by.get(b)||0)+1);}
  const at=new Map();
  for(const r of regs){
    const b=r.dataset.n,total=by.get(b);let name=b;
    if(total>1){const k=(at.get(b)||0)+1;at.set(b,k);name=b+" ("+k+" of "+total+")";}
    const seen=r.getClientRects().length>0;
    if(seen&&r.scrollWidth>r.clientWidth+1){
      if(r.getAttribute("tabindex")!=="0")r.setAttribute("tabindex","0");
      if(r.getAttribute("role")!=="region")r.setAttribute("role","region");
      if(r.getAttribute("aria-label")!==name)r.setAttribute("aria-label",name);
    }else{
      if(r.getAttribute("tabindex")!=="-1")r.setAttribute("tabindex","-1");
      if(r.hasAttribute("role"))r.removeAttribute("role");
      if(r.hasAttribute("aria-label"))r.removeAttribute("aria-label");
    }
    codeEdges(r);
  }
}
try{let cf=0;const raf=typeof requestAnimationFrame==="function"?requestAnimationFrame:(f)=>setTimeout(f,16);
const later=()=>{if(!cf)cf=raf(()=>{cf=0;codeFit();});};
codeFit();addEventListener("resize",later);
if(document.fonts&&document.fonts.ready&&typeof document.fonts.ready.then==="function")document.fonts.ready.then(later);
const m=document.getElementById("doc");
if(m&&typeof MutationObserver==="function")new MutationObserver(later).observe(m,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden","open","data-level","data-uncap","data-tzc","data-lead","class"]});
document.addEventListener("toggle",later,true);}catch(e){}
function codeCopy(btn){
  const box=btn.closest(".codeblock"),code=box&&box.querySelector("code");
  if(!code)return;
  const text=code.textContent,t=btn.querySelector(".cb-copy-t"),live=box.querySelector(".cb-live");
  const say=(ok)=>{
    if(t)t.textContent=ok?"Copied":"Copy failed";
    if(live){live.textContent="";setTimeout(()=>{live.textContent=ok?"Copied":"Copy failed. Select the code and copy it.";},30);}
    clearTimeout(btn._cb);btn._cb=setTimeout(()=>{if(t)t.textContent="Copy";},2200);
  };
  const field=()=>{
    const ta=document.createElement("textarea");ta.value=text;ta.setAttribute("readonly","");ta.setAttribute("aria-hidden","true");
    ta.style.cssText="position:fixed;left:-9999px;top:0;opacity:0";document.body.appendChild(ta);
    let ok=false;try{ta.select();ok=!!document.execCommand("copy");}catch(e){}
    document.body.removeChild(ta);try{btn.focus();}catch(e){}
    say(ok);
  };
  if(typeof navigator!=="undefined"&&navigator.clipboard&&typeof navigator.clipboard.writeText==="function"){
    let p;try{p=navigator.clipboard.writeText(text);}catch(e){field();return;}
    if(p&&typeof p.then==="function")p.then(()=>say(true),field);else say(true);
  }else field();
}
document.addEventListener("click",(e)=>{const b=e.target.closest&&e.target.closest(".cb-copy");if(b)codeCopy(b);});
`;
