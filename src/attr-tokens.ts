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

/**
 * `text` (a doc, or a diff of one) with the named attributes taken off every record opening line: for display only, never written back.
 * A diff line keeps its +, - or space prefix. Tokens are read with attrTokens, so a quoted value that holds "key=" is left alone.
 */
export function dropAttrs(text: string, keys: ReadonlySet<string>): string {
  if (![...keys].some((k) => text.includes(k))) return text;
  return text.split("\n").map((line) => {
    if (![...keys].some((k) => line.includes(k))) return line;
    const lead = /^[+\- ]/.test(line) && line.slice(1).trimStart().startsWith(":::") ? 1 : 0;
    const body = line.slice(lead);
    const span = attrBraces(body);
    if (!span) return line;
    const inner = body.slice(span.open + 1, span.close);
    let out = "";
    let at = 0;
    for (const t of attrTokens(inner)) {
      if (!keys.has(t.key)) continue;
      out += inner.slice(at, t.start);
      at = t.end;
      while (at < inner.length && /\s/.test(inner[at] as string)) at++;
    }
    out += inner.slice(at);
    let n = out.length;
    while (n > 0 && (out[n - 1] === " " || out[n - 1] === "\t")) n--;
    return `${line.slice(0, lead)}${body.slice(0, span.open + 1)}${out.slice(0, n)}${body.slice(span.close)}`;
  }).join("\n");
}
