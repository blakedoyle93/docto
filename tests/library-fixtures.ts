// Docs and folders the library tests share. Everything is written under the system temp folder; nothing is timed:
// a file's age is set with utimes and "now" is handed to the code under test.
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/** Noon on this machine's clock, like every file time below: the library names days as the machine does, in any time zone. */
export const NOW = new Date(2026, 11, 7, 12);

export interface DocOpts {
  title: string;
  status?: string;
  /** More frontmatter lines, each ending in a newline. */
  front?: string;
  /** Records. Default: one approved claim. */
  body?: string;
}

export const CLAIM = `:::claim{id=c1 section=s audience=po,eng,vis depth=summary status=approved}
Reads hit the cache first, so p95 stays under 200 ms.
:::
`;

export function docSource(o: DocOpts): string {
  return `---\ntitle: ${JSON.stringify(o.title)}\n${o.status ? `status: ${o.status}\n` : ""}${o.front ?? ""}sections:\n  - id: s\n    title: Findings\n  - id: d\n    title: Decisions\n---\n\n${o.body ?? CLAIM}`;
}

export const decision = (id: string, text: string, attrs = "status=approved date=2026-11-01 source=verbal") =>
  `:::decision{id=${id} section=d audience=po,eng,vis depth=summary ${attrs}}\n${text}\n:::\n\n`;
export const claim = (id: string, text: string, attrs = "status=approved") =>
  `:::claim{id=${id} section=s audience=po,eng,vis depth=summary ${attrs}}\n${text}\n:::\n\n`;

export function tempDir(name = "lib"): string {
  return mkdtempSync(join(tmpdir(), `docto-${name}-`));
}

/** Writes a file (folders made as needed) and, when `day` is given, sets its modified time to noon that day. */
export function put(root: string, rel: string, text: string, day?: string): string {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
  if (day) { const [y, m, d] = day.split("-").map(Number) as [number, number, number]; const t = new Date(y, m - 1, d, 12); utimesSync(p, t, t); }
  return p;
}

/** Text a hostile author might put in a title, a record, a decision or a tag. */
export const HOSTILE = {
  script: `<script>window.pwned=1</script><img src=x onerror=alert(1)>`,
  quotes: `"double" 'single' \`tick\` </script><!-- --> &amp; &lt;b&gt;`,
  rtl: `‮evil‬ مرحبا שלום`,
  emoji: `\u{1F419}\u{1F468}‍\u{1F469}‍\u{1F467} café naïve`,
};
