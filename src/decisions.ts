// Decision trail: shared validators and the derived view model. Pure, no DOM, no network.
import { type DecisionState, type Doc, type DocRecord, type SourceKind } from "./records.js";
import { bodyRefs } from "./graph.js";

export const NAME_MAX = 80;
export const URL_MAX = 500;

/** A real calendar date written YYYY-MM-DD. */
export function isDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1900 || mo < 1 || mo > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

/** Local date as YYYY-MM-DD. */
export function today(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

// Markup, quoting and invisible direction or control characters have no place in a name.
const NAME_BAD = new RegExp("[<>\"`\\[\\]{}*\\\\\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]");

/** Who decided: plain text. Returns an error message, or null when fine. */
export function badName(s: string): string | null {
  if (!s.trim()) return "is empty";
  if (s.length > NAME_MAX) return `is over ${NAME_MAX} characters`;
  if (NAME_BAD.test(s)) return "must be plain text (no markup, quotes, brackets or control characters)";
  return null;
}

/** Source link: https only, no credentials, bounded. Returns the normalised href or an error. */
export function sourceUrl(s: string): { href: string } | { error: string } {
  if (s.length > URL_MAX) return { error: `is over ${URL_MAX} characters` };
  if (new RegExp("[\\s<>\"'`\\\\\\u0000-\\u001f\\u007f]").test(s)) return { error: "must not hold spaces, quotes, angle brackets or control characters" };
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return { error: "is not a URL" };
  }
  if (u.protocol !== "https:") return { error: "must be an https link" };
  if (u.username || u.password) return { error: "must not carry a user name or password" };
  return { href: u.href };
}

/** Plain JS so the viewer can embed it: guess the source kind from a pasted link. Returns null when unsure. */
export const DETECT_JS = `function detectSource(link){
  var h="",p="";
  try{var u=new URL(String(link).trim());if(u.protocol!=="https:")return null;h=u.hostname.toLowerCase();p=u.pathname;}catch(e){return null;}
  var is=function(d){return h===d||h.slice(-d.length-1)==="."+d;};
  if(is("slack.com"))return "slack";
  if(is("notion.so")||is("notion.site"))return "notion";
  if(is("linear.app")||is("atlassian.net")||is("shortcut.com")||is("trello.com")||is("asana.com"))return "ticket";
  if(is("github.com")&&/\\/(issues|pull)\\/\\d+/.test(p))return "ticket";
  if(is("gitlab.com")&&/\\/(issues|merge_requests)\\/\\d+/.test(p))return "ticket";
  if(/\\/browse\\/[A-Z][A-Z0-9]+-\\d+/.test(p))return "ticket";
  if(is("mail.google.com")||is("outlook.office.com")||is("outlook.live.com"))return "email";
  if(is("meet.google.com")||is("zoom.us")||is("teams.microsoft.com"))return "meeting";
  return null;
}`;
export const detectSource = new Function(`${DETECT_JS}\nreturn detectSource;`)() as (link: string) => SourceKind | null;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "5 Dec" or "5 Dec 2026". */
export function shortDate(iso: string, year = false): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}${year ? ` ${m[1]}` : ""}`;
}

const TITLE_MAX = 140;

/** One-line title of a decision for the trail: the label, else the first line as plain words (links become their text). */
export function decisionTitle(r: DocRecord): string {
  if (r.label) return r.label;
  const line = r.body.split("\n").find((l) => l.trim() !== "") ?? "";
  const plain = line
    .replace(/^[#>\-*\s]+/, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*`]/g, "")
    .replace(/(^|\s)_+(?=\S)/g, "$1")
    .replace(/(\S)_+(?=$|[\s.,;:!?)])/g, "$1")
    .trim();
  if (!plain) return r.id;
  if (plain.length <= TITLE_MAX) return plain;
  const head = plain.slice(0, TITLE_MAX + 1);
  const sp = head.lastIndexOf(" ");
  return `${(sp > TITLE_MAX / 2 ? head.slice(0, sp) : head.slice(0, TITLE_MAX)).replace(/[\s,;:(-]+$/, "")}\u2026`;
}

