/**
 * localStorage read for the viewer, shared by the page script and the author script. Plain JS.
 * Keys are loupe-*. Before the rename they were supdoc-*: when the new key is missing, the old one is read once,
 * copied to the new name and removed, so a reader keeps their depth choices and remembered name.
 */
export const STORE_JS = `
function lsGet(k){
  try{
    let v=localStorage.getItem(k);
    if(v===null&&k.indexOf("loupe-")===0){
      const old="supdoc-"+k.slice(6);
      v=localStorage.getItem(old);
      if(v!==null){try{localStorage.setItem(k,v);localStorage.removeItem(old);}catch(e){}}
    }
    return v;
  }catch(e){return null;}
}
`;
