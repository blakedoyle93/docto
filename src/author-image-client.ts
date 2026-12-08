// Paste or drop an image on the author's page: a small form (a preview, alt text that is required, an optional caption)
// in the section, then POST /author/image. The page sends the picture's bytes and nothing else about the file: not its
// name, not its path. The server names it, checks it and writes it (src/author-image.ts). Runs inside authorScript.
import { IMAGE_MAX_BYTES } from "./author-image.js";
import { AUTHOR_HEADER } from "./brand.js";

export const IMAGE_CSS = `
.au-imgform .au-prev{display:block;max-width:100%;max-height:160px;object-fit:contain;justify-self:start;border:1px solid var(--hair)}
.au-imgform input[type=text]{width:100%}
.doc-section.au-dropsec{outline:2px dashed var(--brand-pink);outline-offset:4px}
@media print{.au-imgform{display:none!important}}
`;

export function imageScript(): string {
  return `
// ---- Image paste and drop.
const AU_IMG_MAX=${IMAGE_MAX_BYTES};
function auPostImage(file,q){
  const run=()=>fetch("/author/image?"+new URLSearchParams(Object.assign({base:AU_BASE},q)),{method:"POST",headers:{"content-type":"application/octet-stream","${AUTHOR_HEADER}":AU_TOKEN},body:file}).then(async(r)=>{
    let j;try{j=await r.json();}catch(e){j={ok:false,errors:["Unexpected reply ("+r.status+")"]};}
    j.status=r.status;if(!r.ok&&!j.errors)j.errors=[j.error||("Request failed ("+r.status+")")];
    if(j.ok&&typeof j.base==="string")auSetBase(j.base);
    return j;
  },(e)=>({ok:false,status:0,errors:["Could not reach the server: "+e.message]}));
  const p=auQ.then(run,run);
  auQ=p.catch(()=>{});
  return p;
}
function auImgForm(file,sec,after){
  const small=file.size>AU_IMG_MAX;
  if(small){auDragMsg("That image is "+(file.size/1048576).toFixed(1)+" MB, the limit is "+(AU_IMG_MAX/1048576)+" MB.");return;}
  const alt=auField("Describe the image (required)","text","What the image shows, for someone who cannot see it");
  alt.i.setAttribute("data-au","img-alt");alt.i.maxLength=400;
  const cap=auField("Caption (optional)","text","");
  cap.i.setAttribute("data-au","img-cap");cap.i.maxLength=400;
  const prev=auEl("img",{class:"au-prev",alt:""});
  if(/^image\\/(png|jpeg|gif|webp)$/.test(file.type)){const fr=new FileReader();fr.onload=()=>{if(typeof fr.result==="string")prev.src=fr.result;};fr.readAsDataURL(file);}
  const result=auEl("div",{"aria-live":"polite"});
  const add=auEl("button",{type:"button",class:"au-do au-go",text:"Add figure"}),no=auEl("button",{type:"button",class:"au-do",text:"Cancel"});
  add.disabled=true;
  const panel=auEl("div",{class:"au-panel au-imgform","data-au":"img",role:"group","aria-label":"Add this image to "+auSecTitle(sec)},prev,alt.wrap,cap.wrap,auEl("div",{class:"au-row"},add,no),result);
  let busy=false;
  alt.i.addEventListener("input",()=>{add.disabled=busy||!alt.i.value.trim();});
  const go=async()=>{
    if(busy||!alt.i.value.trim())return;
    busy=true;add.disabled=true;
    result.replaceChildren(auEl("p",{class:"au-note",text:"Adding..."}));
    const q={section:sec.dataset.section,alt:alt.i.value.trim()};
    if(cap.i.value.trim())q.caption=cap.i.value.trim();
    if(after)q.after=after;
    const j=await auPostImage(file,q);
    busy=false;
    if(j.ok){
      await auDone(j,{say:"Added "+j.id+". It needs your review."+((j.notes||[]).length?" "+j.notes.join(" "):""),focus:j.id,close:()=>panel.remove()});
      return;
    }
    add.disabled=!alt.i.value.trim();
    const ul=auEl("ul");for(const e of j.errors||[])ul.append(auEl("li",{text:e}));
    const box=auEl("div",{class:"au-err",role:"alert"},ul);
    if(j.status===409)auStale(box);
    result.replaceChildren(box);
  };
  add.addEventListener("click",go);
  no.addEventListener("click",()=>panel.remove());
  panel.addEventListener("keydown",(e)=>{
    if(e.key==="Escape"){e.preventDefault();panel.remove();}
    else if(e.key==="Enter"&&e.target===alt.i){e.preventDefault();go();}
  });
  const row=sec.querySelector(":scope > .au-addrow");
  sec.insertBefore(panel,row||null);
  if(panel.scrollIntoView)panel.scrollIntoView({block:"nearest"});
  alt.i.focus();
}
function auImgFiles(dt){
  const out=[],fs=dt&&dt.files?dt.files:[];
  for(let i=0;i<fs.length;i++)out.push(fs[i]);
  return out;
}
function auImgSection(el){
  const s=el&&el.closest?el.closest(".doc-section[data-section]"):null;
  if(s)return s;
  const bar=document.querySelector(".bar"),top=(bar?bar.getBoundingClientRect().bottom:0)+1;
  return auSecs().find(x=>x.getBoundingClientRect().bottom>top)||null;
}
function auImgTake(files,from){
  if(!files.length)return;
  const sec=auImgSection(from);
  if(!sec){auDragMsg("Click into a section first, then paste. Or drop the image on a section.");return;}
  const rec=from&&from.closest?from.closest(".rec"):null;
  const top=rec&&!(rec.parentElement&&rec.parentElement.closest(".rec"))&&rec.closest(".doc-section")===sec?rec.dataset.recordId:"";
  const old=sec.querySelector(":scope > .au-imgform");if(old)old.remove();
  auImgForm(files[0],sec,top);
  if(files.length>1)auSay("One image at a time: the first was taken.");
}
let auImgWired=false;
function auImgWire(){
  if(auImgWired)return;
  auImgWired=true;
  document.addEventListener("paste",(e)=>{
    if(e.defaultPrevented||!e.clipboardData||auTyping(e.target))return;
    const f=auImgFiles(e.clipboardData);
    if(!f.length)return;
    e.preventDefault();
    auImgTake(f,e.target&&e.target.nodeType===1?e.target:document.activeElement);
  });
  const files=(e)=>!!(e.dataTransfer&&e.dataTransfer.types&&[...e.dataTransfer.types].indexOf("Files")>=0);
  const clear=()=>document.querySelectorAll(".au-dropsec").forEach(x=>x.classList.remove("au-dropsec"));
  document.addEventListener("dragover",(e)=>{
    if(!files(e))return;
    e.preventDefault();
    if(e.dataTransfer)e.dataTransfer.dropEffect="copy";
    const s=e.target&&e.target.closest?e.target.closest(".doc-section[data-section]"):null;
    clear();if(s)s.classList.add("au-dropsec");
  });
  document.addEventListener("dragleave",(e)=>{if(!e.relatedTarget)clear();});
  document.addEventListener("drop",(e)=>{
    if(!files(e))return;
    e.preventDefault();clear();
    const t=e.target&&e.target.nodeType===1?e.target:null;
    if(!t||!t.closest(".doc-section[data-section]")){auDragMsg("Drop the image on a section.");return;}
    auImgTake(auImgFiles(e.dataTransfer),t);
  });
}
`;
}