export interface TrailItem {
  r: DocRecord;
  /** State for the view: superseded when another decision names this one. */
  state: DecisionState;
  /** The decision that replaced this one. */
  replacedBy?: DocRecord;
  /** The decision this one replaces. */
  replaces?: DocRecord;
  /** Dated after the doc's baseline. */
  since: boolean;
}

export interface Changed { date: string; by: string }

export interface DecisionModel {
  /** Every decision that is not hidden, in file order. */
  items: TrailItem[];
  /** Dated decisions, oldest first (file order within a day). */
  dated: TrailItem[];
  undated: TrailItem[];
  /** Newest first, undated last. */
  newest: TrailItem[];
  since: TrailItem[];
  /** How many of `since` replace an earlier decision or point at another record. */
  changing: number;
  baseline?: string;
  baselineKind?: "shared" | "created" | "first";
  /** Record id to the latest decision since the doc that supersedes or references it. */
  changed: Map<string, Changed>;
}

/**
 * The trail. Baseline is frontmatter `shared:` (then every non-proposed decision dated after it counts),
 * else `created:`, else the date of the earliest decision (then every decision dated after it counts).
 */
export function decisionModel(doc: Doc): DecisionModel {
  const decs = doc.records.filter((r) => r.type === "decision" && r.visibility !== "hidden");
  const byId = new Map(decs.map((r) => [r.id, r]));
  const replacedBy = new Map<string, DocRecord>();
  for (const r of decs) {
    const s = r.decision?.supersedes;
    if (s && byId.has(s) && r.decision?.state !== "rejected" && r.decision?.state !== "proposed") replacedBy.set(s, r);
  }
  const dates = decs.map((r) => r.decision?.date).filter((d): d is string => !!d).sort();
  let baseline: string | undefined;
  let baselineKind: DecisionModel["baselineKind"];
  if (doc.shared) { baseline = doc.shared; baselineKind = "shared"; }
  else if (doc.created) { baseline = doc.created; baselineKind = "created"; }
  else if (dates.length) { baseline = dates[0]; baselineKind = "first"; }
  const items: TrailItem[] = decs.map((r) => {
    const by = replacedBy.get(r.id);
    const raw = r.decision?.state ?? "made";
    const d = r.decision?.date;
    const since = !!d && !!baseline && d > baseline && (baselineKind !== "shared" || raw !== "proposed");
    const sup = r.decision?.supersedes;
    return { r, state: by ? "superseded" : raw, since, ...(by ? { replacedBy: by } : {}), ...(sup && byId.has(sup) ? { replaces: byId.get(sup) as DocRecord } : {}) };
  });
  const idx = new Map(items.map((t, i) => [t, i]));
  const dateOf = (t: TrailItem) => t.r.decision?.date ?? "";
  const dated = items.filter((t) => dateOf(t)).sort((a, b) => (dateOf(a) < dateOf(b) ? -1 : dateOf(a) > dateOf(b) ? 1 : (idx.get(a) as number) - (idx.get(b) as number)));
  const undated = items.filter((t) => !dateOf(t));
  const since = dated.filter((t) => t.since);
  const ids = new Set(doc.records.map((r) => r.id));
  const changed = new Map<string, Changed>();
  let changing = 0;
  for (const t of since) {
    if (t.state === "proposed" || t.state === "rejected") continue;
    const targets = new Set<string>(bodyRefs(t.r.body).filter((id) => ids.has(id) && id !== t.r.id));
    if (t.replaces) targets.add(t.replaces.id);
    if (targets.size) changing++;
    // `since` is oldest first, so the latest decision wins.
    for (const id of targets) changed.set(id, { date: dateOf(t), by: t.r.id });
  }
  return { items, dated, undated, newest: [...dated].reverse().concat(undated), since, changing, changed, ...(baseline ? { baseline } : {}), ...(baselineKind ? { baselineKind } : {}) };
}
