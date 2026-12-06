// Work, counted. A test that says "this is fast" by reading a clock passes or fails with the machine it runs on.
// These count instead:
//  - regexWork: how many times a regular expression was run while fn ran, and how many characters those runs had to
//    read: from where a run starts to the end of what it finds, or to the end of the text when it finds nothing.
//    A scan that starts again from every opener and fails each time, the usual way a pattern goes quadratic, shows
//    up as characters far beyond the length of the text.
//    (What one run does inside the engine cannot be counted from here: the bounds on line and source length are what
//    keep a single run small, and tests/source-fuzz.test.ts checks those are applied before any pattern runs.)
//  - reads: how many times the items of an array were read while fn ran.
export interface RegexWork { calls: number; chars: number; longest: number }

export function regexWork<T>(fn: () => T): [T, RegexWork] {
  const w: RegexWork = { calls: 0, chars: 0, longest: 0 };
  const proto = RegExp.prototype as unknown as { exec: (this: RegExp, s: string) => RegExpExecArray | null };
  const real = proto.exec;
  // match, matchAll, replace, split and test all go through exec once it is not the built-in one.
  proto.exec = function (this: RegExp, s: string) {
    const str = String(s);
    const from = this.global || this.sticky ? Math.min(this.lastIndex, str.length) : 0;
    const m = real.call(this, str);
    // A run that finds something read up to the end of what it found; one that finds nothing read to the end.
    w.calls++; w.chars += 1 + (m ? Math.max(0, m.index + m[0].length - from) : str.length - from);
    if (str.length > w.longest) w.longest = str.length;
    return m;
  };
  try { return [fn(), w]; } finally { proto.exec = real; }
}

/** The same array, counting each read of an item by index. */
export function countedReads<T>(items: T[]): { items: T[]; reads: () => number } {
  let n = 0;
  const items2 = new Proxy(items, { get(t, k, r) { if (typeof k === "string" && k !== "length" && k.charCodeAt(0) >= 48 && k.charCodeAt(0) <= 57) n++; return Reflect.get(t, k, r); } });
  return { items: items2, reads: () => n };
}
