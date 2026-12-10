// The library's search. One implementation, written as plain JS: the build runs it to make the index, the page runs
// the same text to answer a query, and the tests call it directly. No DOM in here.
//
// The index is built once, at build time, and carried in the page as JSON:
//   n      how many docs
//   pd pk pa pt   one entry per passage: its doc, its kind (0 title, 1 decision, 2 claim, 3 other), where it is in
//                 the doc ("r=<record>", "s=<section>" or ""), and its text (what a snippet is cut from)
//   terms  every word in every passage, sorted, once
//   posts  for each term, the passages that hold it, each as the gap from the one before
// A query word matches every term it begins: the terms are sorted, so those are one run found by bisection, and the
// answer is read from their passages. No passage text is scanned to find a match.

export const LIB_JS = `
const LIB_W=[8,4,2,1];
const LIB_WORD=/[\\p{L}\\p{N}\\p{M}]+/gu;
function libFold(s){return String(s).toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g,"");}
// The words of a text as they are indexed and asked for: lowercase, accents off, at most 40 characters each.
function libTokens(s,max){
  const out=[];
  for(const m of String(s).matchAll(LIB_WORD)){
    const f=libFold(m[0]).slice(0,40);
    if(f)out.push(f);
    if(max&&out.length>=max)break;
  }
  return out;
}
function libLo(terms,t){let lo=0,hi=terms.length;while(lo<hi){const m=(lo+hi)>>1;if(terms[m]<t)lo=m+1;else hi=m;}return lo;}
// Docs that hold every word of the query (each as the start of a word), best first: [{d,score,p,m}], p the passage that
// matched best, m how many other passages of the doc hold every word too. null when the query has no word in it.
function libSearch(ix,q){
  const toks=libTokens(q,8);
  if(!toks.length)return null;
  const n=ix.n;
  // For each passage, how many of the query's words it holds (each word counted once).
  const held=new Uint8Array(ix.pd.length);
  let score=null,bestW=null,bestP=null;
  for(let k=0;k<toks.length;k++){
    const t=toks[k];
    const w=new Float64Array(n),bp=new Int32Array(n).fill(-1);
    for(let i=libLo(ix.terms,t);i<ix.terms.length&&ix.terms[i].indexOf(t)===0;i++){
      const whole=ix.terms[i]===t?1.5:1;
      let p=0;
      for(const gap of ix.posts[i]){
        p+=gap;
        if(held[p]===k)held[p]=k+1;
        const d=ix.pd[p],s=LIB_W[ix.pk[p]]*whole;
        if(s>w[d]){w[d]=s;bp[d]=p;}
      }
    }
    if(!score){score=w;bestW=w.slice();bestP=bp;continue;}
    for(let d=0;d<n;d++){
      if(!score[d]||!w[d]){score[d]=0;continue;}
      score[d]+=w[d];
      if(w[d]>bestW[d]){bestW[d]=w[d];bestP[d]=bp[d];}
    }
  }
  const all=new Int32Array(n);
  for(let p=0;p<held.length;p++)if(held[p]===toks.length)all[ix.pd[p]]++;
  const out=[];
  for(let d=0;d<n;d++)if(score[d]>0)out.push({d:d,score:score[d],p:bestP[d],m:Math.max(0,all[d]-(held[bestP[d]]===toks.length?1:0))});
  out.sort((a,b)=>b.score-a.score||a.d-b.d);
  return out;
}
// A passage cut to about max characters around its first match, as [text, marked] parts for the page to write as text.
function libSnippet(text,q,max){
  text=String(text);max=max||160;
  const toks=libTokens(q,8),hits=[];
  if(toks.length)for(const m of text.matchAll(LIB_WORD)){
    const f=libFold(m[0]);
    const t=toks.find(x=>f.indexOf(x)===0);
    // The letters typed are marked; where folding changed the word's length (an accent) the whole word is.
    if(t)hits.push([m.index,m.index+(f.length===m[0].length?t.length:m[0].length)]);
    if(hits.length>=40)break;
  }
  const low=(i)=>{const c=text.charCodeAt(i);return c>=0xdc00&&c<=0xdfff;};
  let start=hits.length?Math.max(0,hits[0][0]-Math.floor(max/4)):0;
  if(start>0&&low(start))start++;
  let end=Math.min(text.length,start+max);
  if(end<text.length&&low(end))end--;
  const parts=[];
  let at=start;
  if(start>0)parts.push(["\\u2026",false]);
  for(const h of hits){
    if(h[0]<at||h[1]>end)continue;
    if(h[0]>at)parts.push([text.slice(at,h[0]),false]);
    parts.push([text.slice(h[0],h[1]),true]);
    at=h[1];
  }
  if(at<end)parts.push([text.slice(at,end),false]);
  if(end<text.length)parts.push(["\\u2026",false]);
  return parts;
}
`;

