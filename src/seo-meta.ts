// Head tags for a page that leaves the machine (build, share, library): kept out of search indexes by default, and a
// short plain description so a link preview reads well. Everything doc-derived is plain text, capped and escaped here.
import { plainText, clip } from "./reader.js";
import { plainMsg, type Doc } from "./records.js";

/** A shared or built copy is not for search engines. A served page (author, local) is not a copy and gets no tag. */
export const ROBOTS_META = `<meta name="robots" content="noindex">`;

const DESC_MAX = 160;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", sol: "/", bsol: "\\", colon: ":", tilde: "~", commat: "@", num: "#", period: ".", lowbar: "_", ast: "*", grave: "`" };
/** Entities as a browser reads them (named, decimal, hex), once: `&amp;#47;` is the text `&#47;`, `&#47;` is `/`. */
function decodeEntities(s: string): string {
  return s.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z]{2,8}));/g, (m, d, h, n) => {
    if (n) return NAMED[n] ?? NAMED[n.toLowerCase()] ?? " ";
    const c = d ? Number(d) : parseInt(h, 16);
    return c > 0 && c <= 0x10ffff && !(c >= 0xd800 && c <= 0xdfff) ? String.fromCodePoint(c) : " ";
  });
}

/** A word that could be a secret: a long run of letters, digits and base64 marks, or a key prefix such as sk-, ghp_, AKIA. */
const SECRETISH = /^[A-Za-z0-9+/=_-]{24,}$|^(?:sk|pk|rk|ghp|gho|ghs|xox[a-z]|AKIA|AIza)[-_A-Za-z0-9]{8,}/;

/** Words only, after entities are decoded: a word that looks like a path, an address, an email, a login string, a variable or a long random run is left out, so no description names a place on disk or carries a key. */
function wordsOnly(s: string): string {
  return plainMsg(decodeEntities(s))
    .replace(/[<>"`*]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !/[\\/@]|^~|^[A-Za-z]:\S|:\/\/|^[A-Za-z][A-Za-z0-9+.-]*:\S|^\$[A-Za-z_]|^%\w+%/.test(w) && !SECRETISH.test(w.replace(/[.,;:!?)\]]+$/, "")))
    .join(" ");
}

/** The description text, not yet escaped: the first approved summary record on the page (shown, not hidden or collapsed) as plain words, else the title. At most DESC_MAX characters, the ellipsis included. */
export function descriptionText(doc: Doc): string {
  const summary = doc.records.find((r) => r.type === "summary" && r.visibility === "shown" && r.status === "approved");
  const own = summary ? wordsOnly(plainText(summary.body.slice(0, 4000))) : "";
  // The title is on the page and in <title> already: only its control characters and spacing are taken out.
  const text = own || plainMsg(doc.title).replace(/\s+/g, " ").trim();
  if ([...text].length <= DESC_MAX) return text;
  const cut = clip(text, DESC_MAX - 1);
  const at = cut.lastIndexOf(" ");
  return (at > DESC_MAX / 2 ? cut.slice(0, at) : cut).replace(/[\s,;:.-]+$/, "") + "…";
}

/** The `<meta name="description">` line, or "" when the doc gives nothing to say. */
export function descriptionMeta(doc: Doc): string {
  const t = descriptionText(doc);
  return t ? `<meta name="description" content="${esc(t)}">` : "";
}

/** Open Graph lines for a link preview (Slack, Teams, iMessage) on a host the crawler can reach: title, description, type. A page behind sign-in is never crawled, so the agent's announce post is the real preview. */
export function ogMeta(doc: Doc): string {
  const title = clip(plainMsg(doc.title).replace(/\s+/g, " ").trim(), 120);
  if (!title) return "";
  const d = descriptionText(doc);
  return `<meta property="og:type" content="article">\n<meta property="og:title" content="${esc(title)}">` + (d && d !== title ? `\n<meta property="og:description" content="${esc(d)}">` : "");
}
