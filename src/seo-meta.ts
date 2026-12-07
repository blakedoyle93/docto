// Head tags for a page that leaves the machine (build, share, library): kept out of search indexes by default, and a
// short plain description so a link preview reads well. Everything doc-derived is plain text, capped and escaped here.
import { plainText, clip } from "./reader.js";
import { plainMsg, type Doc } from "./records.js";

/** A shared or built copy is not for search engines. A served page (author, local) is not a copy and gets no tag. */
export const ROBOTS_META = `<meta name="robots" content="noindex">`;

const DESC_MAX = 160;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Words only: a word that looks like a path, a web address or a home folder is left out, so no description names a place on disk. */
function wordsOnly(s: string): string {
  return plainMsg(s)
    .replace(/[<>"`*_]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !/[\\/]|^~|^[A-Za-z]:|:\/\//.test(w))
    .join(" ");
}

/** The description text, not yet escaped: the first visible summary record as plain words, else the title. Never longer than DESC_MAX. */
export function descriptionText(doc: Doc): string {
  const summary = doc.records.find((r) => r.type === "summary" && r.visibility !== "hidden");
  const own = summary ? wordsOnly(plainText(summary.body)) : "";
  // The title is on the page and in <title> already: only its control characters and spacing are taken out.
  const text = own || plainMsg(doc.title).replace(/\s+/g, " ").trim();
  if ([...text].length <= DESC_MAX) return text;
  const cut = clip(text, DESC_MAX);
  const at = cut.lastIndexOf(" ");
  return (at > DESC_MAX / 2 ? cut.slice(0, at) : cut).replace(/[\s,;:.-]+$/, "") + "…";
}

/** The `<meta name="description">` line, or "" when the doc gives nothing to say. */
export function descriptionMeta(doc: Doc): string {
  const t = descriptionText(doc);
  return t ? `<meta name="description" content="${esc(t)}">` : "";
}
