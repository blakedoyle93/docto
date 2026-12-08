import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, vi } from "vitest";
import { loadKey, signNote } from "../src/listen-key.js";

vi.setConfig({ testTimeout: 20_000 });
process.env.DOCTO_KEY_DIR = mkdtempSync(join(tmpdir(), "docto-key-"));
const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");

describe("docto listen (built CLI)", () => {
  it("prints a line for a new author note, keeps everything else off stdout, and exits 0 on SIGINT", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-lc-"));
    mkdirSync(join(dir, "reviews"));
    writeFileSync(join(dir, "d.md"), "x");
    const p = spawn("node", [cli, "listen", dir], { env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (c) => (out += c));
    p.stderr.on("data", (c) => (err += c));
    for (let i = 0; i < 200 && !err.includes("listening"); i++) await new Promise((r) => setTimeout(r, 50));
    const id = "ask-20261208T100001-aaa111";
    const rev = { id, doc: "d.md", created: "x", reader: "D", lens: "po", kind: "comment", text: "hi", status: "pending", anchor: { recordId: "c1", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } } as any;
    writeFileSync(join(dir, "reviews", `${id}.json`), JSON.stringify({ ...rev, via: "author", via_sig: signNote(loadKey(true)!, rev) }));
    await new Promise((r) => setTimeout(r, 1800));
    const code = await new Promise<number | null>((res) => { p.on("exit", (c) => res(c)); p.kill("SIGINT"); });
    expect(code).toBe(0);
    expect(out.trim().split("\n")).toHaveLength(1);
    expect(JSON.parse(out).id).toBe(id);
    expect(err).toContain("listening");
  });
  it("needs a folder", async () => {
    const p = spawn("node", [cli, "listen"], { stdio: ["ignore", "pipe", "pipe"] });
    const code = await new Promise((res) => p.on("exit", res));
    expect(code).toBe(1);
  });
});
