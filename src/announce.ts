// `docto announce <doc.md> --slack [--link URL]`: the message an agent posts to Slack when the person shares a doc,
// written from the doc alone so it is the same every time and can be tested. At most six lines of Slack mrkdwn:
// title, why the reader got it, status with the not-reviewed count, the latest decision, open questions, the link as
// <url|label>. `&`, `<` and `>` are escaped as Slack asks. Read-only, and no network: the agent posts it, Docto never does.
import { CMD } from "./brand.js";
import { decisionModel, decisionTitle, shortDate } from "./decisions.js";
import { asReviewed, imageChangedIds } from "./figure.js";
import { LIMITS } from "./limits.js";
import { readRegular } from "./out-file.js";
import { parseDoc } from "./parse.js";
import { statusLineText } from "./po-kit-view.js";
import { formatError, isHiddenChar, isPlaceholder, plainMsg, type Doc } from "./records.js";
import { sourceUrl } from "./decisions.js";
import { DOC_STATUS_LABELS } from "./decisions-view.js";

export const ANNOUNCE_MAX_LINES = 6;
const TITLE_MAX = 140;
const LINE_MAX = 200;

/** Words as one line of Slack text: nothing invisible, whitespace collapsed, cut at max, `&`, `<`, `>` escaped (Slack's three control characters), and no bare @here, @channel or @everyone. */
export function slackText(s: string, max = LINE_MAX): string {
  let t = "";
  for (const ch of s) { const c = ch.codePointAt(0) as number; t += isHiddenChar(c) ? " " : ch; }
  t = t.split(/[ \t\r\n]+/).filter(Boolean).join(" ");
  if ([...t].length > max) t = `${[...t].slice(0, max - 1).join("").trimEnd()}…`;
  // A bare @here, @channel or @everyone would ping the channel: a word joiner after the @ keeps the word and drops the ping.
  t = t.replace(/@(?=(here|channel|everyone)\b)/gi, "@\u2060");
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Bold only when nothing in the text would close the markers early. */
const bold = (t: string) => (/[*_~`]/.test(t) ? t : `*${t}*`);
const plural = (n: number, w: string) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;

/** Open questions a reader can see: unticked follow-up questions on problems, and conflicts nobody has explained or resolved. */
export function openQuestions(doc: Doc): number {
  let n = 0;
  for (const r of doc.records) {
    if (r.visibility === "hidden" || isPlaceholder(r)) continue;
    if (r.problem) n += r.problem.questions.filter((q) => !q.done).length;
    if (r.type === "conflict" && r.conflict?.state === "open") n++;
  }
  return n;
}

/** The link, https only (the decision url policy), as Slack link markup. `|` would end the URL early, so it is encoded. */
export function slackLink(raw: string, label = "Open the doc"): { text: string } | { error: string } {
  const u = sourceUrl(raw);
  if ("error" in u) return { error: `--link ${u.error}` };
  return { text: `<${u.href.replace(/\|/g, "%7C").replace(/&/g, "&amp;")}|${slackText(label, 60)}>` };
}

/** The message, from the doc only. "Approved" is the one review word: a record that is not approved is counted as not approved yet. */
export function announceSlack(doc: Doc, link?: string): string {
  const lines: string[] = [bold(slackText(doc.title || "Untitled", TITLE_MAX))];
  if (doc.ask) lines.push(slackText(doc.ask));
  const shown = doc.records.filter((r) => r.visibility !== "hidden");
  const unreviewed = shown.filter((r) => r.status !== "approved").length;
  const review = !shown.length ? "No records yet" : unreviewed ? `${unreviewed.toLocaleString("en-US")} of ${plural(shown.length, "record")} not approved yet` : `All ${plural(shown.length, "record")} approved`;
  // The doc's other counts (open actions, blocked, broken), as the page's status line says them; its pending part is said above.
  const rest = statusLineText(doc).split(", ").filter((p) => p && !/^\d+ pending$/.test(p) && p !== "All records approved");
  const status = doc.status ? `Status: ${DOC_STATUS_LABELS[doc.status]}. ` : "";
  lines.push(slackText(`${status}${[review, ...rest].join(", ")}.`));
  const live = decisionModel(doc).items.filter((t) => t.state === "made" || t.state === "proposed");
  let latest = live[0];
  for (const t of live) if ((t.r.decision?.date ?? "") >= (latest?.r.decision?.date ?? "")) latest = t;
  if (latest) {
    const d = latest.r.decision;
    const who = [d?.by, d?.date ? shortDate(d.date, true) : "", latest.r.status === "approved" ? "" : "not approved yet"].filter(Boolean).join(", ");
    const head = latest.state === "proposed" ? "Proposed" : "Latest decision";
    const title = decisionTitle(latest.r).replace(/[.\s]+$/, "");
    lines.push(`${head}: ${slackText(title, 140)}${who ? ` (${slackText(who, 50)})` : ""}.`);
  }
  const q = openQuestions(doc);
  lines.push(q ? `${plural(q, "open question")}.` : "No open questions.");
  if (link) lines.push(link);
  return `${lines.slice(0, ANNOUNCE_MAX_LINES).join("\n")}\n`;
}

/** `docto announce <doc.md> [--slack] [--link URL]`. The message on stdout, nothing else; errors on stderr. */
export function announceCmd(args: string[], io: { out?: (s: string) => void; err?: (s: string) => void } = {}): number {
  const out = io.out ?? ((s: string) => { process.stdout.write(s); });
  const err = io.err ?? ((s: string) => { process.stderr.write(s); });
  let file: string | undefined;
  let linkArg: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--slack") continue;
    if (a === "--link") {
      linkArg = args[++i];
      if (!linkArg) { err("--link needs an https address\n"); return 1; }
    } else if (a.startsWith("-") && a.length > 1) { err(`unknown flag ${plainMsg(a).slice(0, 40)}\n`); return 1; }
    else if (file === undefined) file = a;
    else { err(`${CMD} announce needs exactly one file\n`); return 1; }
  }
  if (!file) { err(`usage: ${CMD} announce <doc.md> --slack [--link URL]\n`); return 1; }
  let link: string | undefined;
  if (linkArg !== undefined) {
    const l = slackLink(linkArg);
    if ("error" in l) { err(`${l.error}\n`); return 1; }
    link = l.text;
  }
  const read = readRegular(file, LIMITS.docChars * 4);
  if (!read.ok) { err(`Cannot read ${plainMsg(file)}: ${read.error}\n`); return 1; }
  const { doc, errors } = parseDoc(read.text, file);
  if (errors.length) {
    for (const e of errors.slice(0, 20)) err(`${formatError(e)}\n`);
    err(`${plural(errors.length, "error")}, no message written\n`);
    return 1;
  }
  // A figure whose image changed since it was approved is not reviewed, here as on the page.
  out(announceSlack(asReviewed(doc, imageChangedIds(doc, file)), link));
  return 0;
}
