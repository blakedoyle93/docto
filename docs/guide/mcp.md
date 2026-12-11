# Agents: the MCP server

Back to the [README](../../README.md).

`docto mcp <folder>` runs a local MCP server on stdio so an agent (Claude Code, Claude Desktop) can work the docs in a folder. There is no hosting, no network and no AI call from Docto: the agent brings its own model.

The quick way into Claude Code: `docto setup claude docs/` in the project folder writes the `docto` server into `.mcp.json` (other servers kept) and copies the skills into `.claude/skills/`. Then ask Claude to use the `doctopus-intake` skill. The docs folder must be inside the project and is written relative to it: `docto mcp` reads a relative folder against `CLAUDE_PROJECT_DIR`, which Claude Code sets for the server. If `docto` on your PATH is this build (`npm link` in this repo), the entry is just `docto mcp docs`, the same on any machine. Otherwise it names `node` and `dist/cli.js` by their full paths on your machine; setup says so, and `npm link` then `docto setup claude docs/ --force` makes it portable.

Tools: `list_docs`, `read_doc`, `outline`, `actions`, `start_doc`, `import_doc`, `diff_import`, `dry_run_diff`, `add_record`, `set_record`, `move_record`, `delete_record`, `log_decision`, `batch_edit`, `add_section`, `rename_section`, `move_section`, `delete_section`, `undo`, `list_comments`, `reply_comment`, `suggest_comment`, `resolve_comment`, `say`, `check`, `cite_check`, `approve`, `approve_many`, `build`. Comments pasted into GitHub come back with `reviews import --stdin` ([github-comments.md](github-comments.md)). `actions` with `unfiled` true lists the actions and requirements still to do that have no ticket (the same rows as `docto actions --json`); the agent files them through its own tracker and writes the `ticket:` ref back (the skill's File tickets step). `say` tells the author's page which stage the agent is at for a note or walkthrough (heard, transcribing, reading, editing, done), or asks the author one question (asking), like the `docto say` command. `diff_import` compares a page saved in the folder (a Notion page fetched as Markdown, a Confluence or Google Docs export) with the doc and lists the records whose text differs; it writes nothing, and each change goes in with `set_record`, pending. Writes use the same core and guards as the browser editor: the base hash from `read_doc` is required on every write and a stale one is refused, text with a `:::` line is refused, URLs follow the URL policy, parse limits and size caps apply, and paths cannot leave the folder (no `..`, no links, no hard links). An agent's write is always pending. The separate `approve` and `approve_many` tools are refused unless you start the server with `--allow-approve` (`approve_many` only previews until `confirm` is true; text from a file or stdin is not exposed over MCP); then it stamps the name of whoever runs the server (git `user.name` or `$USER`) and the day.

Add it to a client. Docto is not published, so point `node` at your build (`npm run build` makes `dist/cli.js`) and give the folder as an absolute path.

Claude Desktop (`claude_desktop_config.json`) and any client that reads an `mcpServers` block:

```json
{
  "mcpServers": {
    "doctopus": {
      "command": "node",
      "args": ["/absolute/path/to/this-repo/dist/cli.js", "mcp", "/absolute/path/to/your/docs"]
    }
  }
}
```

Claude Code:

```sh
claude mcp add doctopus -- node /absolute/path/to/this-repo/dist/cli.js mcp /absolute/path/to/your/docs
```

Add `"--allow-approve"` to `args` (or the flag to the command) only when you want the agent able to approve records on your word.

`skills/doctopus/SKILL.md` tells the agent how to use the tools (outline first, dry run before a write, always pass the base hash, never approve unasked). Copy it into `~/.claude/skills/doctopus/` or the project's `.claude/skills/doctopus/`.

`docto mock-tokens <repo-or-folder> [--out file.json]` lists the design tokens a product repo writes out (CSS custom properties, a tailwind theme, JSON token files) as JSON, each with its file and line as a ready citation. Local and read-only; it keeps only design-shaped values (colours, lengths, font lists) and never reads secret files. `skills/doctopus-mock/SKILL.md` is the method for Claude building a click-through mock that uses those tokens, so a mock looks like the real product (the mock record has no JavaScript and no web fonts, so it shows the system font). `examples/reap-mock/` is a worked example. Copy the skill next to the `doctopus` skill. The mock record itself is in [mock.md](mock.md).
