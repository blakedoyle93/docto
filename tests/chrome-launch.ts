// Real Chrome for the layout tests, one browser per test file and a fresh context per test. Starting a browser per
// test (about 50 in chrome-links) multiplied the load on a busy machine, and a launch or newContext that never
// answered (Playwright waits 180 s to launch and has no limit on newContext) cost a test its whole budget. Now each
// step has a short deadline, a browser that does not answer is killed, and the start is tried again.
const STEP_MS = 20_000;

function deadline<T>(p: Promise<T>, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error(`${what} gave no answer in ${STEP_MS / 1000} s`)), STEP_MS); });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}
const quiet = (b: any) => Promise.race([Promise.resolve(b.close()).catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);

let shared: any;

/** A fresh context in this file's browser (started, or restarted if it died or stopped answering). The caller closes the context, never the browser. */
export async function chromeContext(pw: any, chrome: string, contextOptions: Record<string, unknown>): Promise<{ ctx: any }> {
  let last: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      if (!shared || !shared.isConnected()) shared = await pw.chromium.launch({ ...(chrome ? { executablePath: chrome } : { channel: "chrome" }), timeout: STEP_MS });
      return { ctx: await deadline(shared.newContext(contextOptions), "newContext") };
    } catch (e) {
      last = e;
      const dead = shared;
      shared = undefined;
      if (dead) await quiet(dead);
    }
  }
  throw last;
}

/** Call from afterAll. */
export async function closeChrome(): Promise<void> {
  const b = shared;
  shared = undefined;
  if (b) await quiet(b);
}
