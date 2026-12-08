// A chart's csv as a grid, on the author's page. It sits inside the record's Edit box: "Edit as grid" swaps the
// textarea for a table of inputs, and every edit is written back to the textarea as csv. Save is the same Save as
// ever, so the change goes through the same `set csv` path as typing it: a dry-run diff first, then Apply; an approved
// chart goes back to pending (the grid has no "Keep approved"), and nothing here can approve anything.
// The code runs inside the author page's script (see authorScript); it uses auEl and auSay there.

/** The most rows a chart holds (parse.ts), so Add row stops there instead of failing at the server. */
const GRID_MAX_ROWS = 50;

export const GRID_CSS = `
.au-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;min-width:0}
.au-grid-wrap{position:relative;min-width:0;overflow-x:auto;border:1px solid var(--hair)}
.au-grid table{border-collapse:collapse;width:100%}
.au-grid th{padding:6px 8px;text-align:left;font:700 var(--t1)/1.3 var(--sans);color:var(--graphite);white-space:nowrap}
.au-grid td{padding:2px;border-top:1px solid var(--hair)}
.au-grid td:last-child{width:1%;white-space:nowrap}
.au-grid input{width:100%;min-width:84px;min-height:44px;box-sizing:border-box;padding:6px 8px;border:1px solid transparent;border-radius:var(--r);background:var(--paper);color:var(--ink);font:400 var(--t1)/1.4 ui-monospace,Menlo,monospace;font-variant-numeric:tabular-nums}
.au-grid input:hover{border-color:var(--hair)}
.au-grid input:focus-visible{border-color:var(--ink)}
.au-inline button.au-grid-toggle{justify-self:start}
.au-inline button.au-grid-toggle[aria-pressed="true"]{background:var(--ink);color:var(--paper)}
.au-inline[data-grid] .au-keep{display:none}
.au-grid-note{margin:0;color:var(--graphite);font:400 var(--t1)/1.4 var(--sans)}
@media print{.au-grid,.au-grid-toggle{display:none!important}}
`;

