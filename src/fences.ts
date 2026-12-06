// Code fences, as a line scanner. The parser and the edit guards share it, so they agree on which lines of a body
// are inside a fenced code block (where a ::: is content) and which are not (where it closes or opens a record).

/** A line that would close a record block: three or more colons and nothing else. */
export const DIRECTIVE_CLOSE = /^ {0,3}:{3,}[ \t]*\r?$/;
const DIRECTIVE_OPEN = /^ {0,3}:{3,}[A-Za-z]/;

export interface FenceMap {
  /** For each line: is it inside a code fence (the fence's own opening and closing lines count as inside)? */
  inside: boolean[];
  /** True when the last fence never closes. */
  open: boolean;
  /** Lines inside a fence that would close a record block if they were read as markdown. */
  closers: number[];
}

/**
 * Where the code fences of a text are. Two kinds of fence hold nothing, and their lines are reported as outside:
 * one that never closes, and one that holds a ::: close and then a record opening. That second shape is a stray
 * fence in one record meeting a fence in a later record, not a quoted example (an example opens before it closes),
 * so a fence never reaches from one record into the next and swallows what lies between.
 */
export function fenceMap(lines: readonly string[]): FenceMap {
  const inside: boolean[] = new Array<boolean>(lines.length).fill(false);
  const closers: number[] = [];
  let fence: { ch: string; len: number; from: number } | null = null;
  const settle = (from: number, to: number) => {
    let depth = 0;
    let dipped = false;
    const found: number[] = [];
    for (let i = from + 1; i < to; i++) {
      const line = (lines[i] as string).replace(/\r$/, "");
      if (DIRECTIVE_OPEN.test(line)) {
        if (dipped) return; // close, then open: this fence spans two records. It holds nothing.
        depth++;
      } else if (DIRECTIVE_CLOSE.test(line)) {
        found.push(i);
        if (--depth < 0) dipped = true;
      }
    }
    for (let i = from; i <= to; i++) inside[i] = true;
    for (const f of found) closers.push(f);
  };
  for (let i = 0; i < lines.length; i++) {
    // Lines may come from a CRLF file split on \n.
    const line = (lines[i] as string).replace(/\r$/, "");
    if (fence) {
      const m = /^ {0,3}(`{3,}|~{3,})[ \t]*\r?$/.exec(line);
      if (m && (m[1] as string)[0] === fence.ch && (m[1] as string).length >= fence.len) {
        settle(fence.from, i);
        fence = null;
      }
      continue;
    }
    const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    // A backtick fence cannot have a backtick in its info string: that line is inline code, not a fence.
    if (m && !((m[1] as string)[0] === "`" && (m[2] as string).includes("`"))) fence = { ch: (m[1] as string)[0] as string, len: (m[1] as string).length, from: i };
  }
  return { inside, open: fence !== null, closers };
}

/**
 * The text without its fenced code blocks (each becomes one blank line). One pass over the lines: the pattern this
 * replaces (a lazy match with a back-reference) rescanned the rest of the text from every fence that never closed.
 */
export function withoutFences(text: string): string {
  if (!text.includes("```") && !text.includes("~~~")) return text;
  const lines = text.split("\n");
  const { inside } = fenceMap(lines);
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!inside[i]) out.push(lines[i] as string);
    else if (!inside[i - 1]) out.push("");
  }
  return out.join("\n");
}
