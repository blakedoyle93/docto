// Code fences, as a line scanner. The parser and the edit guards share it, so they agree on which lines of a body
// are inside a fenced code block (where a ::: is content) and which are not (where it closes or opens a record).

/** For each line: is it inside a code fence (the fence's own opening and closing lines count as inside)? `open` is true when the last fence never closes. */
export function fenceMap(lines: readonly string[]): { inside: boolean[]; open: boolean } {
  const inside: boolean[] = new Array<boolean>(lines.length).fill(false);
  let fence: { ch: string; len: number; from: number } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string;
    if (fence) {
      inside[i] = true;
      const m = /^ {0,3}(`{3,}|~{3,})[ \t]*\r?$/.exec(line);
      if (m && (m[1] as string)[0] === fence.ch && (m[1] as string).length >= fence.len) fence = null;
      continue;
    }
    const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    // A backtick fence cannot have a backtick in its info string: that line is inline code, not a fence.
    if (m && !((m[1] as string)[0] === "`" && (m[2] as string).includes("`"))) {
      fence = { ch: (m[1] as string)[0] as string, len: (m[1] as string).length, from: i };
      inside[i] = true;
    }
  }
  if (fence) {
    // A fence that never closes holds nothing: the lines after it are read as they were before it opened.
    for (let i = fence.from; i < lines.length; i++) inside[i] = false;
    return { inside, open: true };
  }
  return { inside, open: false };
}
