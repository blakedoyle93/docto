// The one URL policy. Every address that text in a doc can turn into a link goes through safeUrl:
// markdown links (inline, reference definitions, autolinks), images, pasted chat links, and the chips built from
// attributes. Nothing else in the codebase decides whether a URL is safe to write into an href.

/** Whitespace, control, invisible and direction characters, and the backslash: a URL that holds one is refused whole. */
const UNSAFE_CHARS = new RegExp("[\\u0000-\\u0020\\u007f-\\u00a0\\u00ad\\u1680\\u180e\\u2000-\\u200f\\u2028-\\u202f\\u205f-\\u206f\\u3000\\ufeff\\ufff9-\\ufffb\\\\]");
const MAILTO = /^mailto:[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+(\?[^\s<>"'`]*)?$/i;
export const URL_MAX = 2048;

/**
 * The URL as it may be written into the page, or null when it must be shown as plain text instead.
 * Allowed: http and https with a host and no user name, mailto, and an in-page fragment (#id). Nothing else:
 * no javascript, data, vbscript, file, blob or any other scheme, no //host, no relative path.
 */
export function safeUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw === "" || raw.length > URL_MAX) return null;
  if (UNSAFE_CHARS.test(raw)) return null;
  if (raw[0] === "#") return raw;
  if (MAILTO.test(raw)) return raw;
  if (!/^https?:\/\/[^/?#]/i.test(raw)) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if ((u.protocol !== "http:" && u.protocol !== "https:") || !u.hostname || u.username || u.password) return null;
  return raw;
}

/** True for an address that leaves the page (http, https or mailto). */
export const isExternal = (url: string) => url[0] !== "#";

/**
 * For text that names a source and may or may not be an address (an evidence src): the scheme, when the text is an
 * address the page must never link (javascript, vbscript, data, file), else null. Read as a browser reads an href:
 * case ignored, spaces, tabs and control characters inside the scheme ignored. "Data: weekly export" and
 * "file: holds.csv" are words, not addresses: data and file count only when the address follows the colon at once.
 */
export function refusedScheme(text: string): "javascript" | "vbscript" | "data" | "file" | null {
  const m = /^([^:]{0,40}):(.?)/s.exec(text);
  if (!m) return null;
  const scheme = (m[1] as string).replace(/[\u0000-\u0020\u007f-\u00a0\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff]/g, "").toLowerCase();
  if (scheme === "javascript" || scheme === "vbscript") return scheme;
  if ((scheme === "data" || scheme === "file") && m[2] !== "" && !/\s/.test(m[2] as string)) return scheme;
  return null;
}
