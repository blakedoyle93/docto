/**
 * The zoom tools of a drawing (a flow or a sequence): minus, the scale (it resets to the start view), plus. They are an overlay at the
 * frame's top right, not a band, and only show while the frame is hovered, focused or touched (flow-view.ts, wireFlows).
 * No instruction text: the drawing says nothing about how to drag or pinch it.
 */
export const FLOW_TOOLS = `<div class="fl-tools" role="group" aria-label="Zoom"><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="reset" aria-label="Reset zoom, now 100%">100%</button><button type="button" data-z="in" aria-label="Zoom in">+</button></div>`;
