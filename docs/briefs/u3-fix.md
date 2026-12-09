# U3 fix round

In place in this worktree, no worktree/branch/commit. Read CLAUDE.md, docs/BUILDER-CHECKLIST.md (Approval wall; tests deferred: write none, tsc green, `npm run build` at end). U3 = commit 00081c0 (src/author-client.ts mostly). f8afe3c (comment Delete) landed after: leave it.

Fix:
1. Delete an approved record, then Undo: QA saw it come back still "Approved by blakedoyle" (4822: sign off all, n-how, "…", Delete, Undo). The critic read edit.ts:1975 / :1385 as making it pending. Find the truth (trace the delete write and the undo path in src/edit.ts, src/undo.ts, src/server.ts); the result must be pending with the stamp gone. Approval wall: no undo may keep an approval.
2. Toast Undo while a changed editor is open undoes the edit instead of the sign-off/delete: the capture-phase outside listener (~:859) and focusout (~:880) start a save before the toast handler (~:324). Quick Undo must undo the change its toast is about: skip the outside save for toast clicks, or bind the undo to the toast's base and refuse if it moved.
3. Delete ignores `j.undo===false` (~:871): say it cannot be undone (sign-off checks it ~:1475).
4. Esc: ignore while `e.isComposing` (IME).
5. After Ctrl/Cmd+Enter or Esc, focus goes to the record summary: a bold header row with a focus box appears, text jumps ~36px, and the next click on the record fails to open the editor. Return focus without revealing that row (e.g. focus the record body with preventScroll, or the summary only for keyboard users) and let the next click open.
6. Delete and sign-off toasts stay 12s and pause while hovered or focused.
7. Reader page shows the rail "‹" without hover: author-only toggle should not show to readers at rest.

Report first line: done / not done per item, the root cause of 1, files touched, what to re-walk.
