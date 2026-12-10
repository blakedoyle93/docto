// Decision trail: shared validators and the derived view model. Pure, no DOM, no network.
import { isPlaceholder, type DecisionState, type Doc, type DocRecord, type SourceKind } from "./records.js";
import { bodyRefs } from "./graph.js";
import { ENV_PREFIX } from "./brand.js";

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

const FULL_ISO = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:?\d{2})?$/;

/**
 * The day a command works from: `raw` (the DOCTO_NOW pin) when it is set, else `now`. A bare YYYY-MM-DD is that day as
 * written (no Date is built, so no time zone can move it); a full ISO time is converted to the local day; anything else
 * is an error, never a guess (an unreadable pin used to become "NaN-NaN-NaN" and quietly switch checks off).
 */
export function pinnedDay(raw: string | undefined, now = new Date()): { day: string } | { error: string } {
  if (raw === undefined || raw === "") return { day: today(now) };
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return isDate(raw) ? { day: raw } : { error: `${ENV_PREFIX}_NOW "${raw.slice(0, 40)}" is not a real day: write YYYY-MM-DD` };
  const t = raw.length <= 40 && FULL_ISO.test(raw) ? new Date(raw) : undefined;
  if (t && !Number.isNaN(t.getTime())) return { day: today(t) };
  return { error: `${ENV_PREFIX}_NOW "${raw.replace(/[^\x20-\x7e]/g, "?").slice(0, 40)}" is not a day or a time: write YYYY-MM-DD, or an ISO time such as 2026-12-20T12:00:00Z` };
}

