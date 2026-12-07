// Forced colours (Windows High Contrast). The browser replaces backgrounds with the system's page colour, so anything
// that says something by its fill alone goes blank: chart bars, the selected lens and level, a record's type chip.
// Here each of those gets a system colour of its own or an outline. (User testing E2 M6 and p8.)
export const FORCED_CSS = `
@media (forced-colors:active){
.chp-bar,.ch-k-main,.tile-bar span,.doc-status i,.chp-pt,.chp-ov,.ch-ov,.ch-flag,.chp-flag,.chp-flag::after,.chp-stem{forced-color-adjust:none;background:CanvasText;color:Canvas}
.chp-pt{border-color:CanvasText}
.chp-cpt,.ch-cmp{forced-color-adjust:none;background:Canvas;border-color:CanvasText}
.chs-0,.chs-1,.chs-2,.chs-3,.chp-area{forced-color-adjust:none}
.chs-0{background-color:CanvasText}.chs-1{background-color:Highlight}.chs-2{background-color:GrayText}.chs-3{background-color:LinkText}
.chp-area-one{background:GrayText}
.chp-seg.up,.ch-seg.up{border-color:Canvas}
.chp-l-s0,.chp-l-s1,.chp-l-s2,.chp-l-s3{stroke:CanvasText}
.ch-kb:hover{outline:1px solid Highlight}
.au-inline button.au-grid-toggle[aria-pressed="true"]{forced-color-adjust:none;background:Highlight;color:HighlightText;border-color:Highlight}
.chp-col.ch-pin{outline:2px solid Highlight;outline-offset:-2px}
.ch-kb[aria-pressed="false"]>.ch-k{opacity:.4}
.tile-bar{outline:1px solid CanvasText}
.lens input:checked+label{forced-color-adjust:none;background:Canvas;color:CanvasText;font-weight:700;outline:2px solid Highlight;outline-offset:-2px}
.lens label{border:1px solid ButtonBorder}
.sec-head>h2::before{color:CanvasText}
.outline a[aria-current]{border-left-color:Highlight}
.rec[data-status="pending"]{border-left-color:CanvasText}
.sec-pend{color:CanvasText}
.sec-pend::before{forced-color-adjust:none;background:CanvasText}
.pend-n{border:1px dashed CanvasText;color:CanvasText}
.depth button[aria-pressed="true"],.doc-depth button[aria-pressed="true"],.btn[aria-pressed="true"],.why-btn[aria-pressed="true"],.asks-f button[aria-pressed="true"]{forced-color-adjust:none;background:Highlight;color:HighlightText;border-color:Highlight}
.chip,.pb-cap,.jump-pop,.nav-note,.src-chip{border:1px solid CanvasText}
.pulls .in::before{forced-color-adjust:none;background:CanvasText;border-color:CanvasText}
.pulls span::before{border-color:CanvasText}
.pb-dot::before{forced-color-adjust:none;background:Canvas;border:1px solid CanvasText;box-sizing:border-box}
.pb-dot.seen::before{background:CanvasText}
.pb-dot.now::before{background:Highlight;border-color:Highlight}
.pb-play::before{forced-color-adjust:none;border-color:transparent;border-left-color:ButtonText}
.pb-play[aria-pressed="true"]::before{border-left-color:ButtonText;border-right-color:ButtonText}
.conf svg circle{stroke:GrayText}.conf svg .ring-v{stroke:Highlight}
.fl-node rect,.fl-node polygon,.sq-part rect,.graph-panel .fl-node rect,.graph-panel .fl-node polygon{fill:Canvas;stroke:CanvasText}
.fl-node text,.sq-part text,.sq-label,.sq-note text,.fl-group text{fill:CanvasText}
.fl-elabel{fill:CanvasText;stroke:Canvas}
.fl-edge,.sq-msg,.fl-svg{color:CanvasText}
.fl-ico{stroke:CanvasText}
.fl-link rect,.fl-link polygon,.sq-link rect{stroke:LinkText}
.fl.play .fl-node.pb-now>rect,.fl.play .fl-node.pb-now>polygon,.sq.play .sq-part.pb-now rect{stroke:Highlight;fill:Canvas;stroke-width:4}
.gp-sw{forced-color-adjust:none;background:Canvas;border-color:CanvasText}
.rec.flash,.rec:target{outline:2px solid Highlight}
.kit-state i{forced-color-adjust:none;border-color:CanvasText}
.kit-s-done i,.kit-s-holds i,.kit-s-met i{background:CanvasText}
.kit-s-blocked i,.kit-s-broken i{background:linear-gradient(135deg,transparent 38%,CanvasText 38%,CanvasText 62%,transparent 62%)}
.kit-state,.kit-v,.doc-sl{color:CanvasText}
}
`;
