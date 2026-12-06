// Wide Mermaid diagrams scroll sideways inside their frame. These classes drive an edge fade and a hint so a reader can see
// there is more: `more-r` while content is hidden on the right, `more-l` while it is hidden on the left.

export const DIAGRAM_SCROLL_CSS = `
.diagram-out{overflow-x:auto;-webkit-overflow-scrolling:touch}
.diagram.more-r .diagram-out{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 36px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 36px),transparent)}
.diagram.more-l .diagram-out{-webkit-mask-image:linear-gradient(to left,#000 calc(100% - 36px),transparent);mask-image:linear-gradient(to left,#000 calc(100% - 36px),transparent)}
.diagram.more-l.more-r .diagram-out{-webkit-mask-image:linear-gradient(to right,transparent,#000 36px,#000 calc(100% - 36px),transparent);mask-image:linear-gradient(to right,transparent,#000 36px,#000 calc(100% - 36px),transparent)}
.diagram-hint{display:none;margin:4px 0 0;color:var(--graphite);font:600 var(--t1)/1.3 var(--sans);letter-spacing:.04em}
.diagram.more-r .diagram-hint{display:block}
@media print{.diagram-out{overflow:visible;-webkit-mask-image:none;mask-image:none}.diagram-out svg{width:100%!important;min-width:0!important;max-width:100%!important}.diagram-hint{display:none!important}}
`;

/** Page script: defines diagramScroll(fig) (sets the classes) and wires it to scroll and resize. */
export const DIAGRAM_SCROLL_JS = `
function diagramScroll(fig){
  const o=fig.querySelector(".diagram-out");if(!o)return;
  const max=o.scrollWidth-o.clientWidth;
  fig.classList.toggle("more-r",max>2&&o.scrollLeft<max-2);
  fig.classList.toggle("more-l",max>2&&o.scrollLeft>2);
}
function wireDiagramScroll(fig){
  if(fig.dataset.sw)return;fig.dataset.sw="1";
  const o=fig.querySelector(".diagram-out");
  o.addEventListener("scroll",()=>diagramScroll(fig),{passive:true});
  new ResizeObserver(()=>diagramScroll(fig)).observe(o);
}
`;
