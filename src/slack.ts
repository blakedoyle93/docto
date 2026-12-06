// Text pasted from Slack. Slack writes a link as <https://x|label>, a person as <@U123>, a channel as <#C1|name>,
// and bold, italic and strike as *x*, _x_ and ~x~. Pasted into a doc these showed as raw markup. Links go through the
// one URL policy (url-policy.ts); an address it refuses is left as the text that was pasted. Emoji codes stay as text.
import { safeUrl } from "./url-policy.js";

/** One Slack angle token. Groups: 1 link address, 2 link label, 3 user id, 4 user name, 5 channel id, 6 channel name, 7 broadcast. */
const TOKEN = /<((?:[Hh][Tt][Tt][Pp][Ss]?:\/\/|[Mm][Aa][Ii][Ll][Tt][Oo]:)[^|<>\s"'`]{1,2048})(?:\|([^<>\n]{0,500}))?>|<@([A-Z0-9]{2,20})(?:\|([^<>\n]{1,80}))?>|<#([A-Z0-9]{2,20})(?:\|([^<>\n]{1,80}))?>|<!(here|channel|everyone)>/g;

export type SlackPart = { kind: "text"; text: string } | { kind: "link"; url: string; label: string };

/** Split pasted text into plain text and links. A mention becomes @name (or @user when Slack gave only an id), a channel #name (or #channel). */
export function slackParts(text: string): SlackPart[] {
  const out: SlackPart[] = [];
  const say = (t: string) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last?.kind === "text") last.text += t;
    else out.push({ kind: "text", text: t });
  };
  let at = 0;
  for (const m of text.matchAll(TOKEN)) {
    say(text.slice(at, m.index));
    at = (m.index as number) + m[0].length;
    if (m[1] !== undefined) {
      const url = safeUrl(m[1]);
      if (url) out.push({ kind: "link", url, label: m[2]?.trim() || m[1] });
      else say(m[0]);
    } else if (m[3] !== undefined) say(`@${m[4]?.trim() || "user"}`); // an id (U123ABC) names nobody to a reader
    else if (m[5] !== undefined) say(`#${m[6]?.trim() || "channel"}`);
    else say(`@${m[7]}`);
  }
  say(text.slice(at));
  return out;
}

/** Does the text hold a Slack token at all? Cheap test before splitting. */
export const hasSlackToken = (text: string): boolean => text.includes("<") && new RegExp(TOKEN.source).test(text);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * *bold*, _italic_ and ~strike~ the way Slack reads them: the mark sits at the start of a word and its partner at
 * the end of one, with no space just inside. So 2 * 3 * 4, snake_case and a*b*c are left alone. Input is escaped text.
 */
function emphasis(escaped: string): string {
  let s = escaped;
  for (const [mark, tag] of [["\\*", "strong"], ["_", "em"], ["~", "del"]] as const) {
    s = s.replace(new RegExp(`(^|[\\s(\\[{>"'])${mark}(?=\\S)([^\\n${mark === "\\*" ? "*" : mark}]{1,300}?)(?<=\\S)${mark}(?=$|[\\s)\\]}.,!?:;"'<])`, "gm"), `$1<${tag}>$2</${tag}>`);
  }
  return s;
}

/** Pasted Slack text as inline HTML: links, emphasis, everything else escaped. Line breaks are left to the caller. */
export function slackHtml(text: string): string {
  return slackParts(text)
    .map((p) => (p.kind === "text" ? emphasis(esc(p.text)) : `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.label)}</a>`))
    .join("");
}

/** One line of the customer's words: `code` spans as inline code (nothing inside one is read as a link or emphasis; no space just inside the marks), the rest as slackHtml. */
function quoteLine(line: string): string {
  let out = "";
  let at = 0;
  for (const m of line.matchAll(/`(?=[^\s`])([^`\n]{1,300}?)(?<=\S)`/g)) {
    out += slackHtml(line.slice(at, m.index)) + `<code>${esc(m[1] as string)}</code>`;
    at = (m.index as number) + m[0].length;
  }
  return out + slackHtml(line.slice(at));
}

/** A line Slack wrote as a quote: `> text`, or `&gt; text` as its API gives it. Group 1 is the text. */
const QUOTED = /^(?:>|&gt;) ?(.*)$/;

/**
 * The customer's words as block HTML, for the problem card only: paragraphs at blank lines, line breaks kept, runs of
 * `>` lines as a quote inside the quote, backtick spans as code. An emoji code (:sob:) is left as the text it is.
 * The record's text in the file is never changed: this is how it is shown.
 */
export function slackQuoteHtml(text: string): string {
  const out: string[] = [];
  for (const para of text.split(/\n{2,}/)) {
    let run: string[] = [];
    let quoted = false;
    const flush = () => {
      if (run.length) out.push(quoted ? `<blockquote class="pq-q">${run.join("<br>")}</blockquote>` : `<p>${run.join("<br>")}</p>`);
      run = [];
    };
    for (const line of para.split("\n")) {
      const m = QUOTED.exec(line);
      if ((m !== null) !== quoted) { flush(); quoted = m !== null; }
      run.push(quoteLine(m ? (m[1] as string) : line));
    }
    flush();
  }
  return out.join("");
}
