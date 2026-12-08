// Paper. The printed doc is the doc: the problem first (the record graph prints only if the reader has opened it),
// every record the reader has on screen opened in full, no controls, the light palette whatever the screen is set to, link addresses written out, page numbers.
// (User testing P2 M9, E2 M8 and m1.)

/**
 * Last in the stylesheet, so it wins on order. `light` is the light palette's declarations (render.ts owns them):
 * print takes them back from the dark theme, however the dark theme was chosen.
 */
export function printCss(light: string): string {
  return `
@page{margin:16mm 14mm 18mm;@bottom-right{content:counter(page) " / " counter(pages);font:500 9pt "Arial Narrow",Arial,sans-serif;color:#444}}
@media print{
:root:root,:root:root[data-theme]{${light};--paper:#fff;--shadow:none}
html,body{background:#fff!important}
body{font-size:11pt}
.bar{display:none!important}
.bar .tools,.view,.why-back,.doc-meta button,.sec-more,.fold>summary,.rec-foot,.ask-rec,.q-acts,.q-act,.graph-panel:not([open]),.graph-panel>summary::after,.gp-tools,.slugline .rl,.skip,.toast,.say,.tr-open,.hop-link::after{display:none!important}
.fold::details-content{content-visibility:visible!important;display:block!important;height:auto!important}
.fold>.fold-body{display:block!important}
.rec>summary::after{display:none!important}
.rec>summary{cursor:default;padding-right:0!important}
.hops-alt:not([open]),.ch-data:not([open]),.conns:not([open]){display:none!important}
.hops-alt>summary,.conns>summary{list-style:none;pointer-events:none}
*{position-try:none}
.sec-head,.doc-section>.sec-head{position:static!important;break-after:avoid}
h1,h2,h3,summary{break-after:avoid}
.rec:not(:has(.rec)),.rec>summary,.tr,.why-i,figure,table,tr,.opt-card,.hs,.imp-tile,blockquote,li{break-inside:avoid}
.rec>summary+.rbody>.body>p:first-child{break-before:avoid}
.rbody .body,.body,.tr-t{max-height:none!important;-webkit-line-clamp:none!important;line-clamp:none!important;overflow:visible!important;display:block}
.chip,.dstate,.src-chip,.conf,.tr-k,.sec-head>h2::before{print-color-adjust:exact;-webkit-print-color-adjust:exact}
.dstate-pending{border:1px dashed currentColor}
.outline,.crumb{display:none!important}
.rec>.rbody{display:block!important;max-width:none!important}
.rbody>.body{max-width:none}
.rail{margin-top:var(--s2);padding-left:var(--s3);border-left:2px solid var(--hair);break-inside:avoid}
.rec[data-status="pending"]{print-color-adjust:exact;-webkit-print-color-adjust:exact}
.kit-state i{print-color-adjust:exact;-webkit-print-color-adjust:exact}
.kit,.doc-sl{break-inside:avoid}
.sl-t{color:#000}
.chart,.chart *,.fig *,.tl *{print-color-adjust:exact;-webkit-print-color-adjust:exact}
.ch-data tbody th,.ch-data thead th:first-child{white-space:nowrap}
#doc a[href^="http"]::after,.trail-sec a[href^="http"]::after,.why-sec a[href^="http"]::after{content:" (" attr(href) ")";font:500 .82em/1.3 var(--sans);color:var(--graphite);word-break:break-all;overflow-wrap:anywhere;text-decoration:none}
#doc a[href^="http"],.trail-sec a[href^="http"]{color:var(--ink);text-decoration:underline}
a.src-chip,a.ref-ticket{display:inline-block!important;max-width:100%;height:auto;border-radius:6px;white-space:normal}
a.src-chip>*,a.ref-ticket>*{display:inline;vertical-align:baseline;margin-right:6px;white-space:normal;overflow:visible;max-width:none}
a.src-chip>svg{display:none}
a.src-chip::after,a.ref-ticket::after{display:block;position:static!important;inset:auto!important}
.src-l{overflow:visible!important;text-overflow:clip!important;white-space:normal!important}
}
`;
}

/**
 * Page script. Before printing, every record the reader has on the page is opened, so nothing prints as a title with
 * a "+"; afterwards the ones this opened are closed again. Needs `main`.
 */
export const PRINT_SCRIPT = `
let printOpened=null,printEv=[];
// A closed sources group is paper too: the page opens each for the print and puts the reader's own choice back.
function printEvidence(){if(typeof evSync==="function")main.querySelectorAll(".rec").forEach(evSync);}
function printOn(){
  if(printOpened)return;
  printOpened=[];printEv=[];
  main.querySelectorAll('.ev-chip[aria-expanded="false"]').forEach(c=>{const r=c.closest(".rec");if(!r||r.closest("[hidden]"))return;printEv.push([r,r.getAttribute("data-evo")]);r.setAttribute("data-evo","1");});
  if(printEv.length)printEvidence();
  // Every fold is paper too (the stylesheet opens them as well, for a page printed with no script), then every record.
  main.querySelectorAll("details.fold,details.rec").forEach(d=>{
    if(d.open||d.closest("[hidden]"))return;
    d.open=true;printOpened.push(d);
  });
}
function printOff(){
  if(!printOpened)return;
  printOpened.forEach(d=>{d.open=false;});
  printOpened=null;
  if(printEv.length){printEv.forEach(([r,v])=>{if(v===null)r.removeAttribute("data-evo");else r.setAttribute("data-evo",v);});printEv=[];printEvidence();}
}
addEventListener("beforeprint",printOn);addEventListener("afterprint",printOff);
try{const pm=matchMedia("print");if(pm&&pm.addEventListener)pm.addEventListener("change",e=>{if(e.matches)printOn();else printOff();});}catch(e){}
`;
