import { defineConfig } from "vitest/config";

// Agent worktrees live under .claude/worktrees and hold a full copy of the tests; never run them from here.
// Files that spawn the built CLI raise their own test timeout (vi.setConfig); everything else keeps the default.
export default defineConfig({ test: { exclude: ["**/node_modules/**", "**/dist/**", ".claude/worktrees/**"] } });
