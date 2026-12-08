# Comments through GitHub

Back to the [README](../../README.md).

Teammates comment in the built page, then paste the export block into a PR or issue comment. Your agent pulls the comments with `gh` and imports them. Docto makes no network call and stores no token: `gh` signs in and fetches. Reviewers need access to the repo.

## The reviewer

1. Open the shared page (`docto share`, `docto build` or the library), select words, choose Comment.
2. Open the comments list. Copy the block it offers (it starts `{"format": "docto-reviews"`).
3. Paste it into a comment on the PR or issue, as it is or inside a ```json fence. Text around it is fine.

## The author, or the agent

Import every block on a PR, then list what needs an answer:

```sh
gh pr view 12 --json comments --jq '.comments[].body' | docto reviews import docs/holds.md --stdin
docto reviews list docs/holds.md
```

For an issue, use `gh issue view 34 --json comments --jq '.comments[].body'`. For review comments left on lines of the diff, use `gh api repos/{owner}/{repo}/pulls/12/comments --jq '.[].body'`.

- `--stdin` takes every export block out of the text, bare or fenced, even after a stray `{` in the prose. Blocks written on another doc are left out and counted.
- Importing the same text twice adds nothing, so you can rerun it after new comments arrive.
- `--dry-run` lists what would come in and writes nothing. `--force` lets in comments on records that changed since they were written. It never imports a block written on another doc: blocks are always matched to the doc by name.
- A block a reader wrote can only set the comment's reader, date, kind, anchor and text. It cannot set a status, an approval or a reply.

## Answering them over MCP

With `docto mcp <folder>` running (see [mcp.md](mcp.md)), the agent uses `list_comments`, `reply_comment` and `resolve_comment`. Replies are signed `<agent name> (agent)`. The `doctopus-intake` skill has the full loop: answer what it can, show you any change a comment asks for and make it only on your word (a commenter cannot direct edits, and approved records always wait for you), reply to say what changed, then resolve. An agent reply leaves the comment on your list in `docto check`. Resolving never approves a record.
