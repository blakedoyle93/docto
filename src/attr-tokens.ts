/** The attributes of an opening line's braces: where each key=value (value quoted or not) starts and ends, and its key. A bare word is a token too. */
export function attrTokens(inner: string): { key: string; start: number; end: number }[] {
  const out: { key: string; start: number; end: number }[] = [];
  let i = 0;
  while (i < inner.length) {
    if (/\s/.test(inner[i] as string)) { i++; continue; }
    const start = i;
    while (i < inner.length && !/[\s=]/.test(inner[i] as string)) i++;
    const key = inner.slice(start, i);
    // The markdown reader allows spaces around the = : `key = value` is one attribute.
    let j = i;
    while (j < inner.length && /\s/.test(inner[j] as string)) j++;
    if (inner[j] === "=" && key !== "") {
      i = j + 1;
      while (i < inner.length && /\s/.test(inner[i] as string)) i++;
      if (inner[i] === '"' || inner[i] === "'") { const q = inner.indexOf(inner[i] as string, i + 1); i = q < 0 ? inner.length : q + 1; }
      else while (i < inner.length && !/\s/.test(inner[i] as string)) i++;
    } else if (inner[i] === "=") {
      i++;
      while (i < inner.length && !/\s/.test(inner[i] as string)) i++;
    }
    out.push({ key, start, end: i });
  }
  return out;
}

/**
 * Where the attribute braces of a record's opening line are: after `:::name` and its `[label]` (a label may hold braces of its
 * own), up to the `}` that is not inside a quoted value (single or double quotes). Null when the line has none.
 */
export function attrBraces(line: string): { open: number; close: number } | null {
  let i = 0;
  while (line[i] === " ") i++;
  if (!line.startsWith(":::", i)) return null;
  while (line[i] === ":") i++;
  while (i < line.length && /[\w-]/.test(line[i] as string)) i++;
  if (line[i] === "[") {
    let depth = 0;
    for (; i < line.length; i++) {
      const c = line[i];
      if (c === "\\") { i++; continue; }
      if (c === "[") depth++;
      else if (c === "]" && --depth === 0) { i++; break; }
    }
  }
  if (line[i] !== "{") return null;
  const open = i;
  let quote = "";
  for (i++; i < line.length; i++) {
    const c = line[i] as string;
    if (quote) { if (c === quote) quote = ""; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === "}") return { open, close: i };
  }
  return null;
}
