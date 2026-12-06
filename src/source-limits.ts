// Limits on the source of a diagram, flow, sequence or timeline record, checked before a parser reads a character.
// The largest legitimate source (a 60-node flow with long labels) is a few thousand characters; with these two limits
// the work any of the four parsers can be made to do is bounded whatever the text is. No imports: the parsers are pure.
export const SOURCE_LIMITS = { chars: 30_000, line: 500 } as const;

const n = (x: number) => x.toLocaleString("en-US");

/** The first limit a source breaks, or null. Stops reading at the first line that is too long. */
export function sourceProblem(src: string): { line: number; message: string } | null {
  if (src.length > SOURCE_LIMITS.chars) return { line: 1, message: `the source is ${n(src.length)} characters, the limit is ${n(SOURCE_LIMITS.chars)}` };
  let line = 1;
  let start = 0;
  for (;;) {
    const end = src.indexOf("\n", start);
    const len = (end < 0 ? src.length : end) - start;
    if (len > SOURCE_LIMITS.line) return { line, message: `this line is ${n(len)} characters, the limit is ${SOURCE_LIMITS.line}: split it` };
    if (end < 0) return null;
    start = end + 1;
    line++;
  }
}
