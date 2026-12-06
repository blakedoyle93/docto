import { defineConfig } from "vitest/config";

// Agent worktrees live under .claude/worktrees and hold a full copy of the tests; never run them from here.
// Many tests spawn the built CLI several times; under a parallel run the default 5 s is too tight.
export default defineConfig({ test: { testTimeout: 20000, exclude: ["**/node_modules/**", "**/dist/**", ".claude/worktrees/**"] } });
