// HTML and CSS for the intake records: problem (quote card), impact (stat tile), options (table), figure (image).
// Everything an author typed is escaped here: these bodies are never run through markdown.
import { type DocRecord, type ProblemSource } from "./records.js";
import { shortDate } from "./decisions.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export const PROBLEM_SOURCE_LABELS: Record<ProblemSource, string> = { slack: "Slack", email: "Email", meeting: "Meeting", ticket: "Ticket", call: "Call", other: "Source" };

/** Host and the start of the path: enough to recognise a link without printing all of it. */
function linkLabel(url: string): string {
  try {
    const u = new URL(url);
    const text = `${u.hostname.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname}`;
    return text.length > 40 ? `${text.slice(0, 39)}…` : text;
  } catch {
    return "";
  }
}

/** The customer's words as a quote card: source chip, who and when, then the follow-up questions still open. */
export function problemHtml(r: DocRecord): string {
  const p = r.problem;
  if (!p) return "";
  const paras = p.quote.split(/\n{2,}/).map((t) => `<p>${esc(t).replace(/\n/g, "<br>")}</p>`).join("");
  const kind = `<span class="src-k">${PROBLEM_SOURCE_LABELS[p.source]}</span>`;
  const chip = p.url
    ? `<a class="src-chip pq-src" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${kind}<span class="src-l">${esc(linkLabel(p.url))}</span></a>`
    : `<span class="src-chip pq-src">${kind}</span>`;
  const who = p.from ? `<b>${esc(p.from)}</b>` : "";
  const when = p.date ? `<time datetime="${p.date}">${shortDate(p.date, true)}</time>` : "";
  const open = p.questions.filter((q) => !q.done).length;
  const ask = p.questions.length
    ? `<div class="pq-ask"><p class="pq-ask-h">Follow-up questions <span class="pq-n">${open ? `${open} open` : "all answered"}</span></p><ul>` +
      p.questions.map((q) => `<li class="pq-q${q.done ? " pq-done" : ""}"><span class="pq-box" aria-hidden="true"></span><span class="vh">${q.done ? "Answered" : "Open"}: </span>${esc(q.text)}</li>`).join("") +
      `</ul></div>`
    : "";
  return `<div class="pq"><p class="pq-k">The customer’s words</p><blockquote>${paras}</blockquote><p class="pq-foot">${who}${when}${chip}</p>${ask}</div>`;
}

export const INTAKE_CSS = `
.pq{position:relative;padding:16px 20px 16px 23px;border:1px solid var(--hair);border-radius:var(--r);background:var(--amber-soft)}
.pq::before{content:"";position:absolute;left:-1px;top:-1px;bottom:-1px;width:4px;background:var(--amber);border-radius:var(--r) 0 0 var(--r)}
.pq-k{margin:0 0 8px;color:var(--amber);font:700 var(--t1)/1.2 var(--sans);letter-spacing:.08em;text-transform:uppercase}
.pq blockquote{margin:0;font:italic 400 var(--t4)/1.42 var(--serif);text-wrap:pretty}
.pq blockquote p{margin:0}.pq blockquote p+p{margin-top:.55em}
.rbody .pq-foot{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;margin:14px 0 0;color:var(--graphite);font:500 var(--t2)/1.3 var(--sans)}
.pq-foot b{color:var(--ink);font-weight:700}
.pq-src{background:var(--paper)}
.pq-ask{margin-top:14px;padding-top:12px;border-top:1px dashed var(--hair)}
.rbody .pq-ask-h{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;margin:0 0 6px;font:700 var(--t1)/1.2 var(--sans);letter-spacing:.08em;text-transform:uppercase;color:var(--graphite)}
.pq-n{color:var(--amber)}
.pq-q{display:grid;grid-template-columns:18px minmax(0,1fr);gap:10px;align-items:start;padding:5px 0;font:500 var(--t2)/1.4 var(--sans)}
.pq-box{width:16px;height:16px;margin-top:2px;border:1.5px solid var(--ink);border-radius:var(--r);background:var(--paper)}
.pq-done{color:var(--graphite);text-decoration:line-through}
.pq-done .pq-box{border-color:var(--graphite);background:var(--graphite) linear-gradient(135deg,transparent 0 100%);position:relative}
.pq-done .pq-box::after{content:"";position:absolute;left:4px;top:1px;width:4px;height:8px;border:solid var(--paper);border-width:0 2px 2px 0;transform:rotate(45deg)}
@media (max-width:699px){.pq{padding:14px 14px 14px 18px}.pq blockquote{font-size:19px}}
`;
