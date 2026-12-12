// Stale-tests lane st-browser: a local stand-in for one gap in tests/fake-dom.ts, which lane st-unit owns.
// fake-dom reads "#trail:not(.trail-bare)" as the id "trail:not" and throws "unsupported selector". The page script's
// outline (spyRun) asks for exactly that, the throw is swallowed by the page's own try around navApply, and the rest of
// wirePage (flows, playback, comments) never runs. Importing this file rewrites "#id:not(" to '[id="id"]:not(' before
// fake-dom parses it. Once fake-dom parses it itself this file does nothing and can go.
import { El } from "./fake-dom.js";

const fix = (sel: string): string => sel.replace(/#([\w-]+):not\(/g, '[id="$1"]:not(');
const proto = El.prototype as unknown as Record<string, unknown> & { __notShim?: boolean };
if (!proto.__notShim) {
  proto.__notShim = true;
  for (const k of ["matches", "querySelectorAll", "closest"]) {
    const was = proto[k] as (this: El, sel: string) => unknown;
    proto[k] = function (this: El, sel: string) { return was.call(this, fix(sel)); };
  }
}
