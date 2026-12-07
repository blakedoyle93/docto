// `set --all-pending status=approved` is refused (it has no preview). Tests that need every pending record approved do it as a person does:
// preview with `approve <file> --all-pending`, then run the line it prints.
type Out = string | { stdout: string; status: number | null; stderr: string };
const text = (o: Out) => (typeof o === "string" ? o : o.stdout);
/** `go` runs the CLI with the given args (without "docto") and returns its output. Returns the apply's output. */
export function approveAll<T extends Out>(go: (...a: string[]) => T, file: string, ...flags: string[]): T {
  const pre = go("approve", file, "--all-pending", ...flags);
  const t = text(pre);
  const m = /To approve (?:it|these): docto (.*)$/m.exec(t);
  // No apply line means the preview found nothing (or the wording changed): say so, never skip the approval silently.
  if (!m) {
    if (/nothing is pending|nothing to approve/.test(t)) return pre;
    throw new Error(`approveAll: no apply line in the preview of ${file}:\n${t}\n${typeof pre === "string" ? "" : pre.stderr}`);
  }
  if (!/^\s+\S+\s+\w+\s/m.test(t.split("Would approve")[1] ?? "")) throw new Error(`approveAll: the preview lists no record:\n${t}`);
  // The printed line quotes with single quotes only for names with spaces: split on spaces outside quotes.
  const args = [...(m[1] as string).matchAll(/'((?:[^']|'\\'')*)'|(\S+)/g)].map((x) => (x[1] !== undefined ? x[1].replace(/'\\''/g, "'") : (x[2] as string)));
  return go(...args);
}
