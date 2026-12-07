/** The attributes of an opening line's braces: where each key=value (value quoted or not) starts and ends, and its key. A bare word is a token too. */
export function attrTokens(inner: string): { key: string; start: number; end: number }[] {
  const out: { key: string; start: number; end: number }[] = [];
  let i = 0;
  while (i < inner.length) {
    if (/\s/.test(inner[i] as string)) { i++; continue; }
    const start = i;
    while (i < inner.length && !/[\s=]/.test(inner[i] as string)) i++;
    const key = inner.slice(start, i);
    if (inner[i] === "=") {
      i++;
      if (inner[i] === '"') { const q = inner.indexOf('"', i + 1); i = q < 0 ? inner.length : q + 1; }
      else while (i < inner.length && !/\s/.test(inner[i] as string)) i++;
    }
    out.push({ key, start, end: i });
  }
  return out;
}
