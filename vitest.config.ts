import { defineConfig } from "vitest/config";

// Agent worktrees live under .claude/worktrees and hold a full copy of the tests; never run them from here.
// Files that spawn the built CLI raise their own test timeout (vi.setConfig). The default is 20 s, not 5: a few tests
// build a 500-record page on a fake DOM and took 5 to 8 s when the machine was busy, which failed them for no fault.
export default defineConfig({ test: { testTimeout: 20000, setupFiles: ["tests/setup-key.ts"], exclude: ["**/node_modules/**", "**/dist/**", ".claude/worktrees/**"] } });