// Markup, quoting and invisible direction or control characters have no place in a name.
export const NAME_BAD = new RegExp("[<>\"`\\[\\]{}*\\\\\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029\\u00ad\\u061c\\u180e\\u200b-\\u200f\\u202a-\\u202e\\u2060-\\u2064\\u2066-\\u2069\\ufeff]");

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
  if(is("github.com")&&/\\/pull\\/\\d+/.test(p))return "github";
  if(is("github.com")&&/\\/issues\\/\\d+/.test(p))return "ticket";
  if(is("gitlab.com")&&/\\/(issues|merge_requests)\\/\\d+/.test(p))return "ticket";
  if(/\\/browse\\/[A-Z][A-Z0-9]+-\\d+/.test(p))return "ticket";
  if(is("mail.google.com")||is("outlook.office.com")||is("outlook.live.com"))return "email";
  if(is("loom.com")||(is("zoom.us")&&/^\\/rec\\//.test(p)))return "recording";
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
    .replace(/!?\[([^[\]]{0,500})\]\([^)]{0,2000}\)/g, "$1")
    .replace(/[*`]/g, "")
    .replace(/(^|\s)_+(?=\S)/g, "$1")
    .replace(/([^\s_])_+(?=$|[\s.,;:!?)])/g, "$1")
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
  /** The decision this one replaces, or would replace once it takes effect. */
  replaces?: DocRecord;
  /** This decision's supersedes= has taken effect: it is made and approved, and it is the one that struck `replaces`. */
  replacing?: boolean;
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
  /** Empty unless the doc says when it was created or shared. */
  since: TrailItem[];
  /** How many of `since` replace an earlier decision or point at another record. */
  changing: number;
  /** Frontmatter `shared:`, else `created:`. A doc with neither has no "since this doc". */
  baseline?: string;
  baselineKind?: "shared" | "created";
  /** Is a decision with this date after the baseline? See decisionModel for the same-day rule. */
  after: (date: string) => boolean;
  /** Record id to the latest decision since the doc that supersedes or references it. */
  changed: Map<string, Changed>;
}

/**
 * Decisions that may strike another one through: made (or superseded themselves) AND approved. Never proposed or
 * rejected, and never one still pending review: state=made alone is not enough, the same rule pending evidence and
 * pending conflicts follow. Once it is approved it takes effect.
 */
/** Decisions whose file says state=superseded while the page shows them as made (see decisionModel). */
export const staleSuperseded = (m: DecisionModel): DocRecord[] => m.items.filter((t) => t.r.decision?.state === "superseded" && t.state === "made").map((t) => t.r);

export const canSupersede = (r: DocRecord) => r.status === "approved" && r.decision?.state !== "rejected" && r.decision?.state !== "proposed";

/** For each superseded id, every live decision that names it, in file order. More than one is a lint warning. */
export function supersedersOf(doc: Doc): Map<string, DocRecord[]> {
  const out = new Map<string, DocRecord[]>();
  for (const r of doc.records) {
    const s = r.decision?.supersedes;
    if (r.type !== "decision" || r.visibility === "hidden" || !s || !canSupersede(r)) continue;
    out.set(s, [...(out.get(s) ?? []), r]);
  }
  return out;
}

/**
 * The trail. "Since this doc" needs the doc to say when it was written: frontmatter `shared:`, else `created:`.
 * Same-day rule: a decision dated ON the shared date was taken after the doc went out (it counts, and sorts below
 * the "Doc shared" marker); a decision dated on the created date is part of the doc itself (it does not count).
 * With `shared:` a proposed decision never counts. Without either date there is a trail but no "since".
 * When two decisions supersede the same one, the later-dated wins (undated loses, a tie goes to the later in the file).
 * A rejected decision stays rejected even if something supersedes it.
 */
export function decisionModel(doc: Doc): DecisionModel {
  const decs = doc.records.filter((r) => r.type === "decision" && r.visibility !== "hidden" && !isPlaceholder(r));
  const byId = new Map(decs.map((r) => [r.id, r]));
  const replacedBy = new Map<string, DocRecord>();
  for (const [target, by] of supersedersOf(doc)) {
    if (!byId.has(target)) continue;
    let win = by[0] as DocRecord;
    for (const r of by) if ((r.decision?.date ?? "") >= (win.decision?.date ?? "")) win = r;
    replacedBy.set(target, win);
  }
  let baseline: string | undefined;
  let baselineKind: DecisionModel["baselineKind"];
  if (doc.shared) { baseline = doc.shared; baselineKind = "shared"; }
  else if (doc.created) { baseline = doc.created; baselineKind = "created"; }
  const after = (date: string) => !!baseline && (baselineKind === "shared" ? date >= baseline : date > baseline);
  // Decisions some decision names with supersedes=, whether or not that one can supersede yet.
  const named = new Set(decs.map((r) => r.decision?.supersedes).filter((x): x is string => !!x));
  const items: TrailItem[] = decs.map((r) => {
    const written = r.decision?.state ?? "made";
    const by = written === "rejected" ? undefined : replacedBy.get(r.id);
    // A file can say state=superseded while the decision replacing it is still pending, proposed or rejected (older
    // CLIs wrote it at once). Nothing has replaced it yet, so it is read as made. With no decision naming it at all
    // the author wrote superseded by hand and it stays.
    const raw = written === "superseded" && !by && named.has(r.id) ? "made" : written;
    const d = r.decision?.date;
    const since = !!d && after(d) && (baselineKind !== "shared" || raw !== "proposed");
    const sup = r.decision?.supersedes;
    return { r, state: by ? "superseded" : raw, since, ...(by ? { replacedBy: by } : {}), ...(sup && byId.has(sup) ? { replaces: byId.get(sup) as DocRecord, replacing: replacedBy.get(sup) === r } : {}) };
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
    if (t.state === "proposed" || t.state === "rejected" || !canSupersede(t.r)) continue;
    const targets = new Set<string>(bodyRefs(t.r.body).filter((id) => ids.has(id) && id !== t.r.id));
    // Only the winning superseder marks the older decision as changed.
    if (t.replaces && replacedBy.get(t.replaces.id) === t.r && items.find((x) => x.r === t.replaces)?.state === "superseded") targets.add(t.replaces.id);
    if (targets.size) changing++;
    // `since` is oldest first, so the latest decision wins.
    for (const id of targets) changed.set(id, { date: dateOf(t), by: t.r.id });
  }
  return { items, dated, undated, newest: [...dated].reverse().concat(undated), since, changing, changed, after, ...(baseline ? { baseline } : {}), ...(baselineKind ? { baselineKind } : {}) };
}
