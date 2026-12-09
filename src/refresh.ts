// The refresh pass and verified-until: dates only. The agent re-reads tickets, PRs and cited lines through its own
// connectors and writes what it found with a refs-checked day; a person stamps the doc verified until a review day.
// Docto fetches nothing and reads no clock here: every function takes today from its caller. Pure, no DOM.
import { isDate, shortDate } from "./decisions.js";
import { REFS_STALE_DAYS, type Doc, type DocRecord, type Verified } from "./records.js";

/** Whole days from `from` to `to`, both YYYY-MM-DD (UTC, so no time zone or summer time moves a day). */
export function daysBetween(from: string, to: string): number {
  const ms = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}

/** YYYY-MM-DD plus n days. */
export function addDays(day: string, n: number): string {
  const d = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)) + n));
  return d.toISOString().slice(0, 10);
}

export const staleDaysOf = (doc: Pick<Doc, "refsStaleDays">): number => doc.refsStaleDays ?? REFS_STALE_DAYS;

/** How old a record's refs-checked day is on `today`; undefined without one (or without today). */
export function refsAge(r: Pick<DocRecord, "refsChecked">, doc: Pick<Doc, "refsStaleDays">, today?: string): { day: string; days: number; stale: boolean } | undefined {
  if (!r.refsChecked) return undefined;
  if (!today || !isDate(today)) return { day: r.refsChecked, days: 0, stale: false };
  const days = daysBetween(r.refsChecked, today);
  return { day: r.refsChecked, days, stale: days > staleDaysOf(doc) };
}

/** What the chip says after the status: "checked 9 Dec", or once stale "checked 9 Nov, 25 days ago" (the words carry the cue, not a colour). */
export function checkedWords(age: { day: string; days: number; stale: boolean }): string {
  return `checked ${shortDate(age.day)}${age.stale ? `, ${age.days} days ago` : ""}`;
}

/** True when the review day has passed on `today`. */
export const reviewDue = (v: Verified | undefined, today?: string): boolean => !!v && !!today && isDate(today) && v.until < today;

/** The one quiet line under the title: "Verified by Dana, 9 Dec 2026. Review by 9 Mar 2027." Past it: "Review was due 9 Mar 2027." */
export function verifiedLine(v: Verified, today?: string): string {
  // A day never breaks across lines ("1 / Dec 2026"): its spaces are no-break spaces.
  const day = (d: string) => shortDate(d, true).replace(/ /g, "\u00a0");
  return `Verified${v.by ? ` by ${v.by}` : ""}, ${day(v.on)}. ${reviewDue(v, today) ? "Review was due" : "Review by"} ${day(v.until)}.`;
}
