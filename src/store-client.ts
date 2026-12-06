/** localStorage read for the viewer, shared by the page script and the author script. Plain JS. Keys are loupe-*. */
export const STORE_JS = `
function lsGet(k){
  try{return localStorage.getItem(k);}catch(e){return null;}
}
`;
