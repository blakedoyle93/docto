// A word-level diff of two texts, for the author's preview of a risky edit (P11): runs of kept, removed and added words.
// Runs in the page as well (injected with toString), so it is plain code with no imports. Tokens are runs of
// whitespace or of anything else, found by a per-character scan (no regex over the whole text). The common head and tail
// are trimmed first; the middle goes through an LCS only while it is small, otherwise it is one removed run and one added run.
export function wordDiff(a: string, b: string): Array<[number, string]> {
  const ws = (c: string) => { const k = c.charCodeAt(0); return k === 32 || (k >= 9 && k <= 13) || k === 160 || k === 0x2028 || k === 0x2029; };
  const tok = (s: string): string[] => {
    const out: string[] = [];
    let i = 0;
    while (i < s.length) {
      const w = ws(s[i]!);
      let j = i + 1;
      while (j < s.length && ws(s[j]!) === w) j++;
      out.push(s.slice(i, j));
      i = j;
    }
    return out;
  };
  const x = tok(a), y = tok(b);
  let h = 0;
  while (h < x.length && h < y.length && x[h] === y[h]) h++;
  let t = 0;
  while (t < x.length - h && t < y.length - h && x[x.length - 1 - t] === y[y.length - 1 - t]) t++;
  const xm = x.slice(h, x.length - t), ym = y.slice(h, y.length - t);
  const ops: Array<[number, string]> = [];
  const push = (k: number, s: string) => {
    if (!s) return;
    const last = ops[ops.length - 1];
    if (last && last[0] === k) last[1] += s; else ops.push([k, s]);
  };
  push(0, x.slice(0, h).join(""));
  const n = xm.length, m = ym.length;
  if (n && m && n * m <= 250000) {
    // dp[i][j]: the longest common run of xm[i..] and ym[j..], in one flat array.
    const w = m + 1, dp = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i * w + j] = xm[i] === ym[j] ? dp[(i + 1) * w + j + 1]! + 1 : Math.max(dp[(i + 1) * w + j]!, dp[i * w + j + 1]!);
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (xm[i] === ym[j]) { push(0, xm[i]!); i++; j++; }
      else if (dp[(i + 1) * w + j]! >= dp[i * w + j + 1]!) { push(-1, xm[i]!); i++; }
      else { push(1, ym[j]!); j++; }
    }
    while (i < n) push(-1, xm[i++]!);
    while (j < m) push(1, ym[j++]!);
  } else {
    push(-1, xm.join(""));
    push(1, ym.join(""));
  }
  push(0, x.slice(x.length - t).join(""));
  return ops;
}