export function gridScript(): string {
  return `
// ---- Chart data grid.
const AU_GRID_MAX=${GRID_MAX_ROWS};
// One csv line, read as the server reads it: "double quoted" cells hold commas, "" is a quote, cells are trimmed.
function auCsvSplit(line){
  const out=[];let cur="",q=false;
  for(let i=0;i<line.length;i++){
    const ch=line[i];
    if(q){if(ch==='"'&&line[i+1]==='"'){cur+='"';i++;}else if(ch==='"')q=false;else cur+=ch;}
    else if(ch==='"')q=true;
    else if(ch===","){out.push(cur.trim());cur="";}
    else cur+=ch;
  }
  out.push(cur.trim());
  return out;
}
const auCsvCell=(v)=>/[",]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;
function auGridInit(box,ta){
  const toggle=auEl("button",{type:"button",class:"au-do au-grid-toggle","aria-pressed":"false",text:"Edit as grid"});
  const note=auEl("p",{class:"au-grid-note"});note.hidden=true;
  const grid=auEl("div",{class:"au-grid",role:"group","aria-label":"Chart data, one row a line"});grid.hidden=true;
  const thead=auEl("thead"),tbody=auEl("tbody"),table=auEl("table"),wrap=auEl("div",{class:"au-grid-wrap"});
  table.append(thead,tbody);wrap.append(table);
  const add=auEl("button",{type:"button",class:"au-do au-grid-add",text:"Add row"});
  const hint=auEl("p",{class:"au-grid-note",text:"Paste rows from a spreadsheet or a csv into any cell. To paste the whole csv, use Edit as text. Column names are changed with Set a field."});
  grid.append(wrap,auEl("div",{class:"au-row"},add),hint);
  box.insertBefore(toggle,ta);ta.after(note);note.after(grid);
  let head=[];
  const say=(t)=>{note.textContent=t;note.hidden=!t;if(t&&typeof auSay==="function")auSay(t);};
  const rowsOf=()=>[...tbody.children].map(tr=>[...tr.querySelectorAll("input")].map(i=>i.value));
  // Every change is written back as csv, and any preview made before it is dropped, so Apply writes only what was shown.
  const sync=()=>{
    ta.value=[head.map(auCsvCell).join(","),...rowsOf().map(r=>r.map(auCsvCell).join(","))].join("\\n");
    add.disabled=tbody.children.length>=AU_GRID_MAX;
    if(typeof box.auChanged==="function")box.auChanged();
  };
  // Each control is named by its column and row.
  const relabel=()=>[...tbody.children].forEach((tr,i)=>{
    [...tr.querySelectorAll("input")].forEach((inp,c)=>inp.setAttribute("aria-label",head[c]+", row "+(i+1)));
    const b=tr.querySelector("button");if(b)b.setAttribute("aria-label","Remove row "+(i+1));
  });
  const mkRow=(vals)=>{
    const tr=auEl("tr");
    head.forEach((_h,c)=>{const inp=auEl("input",{type:"text",autocomplete:"off",spellcheck:"false","data-c":String(c)});inp.value=vals[c]||"";const td=auEl("td");td.append(inp);tr.append(td);});
    const td=auEl("td");td.append(auEl("button",{type:"button",class:"au-do au-grid-del",text:"Remove"}));tr.append(td);
    return tr;
  };
  const cellAt=(r,c)=>{const tr=tbody.children[r];return tr?tr.querySelectorAll("input")[c]:null;};
  const where=(inp)=>{const tr=inp.closest("tr");return {r:[...tbody.children].indexOf(tr),c:Number(inp.getAttribute("data-c"))};};
  const addRow=(focus)=>{
    if(tbody.children.length>=AU_GRID_MAX){say("A chart holds "+AU_GRID_MAX+" rows.");return null;}
    const tr=mkRow([]);tbody.append(tr);relabel();sync();
    if(focus){const f=tr.querySelector("input");if(f)f.focus();}
    return tr;
  };
  const why=box.querySelector(".au-why"),whyWas=why?why.textContent:"";
  toggle.addEventListener("click",()=>{
    const on=toggle.getAttribute("aria-pressed")!=="true";
    if(!on){
      grid.hidden=true;ta.hidden=false;box.removeAttribute("data-grid");toggle.setAttribute("aria-pressed","false");
      if(why)why.textContent=whyWas;say("");ta.focus();return;
    }
    const rows=ta.value.split(/\\r?\\n/).map(l=>l.trim()).filter(Boolean).map(auCsvSplit);
    if(!rows.length){say("The csv is empty: write the header row first, as text.");return;}
    const bad=rows.findIndex((r,i)=>i>0&&r.length>rows[0].length);
    if(bad>0){say("Row "+bad+" has more values than the header. Fix it as text first.");return;}
    head=rows[0];
    thead.replaceChildren();
    const hr=auEl("tr");head.forEach(h=>{const th=auEl("th",{scope:"col",text:h});hr.append(th);});hr.append(auEl("th",{scope:"col"},auEl("span",{class:"vh",text:"Remove"})));thead.append(hr);
    tbody.replaceChildren(...rows.slice(1).map(r=>mkRow(r)));
    relabel();add.disabled=tbody.children.length>=AU_GRID_MAX;
    ta.hidden=true;grid.hidden=false;box.setAttribute("data-grid","");toggle.setAttribute("aria-pressed","true");
    // Saving from the grid always puts an approved chart back in review: there is no Keep approved here.
    if(why&&whyWas.indexOf("Keep approved")>=0)why.textContent="This record is approved. Saving a change puts it back to Needs your review.";
    say("");
    const first=tbody.querySelector("input");(first||add).focus();
  });
  add.addEventListener("click",()=>{addRow(true);});
  tbody.addEventListener("input",()=>{sync();});
  tbody.addEventListener("click",(e)=>{
    const b=e.target.closest&&e.target.closest("button.au-grid-del");if(!b)return;
    const tr=b.closest("tr"),at=[...tbody.children].indexOf(tr);
    tr.remove();relabel();sync();
    const next=cellAt(Math.min(at,tbody.children.length-1),0);(next||add).focus();
    say("Removed row "+(at+1));
  });
  // Enter and the arrows move down and up a column, like a sheet; Enter on the last row adds one. Esc and Ctrl or Cmd+Enter are the editor's own.
  tbody.addEventListener("keydown",(e)=>{
    const inp=e.target;if(!inp||inp.tagName!=="INPUT")return;
    const k=e.key;
    if(k==="Escape"){e.preventDefault();if(typeof box.auClose==="function")box.auClose();return;}
    if(k==="Enter"&&(e.metaKey||e.ctrlKey)){e.preventDefault();const s=box.querySelector("button.au-go");if(s)s.click();return;}
    if(e.altKey||e.metaKey||e.ctrlKey)return;
    const up=k==="ArrowUp"||(k==="Enter"&&e.shiftKey),down=k==="ArrowDown"||(k==="Enter"&&!e.shiftKey);
    if(!up&&!down)return;
    e.preventDefault();
    const w=where(inp),to=w.r+(down?1:-1);
    if(to<0)return;
    if(to>=tbody.children.length){if(k==="Enter")addRow(false);else return;}
    // The cell is selected as the focus lands, so typing replaces what was there, as in a sheet.
    const t=cellAt(to,w.c);if(t){t.focus();if(typeof t.select==="function")t.select();}
  });
  // Rows pasted from a sheet (tabs) or a csv (commas) fill the grid from the cell they land in. One value is an ordinary paste.
  // A paste too wide for the chart, or past 50 rows, changes nothing and says why.
  tbody.addEventListener("paste",(e)=>{
    const inp=e.target;if(!inp||inp.tagName!=="INPUT")return;
    const text=e.clipboardData&&typeof e.clipboardData.getData==="function"?e.clipboardData.getData("text/plain"):"";
    if(!/[\\t\\n\\r]/.test(text))return;
    e.preventDefault();
    const lines=text.replace(/\\r\\n?/g,"\\n").split("\\n");
    while(lines.length&&lines[lines.length-1]==="")lines.pop();
    const tabs=text.indexOf("\\t")>=0;
    let rows=lines.map(l=>tabs?l.split("\\t").map(x=>x.trim()):auCsvSplit(l.trim()));
    if(rows.length&&rows[0].length===head.length&&rows[0].every((x,i)=>x===head[i]))rows=rows.slice(1);
    if(!rows.length)return;
    const w=where(inp),width=Math.max(...rows.map(r=>r.length));
    if(w.c+width>head.length){say("That paste is "+width+" columns wide from column "+(w.c+1)+", and this chart has "+head.length+". Nothing was changed.");return;}
    if(w.r+rows.length>AU_GRID_MAX){say("That paste would make "+(w.r+rows.length)+" rows, and a chart holds "+AU_GRID_MAX+". Nothing was changed.");return;}
    while(tbody.children.length<w.r+rows.length)tbody.append(mkRow([]));
    rows.forEach((r,i)=>r.forEach((v,j)=>{const t=cellAt(w.r+i,w.c+j);if(t)t.value=v;}));
    relabel();sync();
    say("Pasted "+rows.length+(rows.length===1?" row":" rows"));
  });
}
`;
}