export interface Passage {
  /** 0 title, 1 decision, 2 claim, 3 other: the order a match is ranked in. */
  kind: 0 | 1 | 2 | 3;
  /** Where the passage is in its doc, as the page's address says it: "r=<record id>", "s=<section id>" or "". */
  at: string;
  text: string;
  /** Set when the record it comes from is not approved. */
  review?: "pending" | "draft";
}

export interface SearchIndex {
  n: number;
  pd: number[];
  pk: number[];
  pa: string[];
  pt: string[];
  /** Passages from a record that is not approved, by passage number: 1 pending, 2 draft. A snippet says so. */
  pn: Record<number, 1 | 2>;
  terms: string[];
  posts: number[][];
  /** Docs whose text went over the budget: their later passages are cut and not searched. */
  cut: number;
  /** Characters of each doc that are searched, when any doc was cut. */
  perDoc: number;
}

/** m: other passages of the doc that hold every word of the query, for "and N more in this doc". */
export interface SearchHit { d: number; score: number; p: number; m: number }

const fns = new Function(`${LIB_JS}\nreturn {libTokens,libSearch,libSnippet};`)() as {
  libTokens: (s: string, max?: number) => string[];
  libSearch: (ix: SearchIndex, q: string) => SearchHit[] | null;
  libSnippet: (text: string, q: string, max?: number) => [string, boolean][];
};
export const { libTokens, libSearch, libSnippet } = fns;

/** Characters of passage text the whole index may hold, and the least any one doc gets however many docs there are. */
export const INDEX_TEXT_BUDGET = 4_000_000;
export const INDEX_DOC_FLOOR = 3_000;

/** The most text one doc may put in the index: the budget shared out, never under the floor. */
export const perDocBudget = (docs: number): number => Math.max(INDEX_DOC_FLOOR, Math.floor(INDEX_TEXT_BUDGET / Math.max(1, docs)));

/**
 * The index for these docs, each a list of passages in the order they matter (a doc over its budget loses the end of
 * the list, never the start). The text a passage keeps is exactly the text that is searched, so every hit has a snippet.
 */
export function buildSearchIndex(docs: Passage[][], opts: { perDoc?: number } = {}): SearchIndex {
  const perDoc = opts.perDoc ?? perDocBudget(docs.length);
  const ix: SearchIndex = { n: docs.length, pd: [], pk: [], pa: [], pt: [], pn: {}, terms: [], posts: [], cut: 0, perDoc };
  const where = new Map<string, number[]>();
  docs.forEach((passages, d) => {
    let left = perDoc;
    let cut = false;
    for (const p of passages) {
      if (left <= 0) { cut = true; break; }
      let text = p.text;
      if (text.length > left) {
        // Cut at a space when there is one, and never inside a pair of surrogates.
        let end = left;
        const c = text.charCodeAt(end);
        if (c >= 0xdc00 && c <= 0xdfff) end--;
        const sp = text.lastIndexOf(" ", end);
        text = text.slice(0, sp > end / 2 ? sp : end);
        cut = true;
      }
      if (text === "") continue;
      left -= text.length;
      const id = ix.pt.length;
      ix.pd.push(d); ix.pk.push(p.kind); ix.pa.push(p.at); ix.pt.push(text);
      if (p.review) ix.pn[id] = p.review === "draft" ? 2 : 1;
      for (const t of new Set(libTokens(text))) {
        const list = where.get(t);
        if (list) list.push(id); else where.set(t, [id]);
      }
    }
    if (cut) ix.cut++;
  });
  // Plain code-unit order: the page finds a prefix with < on the same strings.
  ix.terms = [...where.keys()].sort();
  ix.posts = ix.terms.map((t) => {
    const ids = where.get(t) as number[];
    return ids.map((id, i) => (i === 0 ? id : id - (ids[i - 1] as number)));
  });
  return ix;
}
