// Text pasted from Slack. Slack writes a link as <https://x|label>, a person as <@U123>, a channel as <#C1|name>,
// and bold, italic and strike as *x*, _x_ and ~x~. Pasted into a doc these showed as raw markup. Links go through the
// one URL policy (url-policy.ts); an address it refuses is left as the text that was pasted. A few common emoji codes show as the emoji.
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

/** The Slack emoji codes people paste most, as the characters they stand for. A code not listed stays exactly the text it is. */
const EMOJI: Record<string, string> = {
  rotating_light: "\u{1F6A8}", warning: "\u26A0\uFE0F", sob: "\u{1F62D}", rocket: "\u{1F680}", "+1": "\u{1F44D}", "-1": "\u{1F44E}", thumbsup: "\u{1F44D}", thumbsdown: "\u{1F44E}",
  white_check_mark: "\u2705", x: "\u274C", eyes: "\u{1F440}", fire: "\u{1F525}", tada: "\u{1F389}", thinking_face: "\u{1F914}", pray: "\u{1F64F}", raised_hands: "\u{1F64C}",
  heart: "\u2764\uFE0F", slightly_smiling_face: "\u{1F642}", smile: "\u{1F604}", joy: "\u{1F602}", cry: "\u{1F622}", "100": "\u{1F4AF}", bug: "\u{1F41B}", hourglass: "\u231B",
  point_up: "\u261D\uFE0F", facepalm: "\u{1F926}", grimacing: "\u{1F62C}", scream: "\u{1F631}", angry: "\u{1F620}", rage: "\u{1F621}", money_with_wings: "\u{1F4B8}", credit_card: "\u{1F4B3}",
};
/** :name: as its emoji. The name has no markup in it ([a-z0-9_+-]), so this is safe on escaped text. */
function emoji(escaped: string): string {
  // Only where a code starts the text or follows a space or opening punctuation, and not when a letter, digit or colon follows: "1:100:3" and "a:x:b" are not emoji.
  return escaped.replace(/(^|[\s(\[{"'>])(:([a-z0-9_+-]{1,40}):)(?![a-z0-9:])/g, (m, pre: string, _c: string, name: string) => (EMOJI[name] ? pre + EMOJI[name] : m));
}

/** Pasted Slack text as inline HTML: links, emphasis, emoji codes, everything else escaped. Line breaks are left to the caller. */
export function slackHtml(text: string): string {
  return slackParts(text)
    .map((p) => (p.kind === "text" ? emphasis(emoji(esc(p.text))) : `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.label)}</a>`))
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
 * `>` lines as a quote inside the quote, backtick spans as code. A common emoji code (:sob:) shows as the emoji; one not known is left as the text it is.
 * The record's text in the file is never changed: this is how it is shown.
 */
export function slackQuoteHtml(text: string): string {
  const out: string[] = [];
  for (const para of text.split(/\n{2,}/)) {
    let run: string[] = [];
    let kind: "p" | "q" | "ul" = "p";
    const flush = () => {
      if (run.length) out.push(kind === "q" ? `<blockquote class="pq-q">${run.join("<br>")}</blockquote>` : kind === "ul" ? `<ul class="pq-l">${run.map((x) => `<li>${x}</li>`).join("")}</ul>` : `<p>${run.join("<br>")}</p>`);
      run = [];
    };
    for (const line of para.split("\n")) {
      const m = QUOTED.exec(line);
      const b = m ? null : bulletText(line);
      const next = m ? "q" : b !== null ? "ul" : "p";
      if (next !== kind) { flush(); kind = next; }
      run.push(quoteLine(m ? (m[1] as string) : b !== null ? b : line));
    }
    flush();
  }
  return out.join("");
}

/** The text of a bullet line (`- x`, `* x` or `• x`: the mark, a space, then words), or null. A mark with nothing after it, or glued to a word (`-x`, `*bold*`), is not a bullet. Plain indexing, no pattern: pasted text can be any length. */
function bulletText(line: string): string | null {
  const c = line.charAt(0);
  if ((c !== "-" && c !== "*" && c !== "•") || line.charAt(1) !== " ") return null;
  const rest = line.slice(2).trim();
  return rest ? rest : null;
}
